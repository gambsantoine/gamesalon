import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RoomView } from "@salon/core";
import { BLIND_THEMES } from "@salon/game-blindtest/meta";
import { conn } from "../net";
import { t, tb } from "../i18n";
import { Avatar, hueColor } from "../avatar";
import { ChoiceCard, fmtSec, useCountdown } from "./QuizView";

/** Ce que le blind test envoie à chaque rôle (voir `blindTestGame.view`). L'audio n'est présent que sur l'écran principal, pendant l'écoute. */
export interface BlindViewData {
  index: number; total: number; phase: "intro" | "listen" | "reveal" | "summary" | "done";
  seconds: number; introMs: number; summaryMs?: number; startedAt: number; endsAt: number; themeId: string | null; skipped: number;
  question: { id: string; text: string; ask: "title" | "artist"; choices: { text?: string }[]; choiceCount: number; multiple: boolean; correct?: number[] };
  audio?: { src: string; start: number; end: number };
  track?: { title: string; artist: string; cover: string | null };
  answered: number; players: number; rights: Record<string, number>; finished: boolean;
  counts?: number[]; speeds?: { playerId: string; ms: number | null; ok: boolean }[]; answeredIds?: string[];
  iAnswered?: boolean; myChoices?: number[]; correct?: boolean; gain?: number;
}

const dataOf = (view: RoomView) => view.game?.view as BlindViewData | undefined;

/** Texte d'état (barre du bas de l'écran principal, annonces). */
export function blindStatus(view: RoomView): string | null {
  const g = dataOf(view);
  if (!g) return null;
  if (g.phase === "intro") return tb.statusIntro;
  if (g.phase === "listen") return `${g.answered}/${g.players} ${tb.answers}`;
  if (g.phase === "summary") return tb.statusSummary;
  if (g.phase === "reveal") return `${g.track ? `${g.track.title} — ${g.track.artist}` : tb.correctAnswer} · ${tb.votes}`;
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
  const start = g.audio?.start ?? 0, end = g.audio?.end ?? 0, startedAt = g.startedAt;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!src) { el.pause(); setPlaying(false); setBlocked(false); setFailed(false); return; }
    let live = true;
    setFailed(false);
    const begin = () => {
      // Arrivée en cours d'écoute (rechargement) : on se cale sur l'horloge du serveur.
      const pos = start + Math.max(0, (conn.serverNow() - startedAt) / 1000);
      if (pos >= end) return;
      try { el.currentTime = pos; } catch { /* pas encore positionnable */ }
      el.play().then(() => { if (live) { setPlaying(true); setBlocked(false); } })
        .catch(() => { if (live) { setPlaying(false); setBlocked(true); } }); // lecture automatique refusée : il faut un geste
    };
    const onTime = () => { if (el.currentTime >= end) { el.pause(); setPlaying(false); } };
    const onEnd = () => setPlaying(false);
    const onErr = () => { if (live) { setFailed(true); setPlaying(false); } };
    el.addEventListener("loadedmetadata", begin, { once: true });
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);
    el.preload = "auto";
    el.src = src;
    el.load();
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
    soundUnlocked = true;
    setUnlocked(true);
    setBlocked(false);
    setRetry((n) => n + 1);
  };
  const element = <audio ref={ref} hidden preload="none" aria-hidden />;
  return { element, blocked, playing, failed, muted, setMuted, unlocked, unlock };
}

/** Équaliseur animé : aucune vidéo, aucune pochette avant la révélation. Décoratif (aria-hidden). */
function Equalizer({ active, bars = 28 }: { active: boolean; bars?: number }) {
  return (
    <div aria-hidden className={`eq ${active ? "eq-on" : ""}`}>
      {Array.from({ length: bars }, (_, i) => <span key={i} className="eq-bar" style={{ animationDelay: `${(i * 97) % 700}ms`, animationDuration: `${520 + ((i * 53) % 480)}ms` }} />)}
    </div>
  );
}

