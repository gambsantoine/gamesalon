import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { RoomView } from "@salon/core";
import { THEMES, type Choice } from "@salon/game-quiz";
import { Timer } from "../Timer";
import { conn } from "../net";
import { t } from "../i18n";
import { setMuted, unlockAudio, useQuizSounds, useSoundState, useVibrateOnOpen } from "../sound";
import { Button, Prompt, useLayout } from "../ds";
import { ThemePicker } from "../ThemeGallery";
import { AnswerCard, AnswerGrid, QuizMeta, QuizNote, RankList, Verdict, WaitPanel, type AnswerState } from "../ds/quiz";

/** Ce que le quiz envoie à chaque rôle (voir `quizGame.view`). */
export interface QuizViewData {
  index: number; total: number; phase: "intro" | "question" | "reveal" | "summary" | "done"; summaryMs?: number; revealMs?: number; speeds?: { playerId: string; ms: number | null; ok: boolean }[]; seconds: number; introMs: number; startedAt: number; endsAt: number;
  question: { id: string; text: string; image?: string; choices: Choice[]; choiceCount: number; multiple: boolean; correct?: number[] };
  answered: number; players: number; rights: Record<string, number>; finished: boolean;
  counts?: number[]; answeredIds?: string[];
  iAnswered?: boolean; myChoices?: number[]; correct?: boolean; gain?: number;
}

export const tq = {
  question: "Question", answers: "ont répondu", yourAnswer: "Réponse envoyée", waitOthers: "En attente des autres joueurs…",
  validate: "Valider", pickOne: "Choisis une réponse", pickMany: "Coche une ou plusieurs réponses, puis valide",
  right: "Bonne réponse !", wrong: "Raté", partial: "Partiel", points: "pts", voters: "votes", multiple: "Plusieurs réponses possibles",
  skip: "Passer le minuteur", showOptions: "Afficher les options", reading: "Lis bien la question… les réponses arrivent", next: "Question suivante", seeResults: "Voir les résultats",
  theme: "Thème", allThemes: "Tous les thèmes", count: "Nombre de questions", seconds: "Temps par question",
  rights: "Bonnes réponses", speedTitle: "Qui a répondu, et à quelle vitesse ?", noReply: "n'a pas répondu",
};

/** Compte à rebours calé sur l'horloge du serveur (REALTIME) ; 0 une fois la question terminée. */
export function useCountdown(endsAt: number, active: boolean): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick((n) => n + 1), 200);
    return () => clearInterval(id);
  }, [endsAt, active]);
  return active ? Math.max(0, endsAt - conn.serverNow()) : 0; // calculé à chaque rendu : jamais d'ancienne valeur
}

/** Chrono du quiz : `head` = anneau (grand écran) ou pastille (téléphone), à mettre dans l'en-tête ; `bar` = barre fine. */
export function QuizTimer({ g, part = "head" }: { g: QuizViewData; part?: "head" | "bar" }) {
  const layout = useLayout();
  const total = g.phase === "intro" ? g.introMs : g.phase === "summary" ? (g.summaryMs ?? 3000) : g.phase === "reveal" ? (g.revealMs ?? 5000) : g.seconds * 1000;
  const tp = { endsAt: g.endsAt, totalMs: total, active: g.phase !== "done", tone: g.phase === "question" ? "active" : "passive" } as const;
  if (part === "bar") return <div className="dq-bar" aria-hidden><Timer {...tp} variant="bar" className="!h-2" /></div>;
  return <Timer {...tp} variant={layout === "wide" ? "ring" : "pill"} size="max(3.5rem, calc(72 * var(--s)))" />;
}

