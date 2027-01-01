import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { RoomView } from "@canape/core";
import { BLIND_THEMES } from "@canape/game-blindtest/meta";
import { conn } from "../net";
import { t, tb } from "../i18n";
import { Timer } from "../Timer";
import { ThemePicker } from "../ThemeGallery";
import { QuizAnswers, QuizTimer, SpeedBoard, fmtSec, tq } from "./QuizView";
import { setMuted, unlockAudio, useQuizSounds, useSoundState } from "../sound";
import { Prompt, Screen } from "../ds";
import { HostBtn, hostCmd } from "../ds/host";
import { AnsweredStack, Verdict, WaitPanel, QuizMeta, QuizNote, RankList } from "../ds/quiz";
import { Cover, Equalizer, Vinyl } from "../ds/blind";

/** Ce que le blind test envoie à chaque rôle (voir `blindTestGame.view`). L'audio n'est présent que sur l'écran principal, pendant l'écoute. */
export interface BlindViewData {
  index: number; total: number; phase: "intro" | "listen" | "reveal" | "summary" | "done";
  seconds: number; introMs: number; summaryMs?: number; revealMs?: number; startedAt: number; endsAt: number; themeId: string | null; skipped: number;
  question: { id: string; text: string; ask: "title" | "artist"; kind?: string; choices: { text?: string }[]; choiceCount: number; multiple: boolean; correct?: number[] };
  audio?: { src: string; start: number; end: number; at?: number; jump?: number };
  /** Saut automatique dès que le morceau est trouvé (réglable par l'hôte) ; le morceau en cours a-t-il un refrain défini ? */
  autoSkip?: boolean; hasChorus?: boolean;
  /** Le serveur prépare encore le son de ce morceau. */
  loading?: boolean;
  track?: { title: string; artist: string; cover: string | null };
  answered: number; players: number; rights: Record<string, number>; finished: boolean;
  counts?: number[]; speeds?: { playerId: string; ms: number | null; ok: boolean; gain?: number }[]; answeredIds?: string[];
  iAnswered?: boolean; myChoices?: number[]; correct?: boolean; gain?: number;
}

const dataOf = (view: RoomView) => view.game?.view as BlindViewData | undefined;

/** Texte d'état (barre du bas de l'écran principal, annonces). */
export function blindStatus(view: RoomView): string | null {
  const g = dataOf(view);
  if (!g) return null;
  // L'écran principal affiche déjà le compte à rebours, le titre et l'artiste : la barre ne les répète pas (sauf le compte de réponses d'un joueur en distanciel).
  if (g.phase === "intro") return g.loading ? tb.loading : null;
  if (g.phase === "listen") return g.iAnswered !== undefined ? `${g.answered}/${g.players} ${tb.answers}` : null;
  if (g.phase === "summary") return tb.statusSummary;
  return null;
}

// ---- Audio : un seul <audio> caché, réutilisé de morceau en morceau (le geste « Activer le son » le débloque pour toute la partie) --------------
const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
let soundUnlocked = false; // un geste utilisateur a déjà eu lieu sur cette page

/** Le téléphone d'un joueur ne joue jamais l'audio, sauf en distanciel où chacun est son propre écran principal. */
export function playsAudio(view: RoomView): boolean {
  return view.you.role === "display" || view.mode === "distance" || (view.mode === "host" && view.you.role === "host");
}