/** Bouton « Activer le son » + coupure du son + annonces d'état, pour les écrans qui jouent l'audio. */
function SoundControls({ deck, big }: { deck: ReturnType<typeof useAudioDeck>; big?: boolean }) {
  const btn = `inline-flex min-h-12 items-center gap-2 rounded-full px-6 py-2 font-display font-extrabold ${big ? "text-[clamp(1.1rem,2.8vmin,2rem)]" : "text-lg"}`;
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (deck.blocked) ref.current?.focus(); }, [deck.blocked]);
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      {(!deck.unlocked || deck.blocked) && (
        <button ref={ref} type="button" onClick={deck.unlock} className={`${btn} bg-lime text-ink`}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>
          {tb.enableSound}
        </button>
      )}
      {deck.unlocked && !deck.blocked && (
        <button type="button" aria-pressed={deck.muted} onClick={() => deck.setMuted(!deck.muted)} className={`${btn} border-2 border-line2`}>
          {deck.muted ? tb.unmute : tb.mute}
        </button>
      )}
      <p role="status" aria-live="polite" className={deck.blocked || deck.failed ? `font-bold text-amber ${big ? "text-[clamp(1rem,2.4vmin,1.8rem)]" : "text-sm"}` : "sr-only"}>
        {deck.failed ? tb.audioError : deck.blocked ? tb.soundBlocked : deck.playing ? tb.listening : ""}
      </p>
    </div>
  );
}

// ---- Chrono (barre + pastille) ----------------------------------------------------------------------------------------------------
function Timer({ g, big, part = "full" }: { g: BlindViewData; big?: boolean; part?: "full" | "circle" | "bar" | "slim" }) {
  const intro = g.phase === "intro", summary = g.phase === "summary";
  const running = intro || summary || g.phase === "listen";
  const left = useCountdown(g.endsAt, running);
  const total = intro ? g.introMs : summary ? (g.summaryMs ?? 3000) : g.seconds * 1000;
  const frac = running ? Math.min(1, left / total) : 0;
  const secs = running ? Math.ceil(left / 1000) : 0;
  const white = intro || summary;
  const bar = (
    <div className={`${part === "slim" ? "h-2" : "h-2.5"} flex-1 overflow-hidden rounded-full bg-card ${part === "bar" ? "w-full max-w-[min(36rem,70vw)]" : ""}`}>
      <div className={`h-full rounded-full ${white ? "bg-white" : "bg-lime"} transition-[width] duration-200 ease-linear motion-reduce:transition-none`} style={{ width: `${frac * 100}%` }} />
    </div>
  );
  if (part === "slim") return <div className="w-full" aria-hidden>{bar}</div>;
  const circle = big ? (
    <span className={`flex shrink-0 items-center justify-center rounded-full border-[.18em] font-display font-extrabold tabular-nums ${white ? "border-white" : frac > 0 ? "border-lime" : "border-line2"} h-[clamp(3.25rem,13vmin,7rem)] w-[clamp(3.25rem,13vmin,7rem)] text-[clamp(1.4rem,5.5vmin,3.2rem)]`}>{secs}</span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-panel px-3.5 py-1.5 font-display text-xl font-extrabold tabular-nums">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke={white ? "#fff" : "#C6FF3D"} strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 3h6" /></svg>{secs} s
    </span>
  );
  return (
    <div className={`flex items-center gap-3 ${part === "bar" ? "justify-center" : ""}`} role="timer" aria-label={`${secs} secondes restantes`}>
      {part !== "circle" && bar}
      {part !== "bar" && circle}
    </div>
  );
}

/** Pochette (via le relais du serveur) ou pastille neutre si elle n'existe pas. */
function Cover({ track, size }: { track: NonNullable<BlindViewData["track"]>; size: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [track.cover]);
  return track.cover && !bad
    ? <img src={track.cover} alt={`${tb.cover} : ${track.title}`} draggable={false} onError={() => setBad(true)} className="rounded-[2.2vmin] object-cover shadow-lg" style={{ width: size, height: size }} />
    : <span role="img" aria-label={tb.coverNone} className="grid place-items-center rounded-[2.2vmin] bg-card text-[8vmin]" style={{ width: size, height: size }}>♪</span>;
}

