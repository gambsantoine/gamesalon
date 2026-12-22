import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RoomView } from "@salon/core";
import { THEMES, type Choice } from "@salon/game-quiz";
import { conn } from "../net";
import { t } from "../i18n";
import { Avatar, hueColor } from "../avatar";

/** Ce que le quiz envoie à chaque rôle (voir `quizGame.view`). */
export interface QuizViewData {
  index: number; total: number; phase: "intro" | "question" | "reveal" | "summary" | "done"; summaryMs?: number; speeds?: { playerId: string; ms: number | null; ok: boolean }[]; seconds: number; introMs: number; startedAt: number; endsAt: number;
  question: { id: string; text: string; image?: string; choices: Choice[]; choiceCount: number; multiple: boolean; correct?: number[] };
  answered: number; players: number; rights: Record<string, number>; finished: boolean;
  counts?: number[]; answeredIds?: string[];
  iAnswered?: boolean; myChoices?: number[]; correct?: boolean; gain?: number;
}

export const tq = {
  question: "Question", answers: "ont répondu", yourAnswer: "Réponse envoyée", waitOthers: "En attente des autres joueurs…",
  validate: "Valider", pickOne: "Choisis une réponse", pickMany: "Coche une ou plusieurs réponses, puis valide",
  right: "Bonne réponse !", wrong: "Raté", partial: "Partiel", points: "pts", voters: "votes", multiple: "Plusieurs réponses possibles",
  skip: "Passer le minuteur", showOptions: "Afficher les options", reading: "Lis bien la question… les réponses arrivent dans", next: "Question suivante", seeResults: "Voir les résultats",
  theme: "Thème", allThemes: "Tous les thèmes", count: "Nombre de questions", seconds: "Temps par question",
  rights: "Bonnes réponses",
};

// ---- Formes et couleurs des choix : le choix n°i porte la forme n°i -------------------------------------------
export const COLORS = ["#5B3FD6", "#FF5C9D", "#3DDCFF", "#FFB43D", "#C6FF3D", "#FF7A59"];
export const INK = ["#fff", "#0F0B24", "#0F0B24", "#0F0B24", "#0F0B24", "#0F0B24"]; // texte lisible sur chaque couleur
export const SHAPE_PATHS = [
  <polygon key="t" points="12,3 22,20 2,20" />,
  <polygon key="l" points="12,2 22,12 12,22 2,12" />,
  <circle key="r" cx="12" cy="12" r="10" />,
  <rect key="c" x="3" y="3" width="18" height="18" rx="1" />,
  <polygon key="e" points="12,2 14.9,8.6 22,9.3 16.6,14 18.2,21 12,17.3 5.8,21 7.4,14 2,9.3 9.1,8.6" />,
  <polygon key="h" points="12,2 20.5,7 20.5,17 12,22 3.5,17 3.5,7" />,
];
export const SHAPE_NAMES = ["triangle", "losange", "rond", "carré", "étoile", "hexagone"];
export function ShapeIcon({ i, size }: { i: number; size: number }) {
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-ink/20" style={{ width: size * 1.6, height: size * 1.6 }}>
      <svg viewBox="0 0 24 24" width={size} height={size} fill={INK[i]}>{SHAPE_PATHS[i]}</svg>
    </span>
  );
}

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