/** Pastille 44 px : active le son (geste utilisateur requis par les navigateurs) puis coupe/remet le son. */
export function SoundToggle({ className = "" }: { className?: string }) {
  const { muted, unlocked } = useSoundState();
  const on = unlocked && !muted;
  const click = () => {
    if (!unlocked) { unlockAudio(); setMuted(false); } else setMuted(!muted);
  };
  return (
    <Button variant="icon" onClick={click} aria-pressed={on} aria-label={t.soundLabel} title={on ? t.soundMute : t.soundEnable} className={`${on ? "" : "opacity-70"} ${className}`}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
        {on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
    </Button>
  );
}

/** Texte d'état de la barre du bas pour l'écran principal pendant le quiz. */
export function quizStatus(view: RoomView): string | null {
  const g = view.game?.view as QuizViewData | undefined;
  if (!g) return null;
  if (g.phase === "intro") return "Lecture de la question";
  if (g.phase === "question") return `${g.answered}/${g.players} ${tq.answers}`;
  if (g.phase === "summary") return "Récapitulatif des réponses";
  if (g.phase === "reveal") {
    const names = (g.question.correct ?? []).map((i) => g.question.choices[i]?.text).filter(Boolean);
    return `${names.length ? `Bonne réponse : ${names.join(", ")}` : "Bonne réponse affichée"} · votes par option`;
  }
  return null;
}

export const fmtSec = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

/** Qui a répondu, et à quelle vitesse : même liste sur tous les écrans (`auto` = défilement automatique sur la TV). */
export function SpeedBoard({ view, rows, title = tq.speedTitle, auto }: { view: RoomView; rows: { playerId: string; ms: number | null; ok: boolean }[]; title?: string; auto?: boolean }) {
  const items = rows.flatMap((r, k) => {
    const p = view.players.find((x) => x.playerId === r.playerId);
    if (!p) return [];
    const none = r.ms === null;
    return [{ id: r.playerId, rank: none ? "–" : String(k + 1), avatar: p.avatar, name: p.pseudo, value: none ? "—" : fmtSec(r.ms!), ok: none ? undefined : r.ok, first: k === 0 && !none, me: r.playerId === view.you.playerId, off: none }];
  });
  return (
    <div className="dq-col">
      <Prompt as="h2" text={title} />
      <RankList rows={items} auto={auto} />
    </div>
  );
}
export const PhoneSpeeds = SpeedBoard;

/** Écran « en attente » : le joueur n'a rien à faire. */
export const PhoneWait = ({ title = "Aucune action pour le moment", sub = "Attends la prochaine question." }: { title?: string; sub?: string }) => <WaitPanel title={title} sub={sub} />;

/** Les réponses d'une question, dans l'état voulu : `open` (on peut choisir), `locked` (réponse envoyée), `reveal` (bonne réponse + votes). */
export function QuizAnswers({ g, state, picked = [], onPick }: { g: Pick<QuizViewData, "question" | "myChoices" | "counts">; state: "open" | "locked" | "reveal"; picked?: number[]; onPick?: (i: number) => void }) {
  const cs = g.question.choices;
  return (
    <AnswerGrid n={cs.length} longest={Math.max(0, ...cs.map((c) => c.text?.length ?? 0))}>
      {cs.map((c, i) => {
        const mine = !!g.myChoices?.includes(i);
        const right = !!g.question.correct?.includes(i);
        const checked = state === "open" ? picked.includes(i) : mine;
        const st: AnswerState = state === "reveal" ? (right ? "right" : "dim") : checked ? "picked" : "idle";
        return <AnswerCard key={i} i={i} text={c.text} image={c.image} state={st} mine={state === "reveal" && mine} box={g.question.multiple && state !== "reveal"} checked={checked}
          count={state === "reveal" ? g.counts?.[i] : undefined} onClick={state === "open" && onPick ? () => onPick(i) : undefined} />;
      })}
    </AnswerGrid>
  );
}

/** Une réponse, pour les jeux qui s'appuient sur les cartes du quiz (Blind test). */
export function ChoiceCard({ i, c, g, state, onClick, checked }: {
  i: number; c: Choice; g: Pick<QuizViewData, "question" | "myChoices" | "counts">; checked?: boolean; big?: boolean; dense?: boolean; // big / dense : ignorés (la disposition suit l'écran)
  state: "open" | "locked" | "reveal"; onClick?: () => void;
}) {
  const right = !!g.question.correct?.includes(i), mine = !!g.myChoices?.includes(i);
  const st: AnswerState = state === "reveal" ? (right ? "right" : "dim") : checked || (mine && state === "locked") ? "picked" : "idle";
  return <AnswerCard i={i} text={c.text} image={c.image} state={st} mine={state === "reveal" && mine} box={g.question.multiple && state !== "reveal"} checked={checked}
    count={state === "reveal" ? g.counts?.[i] : undefined} onClick={onClick} />;
}

/** Haptique léger (si l'appareil le permet) : confirme un appui sans bruit. */
const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };

/** Quiz sur le téléphone (portrait) : repère, question, réponses (pouce en bas), action. Jamais la bonne réponse d'un joueur de salon (elle est sur l'écran principal). */
function PhoneQuiz({ view, g, timerSlot }: { view: RoomView; g: QuizViewData; timerSlot?: HTMLElement | null }) {
  const q = g.question;
  const [picked, setPicked] = useState<number[]>([]);
  const [sent, setSent] = useState(false); // anti double-appui : la réponse part une seule fois
  useEffect(() => { setPicked([]); setSent(false); }, [q.id]);
  // Réponse partie mais jamais confirmée par le serveur (erreur, coupure) : on rouvre la saisie après 3 s.
  useEffect(() => {
    if (!sent || g.iAnswered) return;
    const id = setTimeout(() => setSent(false), 3000);
    return () => clearTimeout(id);
  }, [sent, g.iAnswered]);

  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const viewerIsDisplay = view.you.role === "display"; // l'animateur du mode Host sur un téléphone
  const mainScreen = view.mode !== "distance"; // en distanciel, ce téléphone est le seul écran : il montre aussi la bonne réponse après le chrono
  const intro = g.phase === "intro";
  const afterQ = g.phase === "reveal" || g.phase === "summary" || g.phase === "done";
  const open = isPlayer && g.phase === "question" && !g.iAnswered && !sent;
  useVibrateOnOpen(q.id, g.phase, open && view.you.role !== "display"); // vibration unique à l'ouverture de la saisie
  const send = (choices: number[]) => {
    if (!open) return;
    setSent(true); buzz();
    conn.send({ t: "play.act", name: "answer", data: { choices } });
  };
  const onPick = (i: number) => {
    if (!open) return;
    if (!q.multiple) { setPicked([i]); send([i]); return; }
    buzz(10);
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  };

  const gain = g.gain ?? 0;
  const ok = !!g.correct, part = !ok && gain > 0;
  const kind = ok ? "ok" : part ? "part" : "ko";
  const title = ok ? tq.right : part ? tq.partial : tq.wrong;
  const counter = `${tq.question} ${g.index + 1}/${g.total}`;
  const mine = (g.speeds ?? []).find((x) => x.playerId === view.you.playerId);
  const sound = !mainScreen && isPlayer ? <SoundToggle /> : null; // distanciel : ce téléphone est le seul écran
  const top = (
    <div className="flex shrink-0 items-center justify-between gap-2">
      <QuizMeta tag={q.multiple ? tq.multiple : undefined}>{counter}</QuizMeta>{sound}
    </div>
  );
  const answers = (state: "open" | "locked" | "reveal") => (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [justify-content:safe_flex-end]">
      <QuizAnswers g={g} state={state} picked={picked} onPick={onPick} />
    </div>
  );
  let body: React.ReactNode, announce: string;

  if (!isPlayer && viewerIsDisplay) {
    // Animateur (mode Host) sur un téléphone : c'est lui l'écran principal. Il suit la question, puis la bonne réponse et les votes.
    announce = `${counter}. ${q.text}`;
    body = g.phase === "summary" ? <SpeedBoard view={view} rows={g.speeds ?? []} /> : (
      <>{top}<Prompt text={q.text} />{intro ? <QuizNote>{tq.reading}</QuizNote> : answers(afterQ ? "reveal" : "locked")}</>
    );
  } else if (!isPlayer) {
    announce = "Aucune action pour le moment.";
    body = <PhoneWait />;
  } else if (afterQ && !mainScreen && g.phase === "summary") {
    // Distanciel : récapitulatif de 3 s (qui a répondu, à quelle vitesse) sur le téléphone.
    announce = tq.speedTitle;
    body = <SpeedBoard view={view} rows={g.speeds ?? []} />;
  } else if (afterQ && !mainScreen) {
    // Distanciel : après le chrono, le téléphone montre son résultat, la question, la bonne réponse et les votes.
    announce = `${title}. ${q.text}`;
    body = (
      <>
        <Verdict row kind={kind} title={title}>
          <p className="dq-note">{[mine?.ms != null ? fmtSec(mine.ms) : mine ? "Pas de réponse" : "", `+${gain} ${tq.points}`].filter(Boolean).join(" · ")}</p>
        </Verdict>
        {top}<Prompt as="h2" text={q.text} />{answers("reveal")}
      </>
    );
  } else if (afterQ) {
    // Résultat seul : la bonne réponse s'affiche sur l'écran principal.
    const sp = g.speeds ?? [];
    const rank = sp.filter((x) => x.ms !== null).findIndex((x) => x.playerId === view.you.playerId);
    const detail = [mine ? (mine.ms === null ? "Pas de réponse" : fmtSec(mine.ms)) : "", mine?.ms != null && rank >= 0 ? (rank === 0 ? "1er à répondre" : `${rank + 1}e à répondre`) : "", `+${gain} ${tq.points}`].filter(Boolean).join(" · ");
    announce = title;
    body = (
      <div className="dq-center">
        <Verdict kind={kind} title={title}><p className="dq-note">{detail}</p></Verdict>
        <p className="ds-t-body" style={{ margin: 0, color: "var(--ds-soft)" }}>{g.phase === "reveal" ? "La bonne réponse est sur l’écran principal." : "La réponse s’affiche sur l’écran à la fin du chrono."}</p>
      </div>
    );
  } else if (g.iAnswered || sent) {
    // Réponse envoyée : on ne dit rien de la justesse (le serveur ne la révèle pas avant la fin).
    announce = `${tq.yourAnswer}. ${tq.waitOthers} ${g.answered}/${g.players}`;
    body = <PhoneWait title={tq.yourAnswer} sub={`${tq.waitOthers} ${g.answered}/${g.players}`} />;
  } else {
    announce = intro ? `${counter}. Lecture de la question.` : `${counter}. Choisis ta réponse.`;
    // Pas d'image de question sur téléphone : elle mange la place des réponses (elle reste sur l'écran principal).
    body = (
      <>
        {top}<Prompt text={q.text} />
        {intro ? <QuizNote>{tq.reading}</QuizNote> : answers("open")}
        {open && q.multiple && (
          <>
            <p className="sr-only">{tq.pickMany}</p>
            <Button wide disabled={picked.length === 0 || sent} onClick={() => send(picked)}>{tq.validate}{picked.length > 0 ? ` (${picked.length})` : ""}</Button>
          </>
        )}
      </>
    );
  }

  const waiting = isPlayer && g.phase === "question" && (g.iAnswered || sent);
  const watching = isPlayer || viewerIsDisplay;
  const showBar = watching && !waiting && (intro || g.phase === "question" || g.phase === "reveal" || (g.phase === "summary" && (!mainScreen || viewerIsDisplay)));
  const pill = watching && !waiting && (intro || g.phase === "question" || (g.phase === "reveal" && !mainScreen)) ? <QuizTimer g={g} /> : null;
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {pill && (timerSlot ? createPortal(pill, timerSlot) : <div className="self-end">{pill}</div>)}
      {showBar && <QuizTimer g={g} part="bar" />}
      {body}
    </div>
  );
}