function useAudioDeck(g: BlindViewData, enabled: boolean) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [unlocked, setUnlocked] = useState(soundUnlocked);
  const [retry, setRetry] = useState(0);
  const src = enabled ? g.audio?.src : undefined;
  const start = g.audio?.start ?? 0, end = g.audio?.end ?? 0, startedAt = g.audio?.at ?? g.startedAt; // `at` : instant du saut au refrain

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!src) { el.pause(); setPlaying(false); setBlocked(false); setFailed(false); return; }
    let live = true;
    setFailed(false);
    let from = start, to = end;
    const begin = () => {
      // Arrivée en cours d'écoute (rechargement) : on se cale sur l'horloge du serveur.
      // Extrait de secours (30 s) à la place du morceau entier : le repère `start` peut dépasser sa durée, on reprend au début.
      const short = Number.isFinite(el.duration) && start > el.duration - 5;
      from = short ? 0 : start;
      to = short ? end - start : end;
      const pos = from + Math.max(0, (conn.serverNow() - startedAt) / 1000);
      if (pos >= to) return;
      try { el.currentTime = pos; } catch { /* pas encore positionnable */ }
      el.play().then(() => { if (live) { setPlaying(true); setBlocked(false); } })
        .catch(() => { if (live) { setPlaying(false); setBlocked(true); } }); // lecture automatique refusée : il faut un geste
    };
    const onTime = () => { if (el.currentTime >= to) { el.pause(); setPlaying(false); } };
    const onEnd = () => setPlaying(false);
    const onErr = () => { if (live) { console.error("[blindtest] musique introuvable ou illisible", { morceau: g.question.id, numero: g.index + 1, src }); setFailed(true); setPlaying(false); } };
    // Saut au refrain (même morceau déjà chargé) : on se replace sans recharger l'audio.
    const sameLoaded = el.dataset.src === src && el.readyState >= 1;
    if (sameLoaded) begin(); else el.addEventListener("loadedmetadata", begin, { once: true });
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);
    el.preload = "auto";
    el.volume = 0.7; // un peu en retrait (le réglage système reste au joueur ; iPhone ignore cette valeur)
    if (!sameLoaded) { el.dataset.src = src; el.src = src; el.load(); }
    return () => {
      live = false;
      el.removeEventListener("loadedmetadata", begin);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("ended", onEnd);
      el.removeEventListener("error", onErr);
      el.pause();
    };
  }, [src, start, end, startedAt, retry]);
  useEffect(() => { if (ref.current) ref.current.muted = muted; }, [muted]);

  /** Geste utilisateur : débloque la lecture automatique (silence sur le même élément), puis relance le morceau en cours. */
  const unlock = () => {
    const el = ref.current;
    if (el) { el.src = SILENT_WAV; el.play().catch(() => {}); }
    unlockAudio(); // même geste : débloque aussi les effets sonores
    soundUnlocked = true;
    setUnlocked(true);
    setBlocked(false);
    setRetry((n) => n + 1);
  };
  const element = <audio ref={ref} hidden preload="none" aria-hidden />;
  return { element, blocked, playing, failed, muted, setMuted, unlocked, unlock };
}

/** Annonces d'état de l'audio (lecteurs d'écran) ; le message visible « son bloqué / coupé » est l'avertissement de l'en-tête (`DeckWarning`). */
function SoundControls({ deck }: { deck: ReturnType<typeof useAudioDeck> }) {
  return <p role="status" aria-live="polite" className={deck.failed ? "ds-t-body bt-warn" : "sr-only"}>{deck.failed ? tb.audioError : deck.playing ? tb.listening : ""}</p>;
}

/** Avertissement en haut de l'écran qui joue la musique : son bloqué par le navigateur ou coupé ; un toucher/clic le règle. */
function DeckWarning({ deck }: { deck: ReturnType<typeof useAudioDeck> }) {
  const s = useSoundState();
  const blocked = !deck.unlocked || deck.blocked || !s.unlocked;
  if (!blocked && !deck.muted && !s.muted) return null;
  return (
    <button type="button" className="snd-warn" role="status" onClick={() => { deck.unlock(); deck.setMuted(false); setMuted(false); }}>
      <span aria-hidden>🔇</span> {blocked ? t.soundBlocked : t.soundMuted}
    </button>
  );
}

const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };
const PICK_PHONE = "Choisis sur ton téléphone. Le plus rapide gagne le plus de points.";
const PICK_BELOW = "Choisis ci-dessous. Le plus rapide gagne le plus de points.";

/** Secondes restantes avant `endsAt` (horloge du serveur), rafraîchies tant que `on`. */
function useSeconds(endsAt: number, on: boolean): number {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [endsAt, on]);
  return on ? Math.max(0, Math.ceil((endsAt - conn.serverNow()) / 1000)) : 0;
}