/** Chrono : `full` = barre + pastille (téléphone) ; `circle` = pastille seule ; `bar` = barre seule (lecture, récapitulatif). */
function TimerBar({ g, big, part = "full" }: { g: QuizViewData; big?: boolean; part?: "full" | "circle" | "bar" | "slim" }) {
  const intro = g.phase === "intro";
  const summary = g.phase === "summary";
  const running = intro || summary || g.phase === "question";
  const left = useCountdown(g.endsAt, running);
  const total = intro ? g.introMs : summary ? (g.summaryMs ?? 3000) : g.seconds * 1000;
  const frac = running ? Math.min(1, left / total) : 0;
  const secs = Math.ceil(left / 1000);
  const white = intro || summary;
  const bar = (
    <div className={`${part === "slim" ? "h-2" : "h-2.5"} flex-1 overflow-hidden rounded-full bg-card ${part === "bar" ? "w-full max-w-[min(36rem,70vw)]" : ""}`}>
      <div className={`h-full rounded-full ${white ? "bg-white" : "bg-lime"} transition-[width] duration-200 ease-linear motion-reduce:transition-none`} style={{ width: `${frac * 100}%` }} />
    </div>
  );
  if (part === "slim") return <div className="w-full" aria-hidden>{bar}</div>;
  const pill = (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-panel px-3.5 py-1.5 font-display text-xl font-extrabold tabular-nums">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke={white ? "#fff" : "#C6FF3D"} strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 3h6" /></svg>{running ? secs : 0} s
    </span>
  );
  const circle = !big ? pill : (
    <span className={`flex shrink-0 items-center justify-center rounded-full border-[.18em] font-display font-extrabold tabular-nums ${white ? "border-white" : frac > 0 ? "border-lime" : "border-line2"} ${big ? "h-[clamp(3.25rem,13vmin,7rem)] w-[clamp(3.25rem,13vmin,7rem)] text-[clamp(1.4rem,5.5vmin,3.2rem)]" : "h-12 w-12 text-xl"}`}>{running ? secs : "0"}</span>
  );
  return (
    <div className={`flex items-center gap-3 ${part === "bar" ? "justify-center" : ""}`} role="timer" aria-label={`${secs} secondes restantes`}>
      {part !== "circle" && intro && <span className={`shrink-0 text-soft ${big ? "text-[clamp(.9rem,2.8vmin,1.9rem)]" : "text-sm"}`}>{tq.reading}</span>}
      {part !== "circle" && bar}
      {part !== "bar" && circle}
    </div>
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

/** Récapitulatif de fin de question (3 s) : qui a répondu, et à quelle vitesse. */
function SpeedSummary({ view, g }: { view: RoomView; g: QuizViewData }) {
  const rows = g.speeds ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-[1.4vmin]">
      <h2 className="font-display text-[clamp(1.6rem,6vmin,4rem)] font-extrabold leading-none">Qui a répondu, et à quelle vitesse ?</h2>
      <ol className="flex min-h-0 w-full max-w-[min(64rem,92vw)] flex-1 flex-col justify-center gap-[1vmin] overflow-hidden">
        {rows.map((r, k) => {
          const p = view.players.find((x) => x.playerId === r.playerId);
          if (!p) return null;
          const none = r.ms === null;
          return (
            <li key={r.playerId} className={`flex min-h-0 shrink items-center gap-[2vmin] rounded-full px-[2vmin] py-[.6vmin] text-[clamp(.95rem,3.2vmin,2.2rem)] font-bold ${k === 0 && !none ? "bg-lime text-ink" : "bg-panel"} ${none ? "opacity-60" : ""}`}>
              <span className="w-[2ch] text-center font-display font-extrabold">{none ? "–" : k + 1}</span>
              <Avatar seed={p.avatar} size={36} />
              <span className="min-w-0 flex-1 truncate font-display font-extrabold">{p.pseudo}</span>
              <span className="tabular-nums">{none ? "n'a pas répondu" : fmtSec(r.ms!)}</span>
              {!none && <span aria-label={r.ok ? "bonne réponse" : "mauvaise réponse"} className={`grid h-[1.6em] w-[1.6em] shrink-0 place-items-center rounded-full ${r.ok ? "bg-ink text-lime" : "bg-pink text-ink"}`}>{r.ok ? "✓" : "✗"}</span>}
            </li>
          );
        })}
      </ol>
      <TimerBar g={g} big part="bar" />
    </div>
  );
}

// ---- Un choix ---------------------------------------------------------------------------------------------------
export function ChoiceCard({ i, c, g, big, state, onClick, checked, dense }: {
  i: number; c: Choice; g: Pick<QuizViewData, "question" | "myChoices" | "counts">; big?: boolean; checked?: boolean; dense?: boolean;
  state: "open" | "locked" | "reveal"; onClick?: () => void;
}) {
  const revealed = state === "reveal";
  const isRight = !!g.question.correct?.includes(i);
  const mine = !!g.myChoices?.includes(i);
  const count = g.counts?.[i];
  const dim = revealed && !isRight;
  const label = `Réponse ${i + 1} : ${SHAPE_NAMES[i]}${c.text ? `, ${c.text}` : ""}`;
  const body = (
    <>
      <ShapeIcon i={i} size={big ? 34 : dense ? 20 : 27.5} />
      {g.question.multiple && state !== "reveal" && (
        <span aria-hidden className={`grid shrink-0 place-items-center rounded border-[3px] border-current ${big ? "h-9 w-9" : "h-7 w-7"} ${checked ? "bg-ink text-[#F6F3FF]" : ""}`}>{checked ? "✓" : ""}</span>
      )}
      {c.image && <img src={c.image} alt={c.text ?? ""} draggable={false} className={`min-h-0 min-w-0 flex-1 object-contain ${big ? "max-h-full" : "max-h-[min(6rem,11dvh)]"}`} style={{ aspectRatio: "1" }} />}
      {c.text && <span className={`min-w-0 flex-1 text-left font-bold leading-tight ${big ? "text-[clamp(1.2rem,4.2vmin,3.6rem)]" : (dense ? "break-words text-[18px]" : "break-words text-[20px]")} ${c.image ? "hidden sm:block" : ""}`}>{c.text}</span>}
      {revealed && isRight && <span aria-label="bonne réponse" className={big ? "text-[clamp(1.5rem,4vmin,3.5rem)]" : "text-2xl"}>✓</span>}
      {revealed && count !== undefined && (
        <span className={`shrink-0 rounded-full bg-ink px-3 py-1 font-extrabold text-[#F6F3FF] tabular-nums ${big ? "text-[clamp(1.1rem,3vmin,2.6rem)]" : "text-base"}`} aria-label={`${count} ${tq.voters}`}>{count}</span>
      )}
    </>
  );
  const cls = `flex min-h-0 items-center gap-4 rounded-[28px] font-display font-extrabold transition-opacity ${big ? "rounded-[36px] px-[3vmin] py-[1.2vmin]" : (dense ? "min-h-12 px-4 py-1" : "min-h-[clamp(3.5rem,9dvh,4.75rem)] px-[18px] py-2")} ${dim ? "opacity-35" : ""} ${revealed && isRight ? "ring-[6px] ring-[#F6F3FF]" : mine && revealed ? "ring-4 ring-[#F6F3FF]/60" : checked || (mine && state === "locked") ? "ring-4 ring-[#F6F3FF]" : ""}`;
  const style = { background: COLORS[i], color: INK[i] };
  if (onClick) return <button type="button" onClick={onClick} aria-pressed={g.question.multiple ? checked : undefined} aria-label={label} className={`${cls} active:scale-[.98] motion-reduce:active:scale-100 ${big ? "" : "w-full text-left"}`} style={style}>{body}</button>;
  return <div className={cls} style={style} role="img" aria-label={label}>{body}</div>;
}

function gridCols(n: number, big?: boolean) {
  if (big) return n <= 3 ? "grid-cols-1" : "grid-cols-2"; // en lignes, jamais en colonnes hautes
  return "grid-cols-1 sm:grid-cols-2";
}

/** Haptique léger (si l'appareil le permet) : confirme un appui sans bruit. */
const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };

const HOURGLASS = <path d="M6 3h12M6 21h12M7 3v3.5a5 5 0 0 0 2 4L12 12l-3 1.5a5 5 0 0 0-2 4V21M17 3v3.5a5 5 0 0 1-2 4L12 12l3 1.5a5 5 0 0 1 2 4V21" />;

/** Écran seul « en attente » (maquette TelAttente) : le joueur n'a rien à faire. */
function PhoneWait() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 py-4 text-center">
      <span aria-hidden className="grid h-40 w-40 shrink-0 place-items-center rounded-full bg-card [@media(max-height:560px)]:h-24 [@media(max-height:560px)]:w-24">
        <svg viewBox="0 0 24 24" width="72" height="72" fill="none" stroke="#C6FF3D" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="[@media(max-height:560px)]:h-10 [@media(max-height:560px)]:w-10">{HOURGLASS}</svg>
      </span>
      <h1 className="font-display text-[clamp(1.75rem,9vw,2.25rem)] font-extrabold leading-[1.1]">Aucune action pour le moment</h1>
      <p className="text-lg text-soft">Attends la prochaine question.</p>
    </div>
  );
}

/** Quiz sur le téléphone d'un joueur (salon) : 100 dvh, pouce en bas, jamais la bonne réponse (elle est sur l'écran principal). */
function PhoneQuiz({ view, g, timerSlot }: { view: RoomView; g: QuizViewData; timerSlot?: HTMLElement | null }) {
  const q = g.question;
  const [picked, setPicked] = useState<number[]>([]);
  const [sent, setSent] = useState(false); // anti double-appui : la réponse part une seule fois
  const answeredAt = useRef<number | null>(null);
  useEffect(() => { setPicked([]); setSent(false); answeredAt.current = null; }, [q.id]);
  // Réponse partie mais jamais confirmée par le serveur (erreur, coupure) : on rouvre la saisie après 3 s.
  useEffect(() => {
    if (!sent || g.iAnswered) return;
    const id = setTimeout(() => setSent(false), 3000);
    return () => clearTimeout(id);
  }, [sent, g.iAnswered]);

  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const intro = g.phase === "intro";
  const afterQ = g.phase === "reveal" || g.phase === "summary" || g.phase === "done";
  const open = isPlayer && g.phase === "question" && !g.iAnswered && !sent;
  const send = (choices: number[]) => {
    if (!open) return;
    setSent(true); answeredAt.current = conn.serverNow(); buzz();
    conn.send({ t: "play.act", name: "answer", data: { choices } });
  };
  const onPick = (i: number) => {
    if (!open) return;
    if (!q.multiple) { setPicked([i]); send([i]); return; }
    buzz(10);
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  };

  const gain = g.gain ?? 0;
  const counter = `${tq.question} ${g.index + 1}/${g.total}`;
  let body: React.ReactNode, announce: string;

  if (!isPlayer) {
    body = <PhoneWait />;
    announce = "Aucune action pour le moment.";
  } else if (afterQ) {
    // Résultat seul (maquettes TelBonne / TelFausse) : la bonne réponse s'affiche sur l'écran principal.
    const ok = !!g.correct, part = !ok && gain > 0;
    const sp = g.speeds ?? [];
    const rank = sp.filter((x) => x.ms !== null).findIndex((x) => x.playerId === view.you.playerId);
    const mine = sp.find((x) => x.playerId === view.you.playerId);
    const title = ok ? tq.right : part ? tq.partial : tq.wrong;
    announce = title;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-[18px] py-4 text-center">
        <span aria-hidden className={`grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full [@media(max-height:560px)]:h-16 [@media(max-height:560px)]:w-16 ${ok ? "bg-lime" : part ? "bg-amber" : "bg-pink"}`}>
          <svg viewBox="0 0 24 24" width="58" height="58" fill="none" stroke="#0F0B24" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="[@media(max-height:560px)]:h-8 [@media(max-height:560px)]:w-8">
            {ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : part ? <path d="M5 12h14" /> : <path d="M6 6l12 12M18 6L6 18" />}
          </svg>
        </span>
        <h1 className="font-display text-[clamp(2rem,11vw,2.75rem)] font-extrabold leading-[1.05]">{title}</h1>
        {ok && rank === 0 && (
          <span className="inline-flex items-center gap-2 rounded-full bg-pink px-4 py-1.5 text-base font-extrabold text-ink"><svg viewBox="0 0 24 24" width="18" height="18" fill="#0F0B24" aria-hidden><path d="M13 2L5 13.5h6L10 22l9-12h-6z" /></svg>Premier à répondre</span>
        )}
        {mine && (mine.ms === null
          ? <p className="text-lg font-bold text-soft">Pas de réponse</p>
          : <p className="flex items-baseline justify-center gap-2">
              <span className="font-display text-[32px] font-extrabold leading-none text-lime">{fmtSec(mine.ms)}</span>
              {rank >= 0 && <span className="text-base font-bold text-soft">{rank === 0 ? "1er" : `${rank + 1}e`} à répondre</span>}
            </p>)}
        <p className="text-base text-soft">{g.phase === "reveal" ? "La bonne réponse est sur l’écran principal." : "La réponse s’affiche sur l’écran à la fin du chrono."}</p>
      </div>
    );
  } else if (g.iAnswered || sent) {
    // Réponse envoyée : on ne dit rien de la justesse (le serveur ne la révèle pas avant la fin).
    const ms = answeredAt.current !== null ? Math.max(0, answeredAt.current - g.startedAt) : null;
    announce = tq.yourAnswer;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-[18px] py-4 text-center">
        <span aria-hidden className="grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full bg-card [@media(max-height:560px)]:h-16 [@media(max-height:560px)]:w-16">
          <svg viewBox="0 0 24 24" width="52" height="52" fill="none" stroke="#C6FF3D" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="[@media(max-height:560px)]:h-8 [@media(max-height:560px)]:w-8">{HOURGLASS}</svg>
        </span>
        <h1 className="font-display text-[clamp(2rem,11vw,2.75rem)] font-extrabold leading-[1.05]">{tq.yourAnswer}</h1>
        {ms !== null && (
          <p className="flex items-baseline justify-center gap-2">
            <span className="font-display text-[44px] font-extrabold leading-none text-lime">{fmtSec(ms)}</span>
            <span className="text-[17px] font-bold text-soft">pour répondre</span>
          </p>
        )}
        <p className="text-base text-soft">{tq.waitOthers} {g.answered}/{g.players}</p>
      </div>
    );
  } else {
    announce = intro ? `${counter}. Lecture de la question.` : `${counter}. Choisis ta réponse.`;
    const image = q.image && <img src={q.image} alt="" draggable={false} className="mx-auto min-h-0 max-h-[24dvh] shrink rounded-[28px] object-contain" />;
    body = (
      <>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-base font-bold text-soft">{counter}</span>
          {q.multiple && <span className="rounded-full bg-card px-3 py-1 text-sm font-bold">{tq.multiple}</span>}
        </div>
        <h1 className="break-words font-display text-[clamp(1.25rem,3.6dvh,1.5rem)] font-extrabold leading-[1.15]">{q.text}</h1>
        {image}
        {intro ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-soft">{tq.reading}</p>
            <TimerBar g={g} part="circle" />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-1 content-end gap-[clamp(.5rem,2.6dvh,1.375rem)] landscape:sm:grid-cols-2 [@media(max-height:700px)]:gap-2">
            {q.choices.map((c, i) => (
              <ChoiceCard key={i} i={i} c={c} g={g} state="open" dense={q.choices.length > 4} checked={picked.includes(i)} onClick={open ? () => onPick(i) : undefined} />
            ))}
          </div>
        )}
        {open && q.multiple && (
          <>
            <p className="sr-only">{tq.pickMany}</p>
            <button type="button" disabled={picked.length === 0 || sent} onClick={() => send(picked)} className="btn-lime sticky bottom-0 z-10 min-h-14 shrink-0 py-3 text-2xl">{tq.validate}{picked.length > 0 ? ` (${picked.length})` : ""}</button>
          </>
        )}
      </>
    );
  }

  const showBar = isPlayer && (intro || g.phase === "question" || g.phase === "summary");
  const pill = isPlayer && g.phase === "question" ? <TimerBar g={g} part="circle" /> : null;
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3">
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {pill && (timerSlot ? createPortal(pill, timerSlot) : <div className="self-end">{pill}</div>)}
      {showBar && <TimerBar g={g} part="slim" />}
      {body}
    </div>
  );
}