/** Récapitulatif de fin de morceau (3 s) : qui a répondu, à quelle vitesse ; le premier répondant porte un badge texte. */
function SpeedSummary({ view, g }: { view: RoomView; g: BlindViewData }) {
  const rows = g.speeds ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-[1.4vmin]">
      <h2 className="font-display text-[clamp(1.6rem,6vmin,4rem)] font-extrabold leading-none">{tb.speedTitle}</h2>
      <ol className="flex min-h-0 w-full max-w-[min(64rem,92vw)] flex-1 flex-col justify-center gap-[1vmin] overflow-hidden">
        {rows.map((r, k) => {
          const p = view.players.find((x) => x.playerId === r.playerId);
          if (!p) return null;
          const none = r.ms === null;
          const first = k === 0 && !none && r.ok;
          return (
            <li key={r.playerId} className={`flex min-h-0 shrink items-center gap-[2vmin] rounded-full px-[2vmin] py-[.6vmin] text-[clamp(.95rem,3.2vmin,2.2rem)] font-bold ${first ? "bg-lime text-ink" : "bg-panel"} ${none ? "opacity-60" : ""}`}>
              <span className="w-[2ch] text-center font-display font-extrabold">{none ? "–" : k + 1}</span>
              <Avatar seed={p.avatar} size={36} />
              <span className="min-w-0 flex-1 truncate font-display font-extrabold">{p.pseudo}</span>
              {first && <span className="rounded-full bg-ink px-3 text-[.7em] font-extrabold text-lime">⚡ {tb.firstShort}</span>}
              <span className="tabular-nums">{none ? tb.noReply : fmtSec(r.ms!)}</span>
              {!none && <span aria-label={r.ok ? tb.right : tb.wrong} className={`grid h-[1.6em] w-[1.6em] shrink-0 place-items-center rounded-full ${r.ok ? "bg-ink text-lime" : "bg-pink text-ink"}`}>{r.ok ? "✓" : "✗"}</span>}
            </li>
          );
        })}
      </ol>
      <Timer g={g} big part="bar" />
    </div>
  );
}

const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };

// ---- Écran principal (TV, Host, Distanciel) -------------------------------------------------------------------------------------------
function BigBlind({ view, g }: { view: RoomView; g: BlindViewData }) {
  const deck = useAudioDeck(g, playsAudio(view));
  const q = g.question;
  const intro = g.phase === "intro", listen = g.phase === "listen", summary = g.phase === "summary";
  const revealed = g.phase === "reveal" || summary || g.phase === "done";
  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const canAnswer = isPlayer && listen && !g.iAnswered;
  const gain = g.gain ?? 0;
  const plays = playsAudio(view);
  const headRef = useRef<HTMLHeadingElement>(null);
  // Focus sur le titre du morceau à chaque nouveau morceau : lecteurs d'écran et clavier suivent le déroulé.
  useEffect(() => { headRef.current?.focus({ preventScroll: true }); }, [g.index]);
  const left = useCountdown(g.endsAt, intro);
  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-[1.6vmin]">
      {deck.element}
      <p className="sr-only" role="status" aria-live="polite">
        {intro ? `${tb.track} ${g.index + 1}/${g.total}. ${tb.listen}` : listen ? `${q.text} ${isPlayer ? tb.pickOne : ""}` : g.phase === "reveal" && g.track ? `${tb.correctAnswer} : ${g.track.title}, ${g.track.artist}` : ""}
      </p>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <span className="chip-room text-[clamp(1rem,3vmin,2rem)]">{t.roomLabel} {view.code}</span>
        <Timer g={g} big part="circle" />
      </div>
      <div className="flex shrink-0 flex-col items-center gap-[.8vmin] text-center">
        <span className="font-bold text-soft text-[clamp(1rem,3.4vmin,2.2rem)]">{tb.track} {g.index + 1}/{g.total}</span>
        {!summary && <h2 ref={headRef} tabIndex={-1} className="max-w-[min(72rem,94vw)] font-display text-[clamp(1.5rem,6.6vmin,4.6rem)] font-extrabold leading-[1.05] tracking-[-.02em] outline-none">{intro ? tb.listen : q.text}</h2>}
        {g.skipped > 0 && <span role="status" className="rounded-full bg-card px-3 py-0.5 text-[clamp(.8rem,2vmin,1.3rem)] text-amber">{tb.skippedNote.replace("{n}", String(g.skipped))}</span>}
      </div>

      {intro && (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2vmin]">
          <p className="text-center text-[clamp(1rem,3.2vmin,2.2rem)] text-soft">{tb.listenSub} {Math.max(0, Math.ceil(left / 1000))} s</p>
          <Timer g={g} big part="bar" />
          {plays && <SoundControls deck={deck} big />}
        </div>
      )}

      {listen && (
        <>
          <div className="min-h-[8vmin] flex-[0_1_22%]" role="img" aria-label={plays ? tb.listening : tb.listenOnScreen}><Equalizer active={deck.playing || !plays} /></div>
          {plays && <SoundControls deck={deck} big />}
        </>
      )}

      {revealed && !summary && g.track && (
        <div className="flex shrink-0 items-center justify-center gap-[3vmin]">
          <Cover track={g.track} size="clamp(7rem,22vmin,16rem)" />
          <div className="grid min-w-0 gap-[.6vmin] text-left">
            <p className="font-display text-[clamp(1.6rem,6vmin,4rem)] font-extrabold leading-[1.05]">{g.track.title}</p>
            <p className="text-[clamp(1.1rem,3.6vmin,2.6rem)] font-bold text-soft">{g.track.artist}</p>
          </div>
        </div>
      )}
      {summary && <SpeedSummary view={view} g={g} />}
      {isPlayer && revealed && !summary && (
        <p role="status" className={`rounded-3xl p-3 text-center font-display text-xl font-extrabold ${g.correct ? "bg-lime text-ink" : "bg-pink text-ink"}`}>
          {g.correct ? tb.right : tb.wrong} · +{gain} {tb.points}
        </p>
      )}
      {(listen || (revealed && !summary)) && (
        <div className={`grid min-h-0 flex-1 auto-rows-fr gap-[1.6vmin] grid-cols-2`}>
          {q.choices.map((c, i) => (
            <ChoiceCard key={i} i={i} c={c} g={g} big state={revealed ? "reveal" : g.iAnswered ? "locked" : "open"}
              onClick={canAnswer ? () => { buzz(); conn.send({ t: "play.act", name: "answer", data: { choices: [i] } }); } : undefined} />
          ))}
        </div>
      )}
      {isPlayer && g.iAnswered && listen && <p className="text-center text-soft">✓ {tb.yourAnswer} · {tb.waitOthers}</p>}
      {isPlayer && canAnswer && <p className="text-center text-sm text-soft">{tb.pickOne}</p>}
    </div>
  );
}