/**
 * Tous les écrans du blind test, pour tous les rôles, bâtis sur les blocs partagés du quiz (`ds/quiz`, `QuizView`) :
 * grand écran = cadre `Screen` ; téléphone = même colonne que `PhoneQuiz` (repère, chrono en pastille + barre, contenu).
 * Propres au blind test : vinyle, pochette, équaliseur.
 */
function BlindScreen({ view, g, big, timerSlot }: { view: RoomView; g: BlindViewData; big: boolean; timerSlot?: HTMLElement | null }) {
  const q = g.question;
  const deck = useAudioDeck(g, playsAudio(view));
  const plays = playsAudio(view);
  const tv = view.you.role === "display";
  const isPlayer = !tv && g.iAnswered !== undefined;
  const intro = g.phase === "intro", listen = g.phase === "listen", reveal = g.phase === "reveal", summary = g.phase === "summary";
  const afterQ = reveal || summary || g.phase === "done";
  const [sent, setSent] = useState<number | null>(null); // anti double-appui
  useEffect(() => setSent(null), [q.id, g.index]);
  useEffect(() => {
    if (sent === null || g.iAnswered) return;
    const id = setTimeout(() => setSent(null), 3000); // réponse jamais confirmée : on rouvre la saisie
    return () => clearTimeout(id);
  }, [sent, g.iAnswered]);
  const open = isPlayer && listen && !g.iAnswered && sent === null;
  const headRef = useRef<HTMLDivElement>(null);
  // Focus sur le titre à chaque nouveau morceau : lecteurs d'écran et clavier suivent le déroulé.
  useEffect(() => { headRef.current?.focus({ preventScroll: true }); }, [g.index]);
  const secs = useSeconds(g.endsAt, intro);

  const timing = !g.loading && (intro || listen || reveal || summary);
  const theme = g.themeId ? (BLIND_THEMES.find((x) => x.id === g.themeId)?.name ?? tb.mix) : tb.mix;
  const counter = `${tb.track} ${g.index + 1}/${g.total}`;
  const finders = (g.speeds ?? []).filter((r) => r.ok && r.ms !== null);
  const ok = !!g.correct, gain = g.gain ?? 0;
  const mine = (g.speeds ?? []).find((x) => x.playerId === view.you.playerId);
  const rank = (g.speeds ?? []).filter((x) => x.ms !== null).findIndex((x) => x.playerId === view.you.playerId);
  const detail = [mine ? (mine.ms === null ? tb.noAnswer : fmtSec(mine.ms)) : "", mine?.ms != null && rank >= 0 ? (rank === 0 ? "1er à répondre" : `${rank + 1}e à répondre`) : "", `+${gain} ${tq.points}`].filter(Boolean).join(" · ");
  const hear = plays ? tb.listenHere : tb.listenOnScreen;
  const answeredAvatars = (g.answeredIds ?? []).slice(0, 6).flatMap((id) => view.players.find((p) => p.playerId === id)?.avatar ?? []);

  const heading = intro ? (g.loading ? tb.loading : tb.listen) : q.text;
  const sub = intro ? (g.loading ? tb.loadingSub : `${tb.listenSub} ${secs} s`) : listen ? (!isPlayer ? (big ? PICK_PHONE : hear) : plays ? PICK_BELOW : tb.listenOnScreen) : "";
  const announce = intro ? `${counter}. ${tb.listen}` : listen ? `${q.text} ${isPlayer ? tb.pickOne : ""}` : reveal && g.track ? `${tb.correctAnswer} : ${g.track.title}, ${g.track.artist}` : "";

  const answers = (state: "open" | "locked" | "reveal") => (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [justify-content:safe_flex-end]">
      <QuizAnswers g={{ question: q, counts: g.counts, myChoices: g.myChoices?.length ? g.myChoices : sent !== null ? [sent] : [] }} state={state} picked={sent !== null ? [sent] : []}
        onPick={open ? (i) => { setSent(i); buzz(); conn.send({ t: "play.act", name: "answer", data: { choices: [i] } }); } : undefined} />
    </div>
  );
  /** Révélation : pochette, titre, artiste ; le titre n'existe que dans cette phase (jamais avant côté serveur). */
  const found = (gt: NonNullable<BlindViewData["track"]>) => (
    <div className="bt-stage">
      <Cover src={gt.cover} alt={`${tb.cover} : ${gt.title}`} noneLabel={tb.coverNone} />
      <div className="bt-text">
        <span className="bt-badge" data-ok={finders.length > 0 ? "true" : undefined}>{finders.length ? "Trouvé !" : "Personne n’a trouvé"}</span>
        <div ref={headRef} tabIndex={-1} style={{ outline: "none" }}><Prompt as="h2" text={gt.title} /></div>
        <p className="ds-t-sub bt-pink ds-balance">{gt.artist}</p>
      </div>
    </div>
  );
  const finderRows = finders.slice(0, 3).flatMap((r, k) => {
    const p = view.players.find((x) => x.playerId === r.playerId);
    return p ? [{ id: r.playerId, rank: String(k + 1), avatar: p.avatar, name: p.pseudo, value: fmtSec(r.ms!), gain: r.gain ? `+${r.gain} ${tq.points}` : undefined, ok: true, first: k === 0, me: r.playerId === view.you.playerId }] : [];
  });
  const verdict = isPlayer && afterQ
    ? <Verdict row={big} kind={ok ? "ok" : "ko"} title={ok ? tb.right : tb.wrong}><p className="dq-note">{detail}</p></Verdict> : null;

  let body: ReactNode;
  if (summary && (big || view.mode === "distance")) {
    body = <SpeedBoard view={view} rows={g.speeds ?? []} auto={tv} />;
  } else if (afterQ && g.track) {
    // Même écran partout : verdict (joueur), pochette + titre + artiste, puis les premiers à avoir trouvé (grand écran).
    body = (
      <>
        {!big && verdict}
        {found(g.track)}
        {big && finderRows.length > 0 && <RankList rows={finderRows} />}
      </>
    );
  } else if (afterQ) {
    body = <div className="dq-center"><p className="ds-t-body bt-soft" style={{ margin: 0 }}>{tb.answerAtEnd}</p></div>;
  } else if (!big && listen && isPlayer && (g.iAnswered || sent !== null)) {
    body = <WaitPanel title={t.sent} sub={`${t.waitOthers} ${g.answered}/${g.players}`} />;
  } else {
    const art = big || plays; // le téléphone d'un joueur du salon n'entend rien : pas de vinyle
    body = (
      <>
        {!big && <QuizMeta>{counter}</QuizMeta>}
        <div className="bt-stage">
          {art && <Vinyl spin={listen && (deck.playing || !plays)} />}
          <div className="bt-text">
            <div ref={headRef} tabIndex={-1} style={{ outline: "none" }}><Prompt as="h2" text={heading} /></div>
            {sub && <QuizNote>{sub}</QuizNote>}
            {plays && <SoundControls deck={deck} />}
          </div>
        </div>
        {listen && isPlayer && answers(open ? "open" : "locked")}
        {listen && !isPlayer && big && <Equalizer on={deck.playing || !plays} label={plays ? tb.listening : tb.listenOnScreen} />}
      </>
    );
  }

  const content = (
    <>
      {deck.element}
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {g.skipped > 0 && <p role="status" className="ds-t-small bt-warn">{tb.skippedNote.replace("{n}", String(g.skipped))}</p>}
      {body}
    </>
  );
  // Le chrono du quiz (anneau grand écran, pastille téléphone, barre fine) : mêmes tailles et places.
  const timerData = g;
  if (big) {
    let foot: ReactNode = null;
    if (listen && isPlayer && !open && (g.iAnswered || sent !== null)) foot = <QuizNote>{t.sent} · {t.waitOthers}</QuizNote>;
    else if (listen && tv) foot = <AnsweredStack avatars={answeredAvatars} label={`${g.answered}/${g.players} ${tb.answers}`} />;
    else if (verdict) foot = verdict;
    return (
      <Screen code={view.code} roomLabel={t.roomLabel} title={<QuizMeta>{theme} · {counter}</QuizMeta>} foot={foot}
        timer={timing ? <QuizTimer g={timerData} /> : undefined} tools={plays ? <DeckWarning deck={deck} /> : undefined}>
        {content}
      </Screen>
    );
  }
  const pill = timing ? <QuizTimer g={timerData} /> : null;
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
      {isPlayer && view.mode === "distance" && <DeckWarning deck={deck} />}
      {pill && (timerSlot ? createPortal(pill, timerSlot) : <div className="self-end">{pill}</div>)}
      {pill && <QuizTimer g={timerData} part="bar" />}
      {content}
    </div>
  );
}