// ---- Vue du jeu ---------------------------------------------------------------------------------------------------
/** `big` = écran principal (TV, host, distanciel) ; sinon téléphone d'un joueur ou de l'hôte en salon. `timerSlot` = emplacement du chrono dans l'en-tête du téléphone. */
export function QuizView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = view.game?.view as QuizViewData | undefined;
  const [picked, setPicked] = useState<number[]>([]);
  useEffect(() => setPicked([]), [g?.question.id]); // nouvelle question : on repart de zéro
  if (!g) return null;
  if (!big) return <PhoneQuiz view={view} g={g} timerSlot={timerSlot} />;
  const q = g.question;
  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const intro = g.phase === "intro";
  const revealed = g.phase === "reveal" || g.phase === "summary" || g.phase === "done";
  const send = (choices: number[]) => conn.send({ t: "play.act", name: "answer", data: { choices } });
  const canAnswer = isPlayer && !g.iAnswered && g.phase === "question";
  const onPick = (i: number) => {
    if (!canAnswer) return;
    if (!q.multiple) { send([i]); return; }
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  };
  const state = revealed ? "reveal" : g.iAnswered ? "locked" : "open";
  const gain = g.gain ?? 0;
  const summary = g.phase === "summary";

  const head = (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <span className="chip-room text-[clamp(1rem,3vmin,2rem)]">{t.roomLabel} {view.code}</span>
        <TimerBar g={g} big part="circle" />
      </div>
      <div className="flex shrink-0 flex-col items-center gap-[.8vmin] text-center">
        <span className="flex items-center gap-3 font-bold text-soft text-[clamp(1rem,3.4vmin,2.2rem)]">{tq.question} {g.index + 1}/{g.total}
          {q.multiple && <span className="rounded-full bg-card px-3 py-0.5 text-[.7em]">{tq.multiple}</span>}</span>
        {!summary && <h2 className="max-w-[min(72rem,94vw)] font-display text-[clamp(1.5rem,6.6vmin,4.6rem)] font-extrabold leading-[1.05] tracking-[-.02em]">{q.text}</h2>}
      </div>
    </>
  );
  const image = q.image && !summary && (
    <img src={q.image} alt="" draggable={false} className={`mx-auto min-h-0 rounded-[28px] object-contain ${intro ? "max-h-[38vh]" : "max-h-[22vh] shrink"}`} />
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-[1.6vmin]">
      {head}
      {image}
      {intro && (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2vmin]">
          <p className="text-center text-[clamp(1rem,3.2vmin,2.2rem)] text-soft">{tq.reading}</p>
          <TimerBar g={g} big part="bar" />
        </div>
      )}
      {summary && <SpeedSummary view={view} g={g} />}
      {isPlayer && revealed && !summary && (
        <p role="status" className={`rounded-3xl p-3 text-center font-display text-xl font-extrabold ${g.correct ? "bg-lime text-ink" : gain > 0 ? "bg-amber text-ink" : "bg-pink text-ink"}`}>
          {g.correct ? tq.right : gain > 0 ? tq.partial : tq.wrong} · +{gain} {tq.points}
        </p>
      )}
      {!intro && !summary && <div className={`grid min-h-0 flex-1 auto-rows-fr gap-[1.6vmin] ${gridCols(q.choices.length, true)}`}>
        {q.choices.map((c, i) => (
          <ChoiceCard key={i} i={i} c={c} g={g} big state={state}
            checked={g.iAnswered ? g.myChoices?.includes(i) : picked.includes(i)}
            onClick={canAnswer ? () => onPick(i) : undefined} />
        ))}
      </div>}
      {canAnswer && q.multiple && (
        <button disabled={picked.length === 0} onClick={() => send(picked)} className="btn-lime min-h-16 py-4 text-2xl">{tq.validate}</button>
      )}
      {isPlayer && g.iAnswered && !revealed && <p className="text-center text-soft">✓ {tq.yourAnswer} · {tq.waitOthers}</p>}
      {isPlayer && canAnswer && !q.multiple && <p className="text-center text-sm text-soft">{tq.pickOne}</p>}
      {isPlayer && canAnswer && q.multiple && <p className="text-center text-sm text-soft">{tq.pickMany}</p>}
    </div>
  );
}