// ---- Téléphone (salon) : 4 grandes formes, jamais d'audio ni de bonne réponse avant la révélation ------------------------------------
const HOURGLASS = <path d="M6 3h12M6 21h12M7 3v3.5a5 5 0 0 0 2 4L12 12l-3 1.5a5 5 0 0 0-2 4V21M17 3v3.5a5 5 0 0 1-2 4L12 12l3 1.5a5 5 0 0 1 2 4V21" />;

function PhoneBlind({ view, g, timerSlot }: { view: RoomView; g: BlindViewData; timerSlot?: HTMLElement | null }) {
  const q = g.question;
  const deck = useAudioDeck(g, playsAudio(view)); // seulement si ce téléphone est un écran principal (distanciel)
  const [sent, setSent] = useState(false); // anti double-appui
  const answeredAt = useRef<number | null>(null);
  useEffect(() => { setSent(false); answeredAt.current = null; }, [q.id, g.index]);
  useEffect(() => {
    if (!sent || g.iAnswered) return;
    const id = setTimeout(() => setSent(false), 3000); // réponse jamais confirmée : on rouvre la saisie
    return () => clearTimeout(id);
  }, [sent, g.iAnswered]);
  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const intro = g.phase === "intro", listen = g.phase === "listen";
  const afterQ = g.phase === "reveal" || g.phase === "summary" || g.phase === "done";
  const open = isPlayer && listen && !g.iAnswered && !sent;
  const plays = playsAudio(view);
  const counter = `${tb.track} ${g.index + 1}/${g.total}`;
  const pick = (i: number) => {
    if (!open) return;
    setSent(true); answeredAt.current = conn.serverNow(); buzz();
    conn.send({ t: "play.act", name: "answer", data: { choices: [i] } });
  };
  let body: React.ReactNode, announce: string;
  const card = (cls: string, icon: React.ReactNode) => <span aria-hidden className={`grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full [@media(max-height:560px)]:h-16 [@media(max-height:560px)]:w-16 ${cls}`}>{icon}</span>;
  const svg = (children: React.ReactNode, stroke: string, w = 58) => <svg viewBox="0 0 24 24" width={w} height={w} fill="none" stroke={stroke} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="[@media(max-height:560px)]:h-8 [@media(max-height:560px)]:w-8">{children}</svg>;

  if (!isPlayer) {
    announce = "Aucune action pour le moment.";
    body = <div className="flex flex-1 flex-col items-center justify-center gap-5 py-4 text-center"><h1 className="font-display text-[clamp(1.75rem,9vw,2.25rem)] font-extrabold leading-[1.1]">{intro ? tb.listen : counter}</h1><p className="text-lg text-soft">{plays ? tb.listenHere : tb.listenOnScreen}</p></div>;
  } else if (afterQ) {
    const ok = !!g.correct;
    const sp = g.speeds ?? [];
    const rank = sp.filter((x) => x.ms !== null).findIndex((x) => x.playerId === view.you.playerId);
    const mine = sp.find((x) => x.playerId === view.you.playerId);
    announce = `${ok ? tb.right : tb.wrong}${g.track ? ` ${g.track.title}, ${g.track.artist}` : ""}`;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-[18px] py-4 text-center">
        {card(ok ? "bg-lime" : "bg-pink", svg(ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6L6 18" />, "#0F0B24"))}
        <h1 className="font-display text-[clamp(2rem,11vw,2.75rem)] font-extrabold leading-[1.05]">{ok ? tb.right : tb.wrong}</h1>
        {ok && rank === 0 && <span className="inline-flex items-center gap-2 rounded-full bg-pink px-4 py-1.5 text-base font-extrabold text-ink"><svg viewBox="0 0 24 24" width="18" height="18" fill="#0F0B24" aria-hidden><path d="M13 2L5 13.5h6L10 22l9-12h-6z" /></svg>{tb.first}</span>}
        {mine && (mine.ms === null ? <p className="text-lg font-bold text-soft">{tb.noAnswer}</p> : (
          <p className="flex items-baseline justify-center gap-2">
            <span className="font-display text-[32px] font-extrabold leading-none text-lime">{fmtSec(mine.ms)}</span>
            {rank >= 0 && <span className="text-base font-bold text-soft">{rank === 0 ? "1er" : `${rank + 1}e`}</span>}
            <span className="text-base font-bold text-soft">+{g.gain ?? 0} {tb.points}</span>
          </p>))}
        {g.track && <p className="max-w-full break-words text-base"><b className="font-display text-lg">{g.track.title}</b><br /><span className="text-soft">{g.track.artist}</span></p>}
      </div>
    );
  } else if (g.iAnswered || sent) {
    const ms = answeredAt.current !== null ? Math.max(0, answeredAt.current - g.startedAt) : null;
    announce = tb.yourAnswer;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-[18px] py-4 text-center">
        {card("bg-card", svg(HOURGLASS, "#C6FF3D", 52))}
        <h1 className="font-display text-[clamp(2rem,11vw,2.75rem)] font-extrabold leading-[1.05]">{tb.yourAnswer}</h1>
        {ms !== null && <p className="font-display text-[44px] font-extrabold leading-none text-lime">{fmtSec(ms)}</p>}
        <p className="text-base text-soft">{tb.waitOthers} {g.answered}/{g.players}</p>
      </div>
    );
  } else if (intro) {
    announce = `${counter}. ${tb.listen}`;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="text-base font-bold text-soft">{counter}</p>
        <h1 className="font-display text-[clamp(2.2rem,12vw,3rem)] font-extrabold leading-[1.05]">{tb.listen}</h1>
        <p className="text-soft">{plays ? tb.listenHere : tb.listenOnScreen}</p>
        <Timer g={g} part="circle" />
        {plays && <SoundControls deck={deck} />}
      </div>
    );
  } else {
    announce = `${counter}. ${q.text}`;
    body = (
      <>
        <p className="text-base font-bold text-soft">{counter}</p>
        <h1 className="break-words font-display text-[clamp(1.25rem,3.6dvh,1.5rem)] font-extrabold leading-[1.15]">{q.text}</h1>
        <p className="text-sm text-soft">{plays ? tb.listenHere : tb.listenOnScreen}</p>
        {plays && <><div className="h-14 shrink-0" role="img" aria-label={tb.listening}><Equalizer active={deck.playing} bars={20} /></div><SoundControls deck={deck} /></>}
        <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-1 content-end gap-[clamp(.5rem,2.6dvh,1.375rem)] landscape:sm:grid-cols-2 [@media(max-height:700px)]:gap-2">
          {q.choices.map((c, i) => <ChoiceCard key={i} i={i} c={c} g={g} state="open" onClick={open ? () => pick(i) : undefined} />)}
        </div>
      </>
    );
  }
  const pill = isPlayer && listen ? <Timer g={g} part="circle" /> : null;
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3">
      {deck.element}
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {pill && (timerSlot ? createPortal(pill, timerSlot) : <div className="self-end">{pill}</div>)}
      {isPlayer && (intro || listen || g.phase === "summary") && <Timer g={g} part="slim" />}
      {body}
    </div>
  );
}