/** `big` = écran principal (TV, host, distanciel sur grand écran) ; sinon téléphone d'un joueur ou de l'hôte en salon. */
export function BlindTestView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  // Effets sonores : écran principal, et téléphone en distanciel ; jamais sur le téléphone d'un joueur en salon.
  useQuizSounds(view, !!big || (view.mode === "distance" && view.you.role !== "display"));
  if (!g) return null;
  return <BlindScreen view={view} g={g} big={!!big} timerSlot={timerSlot} />;
}

// ---- Réglages avant le lancement (hôte) ---------------------------------------------------------------------------------------------------
export interface BlindOptions { themeId?: string }

export function useBlindOptions() {
  const [themeId, setThemeId] = useState<string>("");
  const options: BlindOptions = themeId ? { themeId } : {};
  return { themeId, setThemeId, options };
}

/** Nom du thème choisi (« Mélange » = tous les thèmes), pour le bouton « Sélectionner … ». */
export const blindThemeLabel = (themeId: string) => (themeId ? BLIND_THEMES.find((th) => th.id === themeId)?.name ?? tb.mix : tb.mix);
export const blindThemeCount = (themeId: string) => (themeId ? BLIND_THEMES.find((th) => th.id === themeId)?.count : undefined) ?? BLIND_THEMES.reduce((n, th) => n + th.count, 0);