// ---- Réglages avant le lancement (hôte) -----------------------------------------------------------------------------
export interface QuizOptions { themeId?: string }

/** Réglages avant lancement : seulement le thème (le temps vient de chaque question, le nombre = toutes les questions du thème). */
export function useQuizOptions() {
  const [themeId, setThemeId] = useState<string>("");
  const options: QuizOptions = themeId ? { themeId } : {};
  return { themeId, setThemeId, options };
}

/** Catégories façon « Netflix » regroupant les thèmes réels du quiz. */
const CATEGORIES: { name: string; ids: string[] }[] = [
  { name: "Populaires", ids: ["culture-generale", "culture-pop"] },
  { name: "Culture et loisirs", ids: ["geographie"] },
  { name: "Sciences et nature", ids: ["sciences", "animaux"] },
];
const MIX_NAME = "Mélange";
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Nom du thème choisi (« Mélange » = tous les thèmes), pour le bouton « Sélectionner … ». */
export const themeLabel = (themeId: string) => (themeId ? THEMES.find((th) => th.id === themeId)?.name ?? MIX_NAME : MIX_NAME);

/** Tuile 156×86 (maquette TelChoixQuiz) : dégradé sombre teinté, emoji penché à droite ; la tuile choisie passe en lime. */
function ThemeTile({ name, emoji, color, on, onPick }: { name: string; emoji: string; color: string; on: boolean; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick}
      className={`relative flex h-[86px] w-[156px] shrink-0 snap-start flex-col justify-center overflow-hidden rounded-[18px] px-3.5 text-left ${on ? "text-ink ring-2 ring-[#F6F3FF]" : "text-[#F6F3FF]"}`}
      style={{ background: on ? "#C6FF3D" : `linear-gradient(135deg, ${color}66 0%, #271E5E 70%)` }}>
      <span aria-hidden className="absolute -bottom-3.5 -right-1.5 -rotate-12 text-[64px] leading-none opacity-95 drop-shadow-[0_4px_6px_rgba(0,0,0,.35)]">{emoji}</span>
      <span className="relative max-w-[70%] font-display text-[18px] font-extrabold leading-[1.1]">{name}</span>
      {on && <span aria-hidden className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-xs text-lime">✓</span>}
    </button>
  );
}