/** `big` = écran principal (TV, host, distanciel) ; sinon téléphone d'un joueur ou de l'hôte en salon. */
export function BlindTestView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  return big ? <BigBlind view={view} g={g} /> : <PhoneBlind view={view} g={g} timerSlot={timerSlot} />;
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

function Tile({ name, emoji, color, on, sub, onPick }: { name: string; emoji: string; color: string; on: boolean; sub?: string; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick}
      className={`relative flex h-[86px] w-[156px] shrink-0 flex-col justify-center overflow-hidden rounded-[18px] px-3.5 text-left ${on ? "text-ink ring-2 ring-[#F6F3FF]" : "text-[#F6F3FF]"}`}
      style={{ background: on ? "#C6FF3D" : `linear-gradient(135deg, ${color}66 0%, #271E5E 70%)` }}>
      <span aria-hidden className="absolute -bottom-3.5 -right-1.5 -rotate-12 text-[64px] leading-none opacity-95 drop-shadow-[0_4px_6px_rgba(0,0,0,.35)]">{emoji}</span>
      <span className="relative max-w-[70%] font-display text-[18px] font-extrabold leading-[1.1]">{name}</span>
      {sub && <span className="relative max-w-[70%] text-xs font-bold opacity-80">{sub}</span>}
      {on && <span aria-hidden className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-xs text-lime">✓</span>}
    </button>
  );
}