/** Sélecteur de playlist du blind test : recherche + galerie par catégorie. */
export function BlindSetup({ o }: { o: ReturnType<typeof useBlindOptions> }) {
  return <ThemePicker blind o={o} label={tb.theme} />;
}

/** Boutons de l'hôte pendant le blind test : passer, suivant, refrain, saut automatique. */
export function BlindHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  // Saut automatique dès que le morceau est trouvé, ou saut à la main : réglage de l'hôte, valable pour toute la partie.
  const toggle = (
    <HostBtn key="auto" wide={wide} variant="ghost" role="switch" aria-checked={!!g.autoSkip} onClick={hostCmd("autoskip", { on: !g.autoSkip })}>
      {g.autoSkip ? tb.autoSkipOn : tb.autoSkipOff}
    </HostBtn>
  );
  const chorus = g.phase === "listen" && g.hasChorus ? <HostBtn key="chorus" wide={wide} onClick={hostCmd("chorus")}>{tb.chorus}</HostBtn> : null;
  if (g.phase === "summary") return <HostBtn wide={wide} variant="ghost" onClick={hostCmd("skip")}>{t.skipResults}</HostBtn>;
  if (g.phase === "intro") return <><HostBtn wide={wide} onClick={hostCmd("skip")}>{tb.skipIntro} ›</HostBtn>{toggle}</>;
  if (g.phase === "listen") return <>{chorus}<HostBtn wide={wide} variant="ghost" onClick={hostCmd("skip")}>{t.skipTimer}</HostBtn>{toggle}</>;
  return (
    <>
      {toggle}
      <HostBtn wide={wide} variant="ghost" onClick={hostCmd("skip")}>{t.skipResults}</HostBtn>
      <HostBtn wide={wide} onClick={hostCmd("next")}>{g.index + 1 >= g.total ? t.seeResults : t.next} ›</HostBtn>
    </>
  );
}