// ---- Vue du jeu ---------------------------------------------------------------------------------------------------
/** Téléphone d'un joueur ou de l'hôte (portrait). L'écran principal (TV, PC) est `StageQuiz` dans display.tsx. `timerSlot` = emplacement du chrono dans l'en-tête du téléphone. */
export function QuizView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = view.game?.view as QuizViewData | undefined;
  // Sons : l'écran principal, et le téléphone seulement en distanciel (il est alors son propre écran) ; jamais sur le téléphone d'un joueur de salon.
  useQuizSounds(view, !!big || (view.mode === "distance" && view.you.role !== "display"));
  if (!g) return null;
  return <PhoneQuiz view={view} g={g} timerSlot={timerSlot} />;
}

// ---- Réglages avant le lancement (hôte) -----------------------------------------------------------------------------
export interface QuizOptions { themeId?: string }

/** Réglages avant lancement : seulement le thème (le temps vient de chaque question, le nombre = toutes les questions du thème). */
export function useQuizOptions() {
  const [themeId, setThemeId] = useState<string>("");
  const options: QuizOptions = themeId ? { themeId } : {};
  return { themeId, setThemeId, options };
}

/** Nom du thème choisi (« Mélange » = tous les thèmes), pour le bouton « Sélectionner … ». */
export const themeLabel = (themeId: string) => (themeId ? THEMES.find((th) => th.id === themeId)?.name ?? "Mélange" : "Mélange");

/** Sélecteur de thème du quiz : recherche + galerie par catégorie (le temps vient de chaque question, le nombre = toutes celles du thème). */
export function QuizSetup({ o }: { o: ReturnType<typeof useQuizOptions> }) {
  return <ThemePicker o={o} label={tq.theme} />;
}