/** Sélecteur de thème du blind test (tuiles). `full` = plein écran téléphone. */
export function BlindSetup({ o, full }: { o: ReturnType<typeof useBlindOptions>; full?: boolean }) {
  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3 text-left" : "grid w-full max-w-3xl gap-3 text-left"}>
      <div role="radiogroup" aria-label={tb.theme} className={`flex flex-wrap content-start gap-3 overflow-y-auto overflow-x-hidden p-1 ${full ? "min-h-0 flex-1" : "max-h-[46vh]"}`}>
        {BLIND_THEMES.map((th) => <Tile key={th.id} name={th.name} emoji={th.emoji} color={hueColor(th.hue)} sub={tb.trackCount.replace("{n}", String(th.count))} on={o.themeId === th.id} onPick={() => o.setThemeId(th.id)} />)}
        <Tile name={tb.mix} emoji="🎲" color="#C6FF3D" on={o.themeId === ""} onPick={() => o.setThemeId("")} sub={tb.allThemes} />
        {BLIND_THEMES.length === 0 && <p role="status" className="text-soft">{tb.noTheme}</p>}
      </div>
      <p className="text-base text-soft">{tb.settingsNote}</p>
    </div>
  );
}

/** Boutons de l'hôte pendant le blind test (petits écrans) : passer, suivant, passer les résultats. */
export function BlindHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const ghost = wide ? "d-ghost" : "btn-ghost px-5 py-3 text-lg", lime = wide ? "d-lime" : "btn-lime px-5 py-3 text-lg";
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  if (g.phase === "summary") return <button type="button" onClick={cmd("skip")} className={ghost} style={order}>{tb.skipResults}</button>;
  if (g.phase === "intro") return <button type="button" onClick={cmd("skip")} className={lime} style={order}>{tb.skipIntro} ›</button>;
  if (g.phase === "listen") return <button type="button" onClick={cmd("skip")} className={ghost} style={order}>{tb.skipTimer}</button>;
  const last = g.index + 1 >= g.total;
  return (
    <>
      <button type="button" onClick={cmd("skip")} className={ghost} style={order}>{tb.skipResults}</button>
      <button type="button" onClick={cmd("next")} className={lime} style={order}>{last ? tb.seeResults : tb.next} ›</button>
    </>
  );
}
