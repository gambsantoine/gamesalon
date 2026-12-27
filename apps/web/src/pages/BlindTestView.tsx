import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RoomView } from "@salon/core";
import { BLIND_THEMES } from "@salon/game-blindtest/meta";
import { conn } from "../net";
import { t, tb } from "../i18n";
import { Avatar, hueColor } from "../avatar";
import { Timer } from "../Timer";
import { ChoiceCard, fmtSec, PhoneSpeeds, PhoneWait, SoundToggle, useCountdown } from "./QuizView";
import { unlockAudio, useQuizSounds } from "../sound";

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
  counts?: number[]; speeds?: { playerId: string; ms: number | null; ok: boolean }[]; answeredIds?: string[];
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
    const onErr = () => { if (live) { setFailed(true); setPlaying(false); } };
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
function BlindTimer({ g, big, part = "full" }: { g: BlindViewData; big?: boolean; part?: "full" | "circle" | "bar" | "slim" }) {
  const intro = g.phase === "intro", summary = g.phase === "summary", reveal = g.phase === "reveal";
  const running = intro || summary || reveal || g.phase === "listen";
  const total = intro ? g.introMs : summary ? (g.summaryMs ?? 3000) : reveal ? (g.revealMs ?? 5000) : g.seconds * 1000;
  const tp = { endsAt: g.endsAt, totalMs: total, active: running, tone: g.phase === "listen" ? "active" : "passive" } as const;
  if (part === "slim") return <div className="w-full" aria-hidden><Timer {...tp} variant="bar" className="!h-2" /></div>;
  if (part === "circle") return <Timer {...tp} variant={big ? "ring" : "pill"} />;
  return (
    <div className={`flex items-center gap-3 ${part === "bar" ? "justify-center" : ""}`}>
      <Timer {...tp} variant="bar" className={part === "bar" ? "max-w-[min(36rem,70vw)]" : "flex-1"} />
      {part !== "bar" && <Timer {...tp} variant={big ? "ring" : "pill"} />}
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
      <BlindTimer g={g} big part="bar" />
    </div>
  );
}

const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };

// ---- Écran principal (TV, Host, Distanciel) : maquettes TvBtEcoute / TvBtReveal -----------------------------------------------------------
const EQ_COLORS = ["#C6FF3D", "#FF5C9D", "#3DDCFF", "#FFB43D", "#5B3FD6"];
const bd: React.CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };

/** Vinyle de la maquette : disque, sillons, étiquette rose et arc de progression de l'écoute. */
function Vinyl({ size, frac }: { size: string; frac: number }) {
  const c = 2 * Math.PI * 148;
  return (
    <svg aria-hidden viewBox="0 0 320 320" style={{ width: size, height: size, flex: "none" }}>
      <circle cx="160" cy="160" r="157" fill="#0F0B24" stroke="#3A2F82" strokeWidth="6" />
      {[138, 124, 110, 96, 82].map((r) => <circle key={r} cx="160" cy="160" r={r} fill="none" stroke="#271E5E" strokeWidth="1.6" />)}
      <circle cx="160" cy="160" r="148" fill="none" stroke="#3A2F82" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${c * Math.max(0.02, frac) * 0.4} ${c}`} transform="rotate(-80 160 160)" />
      <circle cx="160" cy="160" r="54" fill="#FF5C9D" />
      <circle cx="160" cy="160" r="7" fill="#0F0B24" />
    </svg>
  );
}

function BigBlind({ view, g }: { view: RoomView; g: BlindViewData }) {
  const deck = useAudioDeck(g, playsAudio(view));
  const q = g.question;
  const tv = view.you.role === "display";
  const k = tv ? 1 : 1.125; // maquettes TV 1280×720, Host 1440×900
  const U = (n: number) => `calc(${n * k} * var(--u))`;
  const F = (n: number) => `max(${n * k <= 20 ? 12 : n * k <= 30 ? 15 : n * k <= 50 ? 20 : 26}px, ${U(n)})`;
  const intro = g.phase === "intro", listen = g.phase === "listen", summary = g.phase === "summary";
  const revealed = g.phase === "reveal" || summary || g.phase === "done";
  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const canAnswer = isPlayer && listen && !g.iAnswered;
  const gain = g.gain ?? 0;
  const plays = playsAudio(view);
  const headRef = useRef<HTMLHeadingElement>(null);
  // Focus sur le titre du morceau à chaque nouveau morceau : lecteurs d'écran et clavier suivent le déroulé.
  useEffect(() => { headRef.current?.focus({ preventScroll: true }); }, [g.index]);
  const reveal = g.phase === "reveal";
  const timing = intro || listen || summary || reveal;
  const left = useCountdown(g.endsAt, timing);
  const total = intro ? g.introMs : summary ? (g.summaryMs ?? 3000) : reveal ? (g.revealMs ?? 5000) : g.seconds * 1000;
  const frac = timing ? Math.min(1, left / total) : 0;
  const secs = timing ? Math.ceil(left / 1000) : 0;
  const theme = g.themeId ? (BLIND_THEMES.find((x) => x.id === g.themeId)?.name ?? tb.mix) : tb.mix;
  const chip: React.CSSProperties = { ...bd, background: "#C6FF3D", color: "#0F0B24", borderRadius: 999, padding: `${U(6)} ${U(16)}`, fontSize: F(22), fontWeight: 800, whiteSpace: "nowrap" };
  const finders = (g.speeds ?? []).filter((r) => r.ok && r.ms !== null);
  const gains = (g as BlindViewData & { gains?: Record<string, number> }).gains ?? {};
  const answeredPlayers = (g.answeredIds ?? []).map((id) => view.players.find((p) => p.playerId === id)).filter((p): p is NonNullable<typeof p> => !!p);
  const heading = intro ? (g.loading ? tb.loading : tb.listen) : `Trouve ${q.kind ?? (q.ask === "artist" ? "l’artiste" : "le titre")}`;
  const sub = intro ? (g.loading ? tb.loadingSub : `${tb.listenSub} ${Math.max(0, secs)} s`) : isPlayer ? "Choisis ci-dessous. Le plus rapide gagne le plus de points." : "Choisis sur ton téléphone. Le plus rapide gagne le plus de points.";
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, width: "100%", gap: U(12) }}>
      {deck.element}
      <p className="sr-only" role="status" aria-live="polite">
        {intro ? `${tb.track} ${g.index + 1}/${g.total}. ${tb.listen}` : listen ? `${q.text} ${isPlayer ? tb.pickOne : ""}` : g.phase === "reveal" && g.track ? `${tb.correctAnswer} : ${g.track.title}, ${g.track.artist}` : ""}
      </p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: U(12), flex: "none", position: "relative", minHeight: revealed ? U(48) : U(96) }}>
        <span style={{ display: "flex", alignItems: "center", gap: U(14) }}>
          <span style={chip}>{t.roomLabel} {view.code}</span>
          {(!revealed || reveal) && !g.loading && (
            <Timer endsAt={g.endsAt} totalMs={total} active={timing} tone={listen ? "active" : "passive"} variant="ring" size={`max(3rem, ${U(reveal ? 64 : 96)})`} />
          )}
          {plays && <SoundToggle />}
        </span>
        <span style={{ position: "absolute", left: "30%", right: "30%", top: 0, bottom: 0, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: F(26), fontWeight: 700, color: "#C4BCEE", pointerEvents: "none" }}>{revealed ? `Extrait ${g.index + 1}/${g.total}` : theme}</span>
      </div>
      {g.skipped > 0 && <span role="status" style={{ alignSelf: "center", borderRadius: 999, background: "#271E5E", color: "#FFB43D", padding: `${U(2)} ${U(12)}`, fontSize: F(16) }}>{tb.skippedNote.replace("{n}", String(g.skipped))}</span>}

      {summary ? <SpeedSummary view={view} g={g} /> : revealed && g.track ? (
        <div style={{ flex: 1, minHeight: 0, containerType: "size", display: "flex", alignItems: "center", justifyContent: "center", gap: U(48) }}>
          <BigCover track={g.track} size={`min(${U(isPlayer ? 220 : 300)}, 90cqh, 34cqw)`} radius={U(36)} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "1.2cqh", minWidth: 0, maxHeight: "100%", overflowY: "auto", width: `min(${U(620)}, 60cqw)` }}>
            <span style={{ ...bd, borderRadius: 999, padding: `${U(4)} ${U(18)}`, fontSize: `min(${F(20)}, 4.5cqh)`, fontWeight: 800, background: finders.length ? "#C6FF3D" : "#FF5C9D", color: "#0F0B24" }}>{finders.length ? "Trouvé !" : "Personne n’a trouvé"}</span>
            <p style={{ margin: 0, fontSize: `min(${F(26)}, 5cqh)`, fontWeight: 700, color: "#C4BCEE" }}>C’était…</p>
            <h2 ref={headRef} tabIndex={-1} style={{ ...bd, margin: 0, fontSize: `min(${F(isPlayer ? 52 : 72)}, ${g.track.title.length <= 16 ? 15 : g.track.title.length <= 34 ? 13 : 12}cqh)`, lineHeight: 1.05, fontWeight: 800, letterSpacing: "-.02em", outline: "none", overflowWrap: "anywhere" }}>{g.track.title}</h2>
            <p style={{ ...bd, margin: 0, fontSize: `min(${F(40)}, ${g.track.artist.length <= 24 ? 8.5 : 7.5}cqh)`, lineHeight: 1.15, fontWeight: 800, color: "#FF5C9D", overflowWrap: "anywhere" }}>{g.track.artist}</p>
            {finders.length > 0 && (
              <ol aria-label="Ceux qui ont trouvé" style={{ listStyle: "none", margin: `${U(8)} 0 0`, padding: 0, width: "100%", display: "grid", gap: U(8) }}>
                {finders.slice(0, 3).map((r) => {
                  const p = view.players.find((x) => x.playerId === r.playerId);
                  if (!p) return null;
                  return (
                    <li key={r.playerId} style={{ display: "flex", alignItems: "center", gap: U(12), background: "#1B1540", borderRadius: 999, padding: `${U(8)} ${U(12)} ${U(8)} ${U(10)}`, minWidth: 0 }}>
                      <Avatar seed={p.avatar} size={Math.round(40 * k * Math.max(0.5, Math.min(innerWidth / (tv ? 1280 : 1440), innerHeight / (tv ? 720 : 900))))} />
                      <span style={{ ...bd, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: `min(${F(28)}, 5.5cqh)`, fontWeight: 800 }}>{p.pseudo}</span>
                      <span style={{ fontSize: F(20), fontWeight: 700, color: "#C4BCEE", whiteSpace: "nowrap" }}>en {fmtSec(r.ms!)}</span>
                      <span style={{ ...bd, background: "#C6FF3D", color: "#0F0B24", borderRadius: 999, padding: `${U(4)} ${U(14)}`, fontSize: F(22), fontWeight: 800 }}>+{gains[r.playerId] ?? 0}</span>
                    </li>
                  );
                })}
                {finders.length > 3 && <li style={{ fontSize: F(20), fontWeight: 700, color: "#C4BCEE", paddingLeft: U(12) }}>+ {finders.length - 3} autre{finders.length - 3 > 1 ? "s" : ""}</li>}
              </ol>
            )}
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, containerType: "size", display: "flex", alignItems: "center", justifyContent: "center", gap: U(48) }}>
          <Vinyl size={`min(${U(isPlayer ? 220 : 316)}, 92cqh, 36cqw)`} frac={frac} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2cqh", minWidth: 0, maxHeight: "100%", overflowY: "auto", width: `min(${U(600)}, 58cqw)` }}>
            <span style={{ ...bd, borderRadius: 999, padding: `${U(4)} ${U(18)}`, fontSize: F(20), fontWeight: 800, background: "#FF5C9D", color: "#0F0B24" }}>Extrait {g.index + 1}/{g.total}</span>
            <h2 ref={headRef} tabIndex={-1} style={{ ...bd, margin: 0, fontSize: `min(${F(isPlayer ? 52 : 72)}, ${heading.length <= 18 ? 17 : 12}cqh)`, lineHeight: 1.05, fontWeight: 800, letterSpacing: "-.02em", outline: "none" }}>{heading}</h2>
            <p style={{ margin: 0, fontSize: `min(${F(28)}, 5.5cqh)`, lineHeight: 1.3, color: "#C4BCEE" }}>{sub}</p>
            {plays && <SoundControls deck={deck} big />}
          </div>
        </div>
      )}

      {isPlayer && (listen || (revealed && !summary)) && (
        <>
          {revealed && <p role="status" style={{ ...bd, margin: 0, borderRadius: 24, padding: U(8), textAlign: "center", fontSize: F(22), fontWeight: 800, background: g.correct ? "#C6FF3D" : "#FF5C9D", color: "#0F0B24", flex: "none" }}>{g.correct ? tb.right : tb.wrong} · +{gain} {tb.points}</p>}
          <div style={{ flex: "none", height: "32%", display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gridAutoRows: "minmax(0,1fr)", gap: U(16) }}>
            {q.choices.map((c, i) => (
              <ChoiceCard key={i} i={i} c={c} g={g} big state={revealed ? "reveal" : g.iAnswered ? "locked" : "open"}
                onClick={canAnswer ? () => { buzz(); conn.send({ t: "play.act", name: "answer", data: { choices: [i] } }); } : undefined} />
            ))}
          </div>
        </>
      )}
      {!isPlayer && listen && (
        <div style={{ flex: "none", display: "flex", flexDirection: "column", alignItems: "center", gap: U(8) }}>
          <div role="img" aria-label={plays ? tb.listening : tb.listenOnScreen} style={{ width: `min(${U(940)}, 100%)`, height: U(110) }}>
            <div aria-hidden className={`eq ${deck.playing || !plays ? "eq-on" : ""}`} style={{ gap: U(8) }}>
              {Array.from({ length: 28 }, (_, i) => <span key={i} className="eq-bar" style={{ background: EQ_COLORS[i % EQ_COLORS.length], flex: "1 1 0", maxWidth: U(26), animationDelay: `${(i * 97) % 700}ms`, animationDuration: `${520 + ((i * 53) % 480)}ms` }} />)}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: U(14), fontSize: F(22), fontWeight: 700, color: "#C4BCEE", minHeight: U(44) }}>
            <span>{answeredPlayers.length === 0 ? "Personne n’a encore répondu" : `${g.answered}/${g.players} ${tb.answers}`}</span>
            <span aria-hidden style={{ display: "flex", gap: U(6) }}>{answeredPlayers.slice(0, 8).map((p) => <Avatar key={p.playerId} seed={p.avatar} size={Math.max(24, Math.round(44 * k * Math.max(0.5, Math.min(innerWidth / (tv ? 1280 : 1440), innerHeight / (tv ? 720 : 900)))))} />)}</span>
          </div>
        </div>
      )}
      {reveal && <div aria-hidden style={{ flex: "none", display: "flex", justifyContent: "center" }}><div style={{ width: `min(${U(560)}, 100%)` }}><Timer endsAt={g.endsAt} totalMs={g.revealMs ?? 5000} active tone="passive" variant="bar" /></div></div>}
      {isPlayer && g.iAnswered && listen && <p style={{ margin: 0, textAlign: "center", color: "#C4BCEE" }}>✓ {tb.yourAnswer} · {tb.waitOthers}</p>}
    </div>
  );
}

/** Pochette (via le relais du serveur) ou carré neutre, aux dimensions de la maquette. */
function BigCover({ track, size, radius }: { track: NonNullable<BlindViewData["track"]>; size: string; radius: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [track.cover]);
  return track.cover && !bad
    ? <img src={track.cover} alt={`${tb.cover} : ${track.title}`} draggable={false} onError={() => setBad(true)} style={{ width: size, height: size, borderRadius: radius, objectFit: "cover", flex: "none", boxShadow: "0 0 0 3px #3A2F82" }} />
    : <span role="img" aria-label={tb.coverNone} style={{ width: size, height: size, borderRadius: radius, background: "#271E5E", boxShadow: "0 0 0 3px #3A2F82", display: "grid", placeItems: "center", fontSize: 48, color: "#C4BCEE", flex: "none" }}>♪</span>;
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
  const mainScreen = view.mode !== "distance"; // en distanciel, ce téléphone est aussi l'écran principal : titre, artiste et votes après le chrono
  const counter = `${tb.track} ${g.index + 1}/${g.total}`;
  const soundBtn = !mainScreen && isPlayer ? <SoundToggle /> : null; // distanciel : sur la ligne du compteur quand elle existe
  const pick = (i: number) => {
    if (!open) return;
    setSent(true); answeredAt.current = conn.serverNow(); buzz();
    conn.send({ t: "play.act", name: "answer", data: { choices: [i] } });
  };
  let body: React.ReactNode, announce: string;
  const card = (cls: string, icon: React.ReactNode) => <span aria-hidden className={`grid h-[min(6.5rem,16dvh)] w-[min(6.5rem,16dvh)] shrink-0 place-items-center rounded-full ${cls}`}>{icon}</span>;
  const svg = (children: React.ReactNode, stroke: string, w = 58) => <svg viewBox="0 0 24 24" width={w} height={w} fill="none" stroke={stroke} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-[56%] w-[56%]">{children}</svg>;

  if (!isPlayer) {
    // Animateur (mode Host) : c'est lui qui joue l'extrait ; après l'écoute il voit le morceau et les votes.
    announce = "Aucune action pour le moment.";
    body = (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 py-2 text-center">
        <h1 className="font-display text-[clamp(1.75rem,9vw,2.25rem)] font-extrabold leading-[1.1]">{intro ? tb.listen : counter}</h1>
        {g.track && afterQ && g.phase !== "summary" && <><Cover track={g.track} size="clamp(5rem,16dvh,9rem)" /><p className="break-words font-display text-xl font-extrabold">{g.track.title}</p><p className="font-bold text-pink">{g.track.artist}</p></>}
        {!afterQ && <p className="text-lg text-soft">{plays ? tb.listenHere : tb.listenOnScreen}</p>}
        {plays && <SoundControls deck={deck} />}
      </div>
    );
  } else if (afterQ && !mainScreen && g.phase === "summary") {
    announce = tb.speedTitle;
    body = <PhoneSpeeds view={view} rows={g.speeds ?? []} title={tb.speedTitle} />;
  } else if (afterQ && !mainScreen) {
    const ok = !!g.correct;
    const mine = (g.speeds ?? []).find((x) => x.playerId === view.you.playerId);
    announce = `${ok ? tb.right : tb.wrong}${g.track ? ` ${g.track.title}, ${g.track.artist}` : ""}`;
    body = (
      <>
        <div className="flex shrink-0 items-center gap-3.5">
          {card(`${ok ? "bg-lime" : "bg-pink"} !h-14 !w-14`, svg(ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6L6 18" />, "#0F0B24", 30))}
          <div className="grid min-w-0">
            <h1 className="font-display text-[1.75rem] font-extrabold leading-[1.05]">{ok ? tb.right : tb.wrong}</h1>
            <p className="flex flex-wrap items-baseline gap-x-2 text-base font-bold text-soft">
              {mine && mine.ms !== null && <span className="font-display text-xl font-extrabold text-lime">{fmtSec(mine.ms)}</span>}
              {mine && mine.ms === null && <span>{tb.noAnswer}</span>}
              <span>+{g.gain ?? 0} {tb.points}</span>
            </p>
          </div>
        </div>
        {g.track && (
          <div className="flex shrink-0 items-center gap-3.5">
            <Cover track={g.track} size="clamp(4.5rem,13dvh,7rem)" />
            <div className="grid min-w-0 gap-0.5">
              <span className="text-sm font-bold text-soft">C’était…</span>
              <p className="break-words font-display text-xl font-extrabold leading-[1.1]">{g.track.title}</p>
              <p className="break-words text-base font-bold text-pink">{g.track.artist}</p>
            </div>
          </div>
        )}
        <div className={`grid min-h-0 flex-1 ${q.choices.length > 4 ? "grid-cols-2" : "grid-cols-1"} content-start gap-2 overflow-y-auto landscape:sm:grid-cols-2`}>
          {q.choices.map((c, i) => <ChoiceCard key={i} i={i} c={c} g={g} state="reveal" dense />)}
        </div>
      </>
    );
  } else if (afterQ) {
    const ok = !!g.correct;
    const sp = g.speeds ?? [];
    const rank = sp.filter((x) => x.ms !== null).findIndex((x) => x.playerId === view.you.playerId);
    const mine = sp.find((x) => x.playerId === view.you.playerId);
    announce = `${ok ? tb.right : tb.wrong}${g.track ? ` ${g.track.title}, ${g.track.artist}` : ""}`;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-[min(1.125rem,2.5dvh)] py-4 text-center">
        {card(ok ? "bg-lime" : "bg-pink", svg(ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6L6 18" />, "#0F0B24"))}
        <h1 className="font-display text-[clamp(2rem,11vw,2.75rem)] font-extrabold leading-[1.05]">{ok ? tb.right : tb.wrong}</h1>
        {ok && rank === 0 && <span className="inline-flex items-center gap-2 rounded-full bg-lime px-4 py-1.5 text-base font-extrabold text-ink"><svg viewBox="0 0 24 24" width="18" height="18" fill="#0F0B24" aria-hidden><path d="M13 2L5 13.5h6L10 22l9-12h-6z" /></svg>{tb.first}</span>}
        {mine && (mine.ms === null ? <p className="text-lg font-bold text-soft">{tb.noAnswer}</p> : (
          <p className="flex items-baseline justify-center gap-2 leading-none">
            <span className="font-display text-[2rem] font-extrabold leading-none text-lime">{fmtSec(mine.ms)}</span>
            {rank >= 0 && <span className="text-base font-bold text-soft">{rank === 0 ? "1er" : `${rank + 1}e`}</span>}
            <span className="text-base font-bold text-soft">+{g.gain ?? 0} {tb.points}</span>
          </p>))}
        <p className="text-base text-soft">{g.phase === "reveal" ? tb.answerOnScreen : tb.answerAtEnd}</p>
      </div>
    );
  } else if (g.iAnswered || sent) {
    announce = `${tb.yourAnswer}. ${tb.waitOthers} ${g.answered}/${g.players}`;
    body = <PhoneWait />;
  } else if (intro) {
    announce = `${counter}. ${tb.listen}`;
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="text-base font-bold text-soft">{counter}</p>
        <h1 className="font-display text-[clamp(2.2rem,12vw,3rem)] font-extrabold leading-[1.05]">{tb.listen}</h1>
        <p className="text-soft">{plays ? tb.listenHere : tb.listenOnScreen}</p>
        <BlindTimer g={g} part="circle" />
        {plays && <SoundControls deck={deck} />}
      </div>
    );
  } else {
    announce = `${counter}. ${q.text}`;
    body = (
      <>
        <div className="flex items-center justify-between gap-3"><p className="text-base font-bold text-soft">{counter}</p>{soundBtn}</div>
        <h1 className={`text-balance break-words font-display ${q.text.length > 80 ? "text-[clamp(1rem,2.7dvh,1.2rem)]" : "text-[clamp(1.25rem,3.6dvh,1.5rem)]"} font-extrabold leading-[1.15]`}>{q.text}</h1>
        <p className="text-sm text-soft">{plays ? tb.listenHere : tb.listenOnScreen}</p>
        {plays && <><div className="h-[min(3.5rem,6dvh)] shrink-0" role="img" aria-label={tb.listening}><Equalizer active={deck.playing} bars={20} /></div><SoundControls deck={deck} /></>}
        <div className={`grid min-h-0 flex-1 auto-rows-fr ${q.choices.length > 4 ? "grid-cols-2" : "grid-cols-1"} content-end gap-[clamp(.4rem,2dvh,1.375rem)] landscape:sm:grid-cols-2`}>
          {q.choices.map((c, i) => <ChoiceCard key={i} i={i} c={c} g={g} state="open" onClick={open ? () => pick(i) : undefined} />)}
        </div>
      </>
    );
  }
  const waiting = isPlayer && listen && (g.iAnswered || sent); // maquette TelAttente : ni chrono ni barre
  const reveal = g.phase === "reveal";
  const pill = isPlayer && !waiting && (listen || (reveal && !mainScreen)) ? <BlindTimer g={g} part="circle" /> : null;
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3">
      {deck.element}
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {!(listen && isPlayer && !waiting) && soundBtn && <div className="self-end">{soundBtn}</div>}
      {pill && (timerSlot ? createPortal(pill, timerSlot) : <div className="self-end">{pill}</div>)}
      {isPlayer && !waiting && (intro || listen || reveal || (g.phase === "summary" && !mainScreen)) && <BlindTimer g={g} part="slim" />}
      {body}
    </div>
  );
}

/** `big` = écran principal (TV, host, distanciel) ; sinon téléphone d'un joueur ou de l'hôte en salon. */
export function BlindTestView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  // Effets sonores : écran principal, et téléphone en distanciel ; jamais sur le téléphone d'un joueur en salon.
  useQuizSounds(view, !!big || (view.mode === "distance" && view.you.role !== "display"));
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
  // Saut automatique dès que le morceau est trouvé, ou saut à la main : réglage de l'hôte, valable pour toute la partie.
  const toggle = (
    <button key="auto" type="button" role="switch" aria-checked={!!g.autoSkip} onClick={() => conn.send({ t: "host.cmd", name: "autoskip", data: { on: !g.autoSkip } })} className={ghost} style={order}>
      {g.autoSkip ? tb.autoSkipOn : tb.autoSkipOff}
    </button>
  );
  const chorus = g.phase === "listen" && g.hasChorus
    ? <button key="chorus" type="button" onClick={cmd("chorus")} className={lime} style={order}>{tb.chorus}</button> : null;
  if (g.phase === "summary") return <button type="button" onClick={cmd("skip")} className={ghost} style={order}>{tb.skipResults}</button>;
  if (g.phase === "intro") return <><button type="button" onClick={cmd("skip")} className={lime} style={order}>{tb.skipIntro} ›</button>{toggle}</>;
  if (g.phase === "listen") return <>{chorus}<button type="button" onClick={cmd("skip")} className={ghost} style={order}>{tb.skipTimer}</button>{toggle}</>;
  const last = g.index + 1 >= g.total;
  return (
    <>
      {toggle}
      <button type="button" onClick={cmd("skip")} className={ghost} style={order}>{tb.skipResults}</button>
      <button type="button" onClick={cmd("next")} className={lime} style={order}>{last ? tb.seeResults : tb.next} ›</button>
    </>
  );
}