/** Sélecteur de thème : recherche, catégories, rangées de tuiles (le quiz n'a plus de réglage nombre/temps). `full` = plein écran téléphone. */
export function QuizSetup({ o, full }: { o: ReturnType<typeof useQuizOptions>; full?: boolean }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const needle = norm(q.trim());
  const rows = CATEGORIES
    .filter((c) => !cat || c.name === cat)
    .map((c) => ({ name: c.name, items: THEMES.filter((th) => c.ids.includes(th.id) && (!needle || norm(th.name).includes(needle))) }))
    .filter((c) => c.items.length > 0);
  const known = new Set(CATEGORIES.flatMap((c) => c.ids));
  const other = !cat ? THEMES.filter((th) => !known.has(th.id) && (!needle || norm(th.name).includes(needle))) : [];
  if (other.length) rows.push({ name: "Autres", items: other });
  const showMix = (!cat || cat === "Pour rire") && (!needle || norm(MIX_NAME).includes(needle) || norm(tq.allThemes).includes(needle));
  const cats = [...CATEGORIES.map((c) => c.name), "Pour rire"];
  const chip = (on: boolean) => `inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-[15px] font-bold ${on ? "bg-violet text-white" : "border-2 border-line2"}`;
  const row = (expanded: boolean) => `flex gap-2.5 pb-1 ${expanded ? "flex-wrap" : "snap-x overflow-x-auto overscroll-x-contain [scrollbar-width:none]"}`;
  const empty = rows.length === 0 && !showMix;
  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3 text-left" : "grid w-full max-w-3xl gap-3 rounded-[28px] bg-panel p-4 text-left"}>
      {!full && <h3 className="font-display text-2xl font-extrabold">Quiz : choisis un thème</h3>}
      <label className="flex h-12 shrink-0 items-center gap-2.5 rounded-full border-2 border-line2 bg-card px-[18px] focus-within:border-lime">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#F6F3FF" strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un thème" placeholder="Rechercher un thème…" enterKeyHint="search" autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[17px] font-medium text-[#F6F3FF] outline-none placeholder:text-soft" />
      </label>
      <div className="flex shrink-0 gap-2 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Catégories">
        <button type="button" aria-pressed={cat === ""} onClick={() => setCat("")} className={chip(cat === "")}>Tous</button>
        {cats.map((c) => <button type="button" key={c} aria-pressed={cat === c} onClick={() => setCat(c)} className={chip(cat === c)}>{c}</button>)}
      </div>
      <div role="radiogroup" aria-label={tq.theme} className={`grid content-start gap-3.5 overflow-y-auto overflow-x-hidden p-1 ${full ? "min-h-0 flex-1" : "max-h-[40vh]"}`}>
        {rows.map((c) => (
          <section key={c.name} className="grid gap-1.5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl font-extrabold">{c.name}</h2>
              {!cat && <button type="button" onClick={() => setCat(c.name)} className="inline-flex min-h-11 items-center px-1 text-sm font-bold text-lime">Voir tout ›</button>}
            </div>
            <div className={row(!!cat)}>
              {c.items.map((th) => <ThemeTile key={th.id} name={th.name} emoji={th.emoji} color={hueColor(th.hue)} on={o.themeId === th.id} onPick={() => o.setThemeId(th.id)} />)}
            </div>
          </section>
        ))}
        {showMix && (
          <section className="grid gap-1.5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl font-extrabold">Pour rire</h2>
              {!cat && <button type="button" onClick={() => setCat("Pour rire")} className="inline-flex min-h-11 items-center px-1 text-sm font-bold text-lime">Voir tout ›</button>}
            </div>
            <div className={row(!!cat)}><ThemeTile name={MIX_NAME} emoji="🎲" color="#C6FF3D" on={o.themeId === ""} onPick={() => o.setThemeId("")} /></div>
          </section>
        )}
        {empty && <p role="status" className="text-soft">Aucun thème ne correspond à « {q} ».</p>}
      </div>
    </div>
  );
}

/** Réglages du quiz en une seule vue (modale hôte) : thèmes en pastilles. */
export function QuizSettings({ o }: { o: ReturnType<typeof useQuizOptions> }) {
  const chip = (on: boolean) => `inline-flex min-h-11 items-center rounded-full px-5 text-lg font-bold ${on ? "bg-lime text-ink" : "border-2 border-line2"}`;
  return (
    <div className="grid gap-4">
      <div role="radiogroup" aria-label={tq.theme} className="flex flex-wrap gap-2.5">
        <button type="button" role="radio" aria-checked={o.themeId === ""} onClick={() => o.setThemeId("")} className={chip(o.themeId === "")}>🎲 {tq.allThemes}</button>
        {THEMES.map((th) => (
          <button type="button" key={th.id} role="radio" aria-checked={o.themeId === th.id} onClick={() => o.setThemeId(th.id)} className={chip(o.themeId === th.id)}>{th.emoji} {th.name}</button>
        ))}
      </div>
      <p className="text-base text-soft">Chaque question s'affiche 5 s seule, puis les options apparaissent et le chrono démarre.</p>
    </div>
  );
}

/** Boutons de l'hôte pendant le quiz : passer le minuteur, question suivante. */
export function QuizHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = view.game?.view as QuizViewData | undefined;
  if (!g || g.phase === "done") return null;
  const ghost = wide ? "d-ghost" : "btn-ghost px-5 py-3 text-lg", lime = wide ? "d-lime" : "btn-lime px-5 py-3 text-lg";
  const skipResults = <button onClick={() => conn.send({ t: "host.cmd", name: "skip" })} className={ghost}>Passer les résultats</button>;
  if (g.phase === "summary") return skipResults;
  if (g.phase === "intro" || g.phase === "question")
    return <button onClick={() => conn.send({ t: "host.cmd", name: "skip" })} className={ghost}>{g.phase === "intro" ? tq.showOptions : tq.skip}</button>;
  const last = g.index + 1 >= g.total;
  return (
    <>
      {skipResults}
      <button onClick={() => conn.send({ t: "host.cmd", name: "next" })} className={lime}>{last ? tq.seeResults : tq.next} ›</button>
    </>
  );
}
