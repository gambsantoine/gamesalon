import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { RoomView } from "@salon/core";
import { BLIND_THEMES } from "@salon/game-blindtest/meta";
import { conn } from "../net";
import { t, tb } from "../i18n";
import { hueColor } from "../avatar";
import { Timer } from "../Timer";
import { fmtSec, SoundToggle } from "./QuizView";
import { unlockAudio, useQuizSounds } from "../sound";
import { Button, Choices, ChoiceCard, PlayerList, Prompt, Screen, StatusBar, useAutoScroll, type ChoiceState } from "../ds";
import { Cover, Equalizer, ResultRow, Verdict, Vinyl } from "../ds/blind";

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

/** Bouton « Activer le son » + coupure du son + annonces d'état, pour les écrans qui jouent l'audio. */
function SoundControls({ deck }: { deck: ReturnType<typeof useAudioDeck> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (deck.blocked) ref.current?.querySelector("button")?.focus(); }, [deck.blocked]);
  return (
    <div ref={ref} className="bt-actions">
      {(!deck.unlocked || deck.blocked) && (
        <Button onClick={deck.unlock}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>
          {tb.enableSound}
        </Button>
      )}
      {deck.unlocked && !deck.blocked && <Button variant="ghost" aria-pressed={deck.muted} onClick={() => deck.setMuted(!deck.muted)}>{deck.muted ? tb.unmute : tb.mute}</Button>}
      <p role="status" aria-live="polite" className={deck.blocked || deck.failed ? "ds-t-body bt-warn" : "sr-only"}>
        {deck.failed ? tb.audioError : deck.blocked ? tb.soundBlocked : deck.playing ? tb.listening : ""}
      </p>
    </div>
  );
}

/** Récapitulatif de fin de morceau (3 s) : qui a répondu, à quelle vitesse ; le premier répondant porte un badge texte. */
function SpeedSummary({ view, g, scroll }: { view: RoomView; g: BlindViewData; scroll: boolean }) {
  const rows = g.speeds ?? [];
  const ref = useRef<HTMLOListElement>(null);
  useAutoScroll(ref, scroll, rows.length);
  return (
    <>
      <Prompt as="h2" text={tb.speedTitle} />
      <ol ref={ref} className="bt-rows">
        {rows.map((r, k) => {
          const p = view.players.find((x) => x.playerId === r.playerId);
          if (!p) return null;
          const none = r.ms === null;
          const first = k === 0 && !none && r.ok;
          return (
            <ResultRow key={r.playerId} rank={none ? "–" : k + 1} avatar={p.avatar} name={p.pseudo} first={first} off={none} me={r.playerId === view.you.playerId}
              meta={<>{first && <>⚡ {tb.firstShort} · </>}{none ? tb.noReply : fmtSec(r.ms!)}</>}
              pill={none ? undefined : <span aria-label={r.ok ? tb.right : tb.wrong}>{r.ok ? "✓" : "✗"}</span>} bad={!none && !r.ok} />
          );
        })}
      </ol>
    </>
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
 * Tous les écrans du blind test, pour tous les rôles. Le rôle décide quoi montrer (écoute, choix, révélation), la disposition comment :
 * grand écran = cadre `Screen` (code, chrono, titre) ; téléphone = le cadre de la salle fournit déjà le code, on ne répète pas.
 */
function BlindScreen({ view, g, big, timerSlot }: { view: RoomView; g: BlindViewData; big: boolean; timerSlot?: HTMLElement | null }) {
  const q = g.question;
  const deck = useAudioDeck(g, playsAudio(view));
  const plays = playsAudio(view);
  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const intro = g.phase === "intro", listen = g.phase === "listen", reveal = g.phase === "reveal", summary = g.phase === "summary";
  const afterQ = reveal || summary || g.phase === "done";
  const showAnswer = big || view.mode === "distance"; // un téléphone du salon ne voit jamais la bonne réponse : elle est sur l'écran principal
  const [sent, setSent] = useState<number | null>(null); // anti double-appui
  useEffect(() => setSent(null), [q.id, g.index]);
  useEffect(() => {
    if (sent === null || g.iAnswered) return;
    const id = setTimeout(() => setSent(null), 3000); // réponse jamais confirmée : on rouvre la saisie
    return () => clearTimeout(id);
  }, [sent, g.iAnswered]);
  const mine = g.myChoices?.[0] ?? sent;
  const open = isPlayer && listen && !g.iAnswered && sent === null;
  const headRef = useRef<HTMLDivElement>(null);
  // Focus sur le titre à chaque nouveau morceau : lecteurs d'écran et clavier suivent le déroulé.
  useEffect(() => { headRef.current?.focus({ preventScroll: true }); }, [g.index]);
  const secs = useSeconds(g.endsAt, intro);

  const total = intro ? g.introMs : summary ? (g.summaryMs ?? 3000) : reveal ? (g.revealMs ?? 5000) : g.seconds * 1000;
  const timing = !g.loading && (intro || listen || reveal || summary);
  const timerProps = { endsAt: g.endsAt, totalMs: total, active: true, tone: listen ? "active" : "passive" } as const;
  const theme = g.themeId ? (BLIND_THEMES.find((x) => x.id === g.themeId)?.name ?? tb.mix) : tb.mix;
  const counter = `${tb.track} ${g.index + 1}/${g.total}`;
  const finders = (g.speeds ?? []).filter((r) => r.ok && r.ms !== null);
  const gains = (g as BlindViewData & { gains?: Record<string, number> }).gains ?? {};
  const answeredPlayers = (g.answeredIds ?? []).map((id) => view.players.find((p) => p.playerId === id)).filter((p): p is NonNullable<typeof p> => !!p);
  const ok = !!g.correct;
  const me = (g.speeds ?? []).find((x) => x.playerId === view.you.playerId);
  const rank = (g.speeds ?? []).filter((x) => x.ms !== null).findIndex((x) => x.playerId === view.you.playerId);
  const hear = plays ? tb.listenHere : tb.listenOnScreen;

  const heading = intro ? (g.loading ? tb.loading : tb.listen) : q.text;
  const sub = intro ? (g.loading ? tb.loadingSub : `${tb.listenSub} ${secs} s`) : listen ? (!isPlayer ? (big ? PICK_PHONE : hear) : plays ? PICK_BELOW : tb.listenOnScreen) : "";
  const announce = intro ? `${counter}. ${tb.listen}` : listen ? `${q.text} ${isPlayer ? tb.pickOne : ""}` : reveal && g.track ? `${tb.correctAnswer} : ${g.track.title}, ${g.track.artist}` : "";

  const stateOf = (i: number): ChoiceState => afterQ ? (q.correct?.includes(i) ? "right" : mine === i ? "picked" : "wrong") : mine === i ? "picked" : "idle";
  const choices = (
    <Choices>
      {q.choices.map((c, i) => {
        const n = g.counts?.[i];
        const badge = afterQ && (n || mine === i) ? <span className="bt-pill">{mine === i ? "Toi" : ""}{mine === i && n ? " · " : ""}{n || ""}</span> : undefined;
        return <ChoiceCard key={i} text={c.text ?? ""} state={stateOf(i)} badge={badge}
          onClick={open ? () => { setSent(i); buzz(); conn.send({ t: "play.act", name: "answer", data: { choices: [i] } }); } : undefined} />;
      })}
    </Choices>
  );
  const verdict = isPlayer && afterQ && !summary && (
    <Verdict ok={ok}>
      <span>{ok ? tb.right : tb.wrong}</span>
      {ok && rank === 0 && <span>⚡ {tb.first}</span>}
      {me && (me.ms === null ? <span>{tb.noAnswer}</span> : <span>{fmtSec(me.ms)}</span>)}
      <span>+{g.gain ?? 0} {tb.points}</span>
    </Verdict>
  );

  let body: ReactNode;
  if (summary && showAnswer) {
    body = <SpeedSummary view={view} g={g} scroll={big} />;
  } else if (afterQ && g.track && (showAnswer || !isPlayer)) {
    const gt = g.track;
    body = (
      <>
        <div className="bt-stage">
          <Cover src={gt.cover} alt={`${tb.cover} : ${gt.title}`} noneLabel={tb.coverNone} />
          <div className="bt-text">
            <span className="bt-badge" data-ok={finders.length > 0 ? "true" : undefined}>{finders.length ? "Trouvé !" : "Personne n’a trouvé"}</span>
            <p className="ds-t-body bt-soft">C’était…</p>
            <div ref={headRef} tabIndex={-1} style={{ outline: "none" }}><Prompt as="h2" text={gt.title} /></div>
            <p className="ds-t-sub bt-pink ds-balance">{gt.artist}</p>
            {finders.length > 0 && (
              <ol aria-label="Ceux qui ont trouvé" className="bt-rows" style={{ overflow: "visible" }}>
                {finders.slice(0, 3).map((r) => {
                  const p = view.players.find((x) => x.playerId === r.playerId);
                  return p && <ResultRow key={r.playerId} avatar={p.avatar} name={p.pseudo} meta={`en ${fmtSec(r.ms!)}`} pill={`+${gains[r.playerId] ?? 0}`} />;
                })}
                {finders.length > 3 && <li className="ds-t-body bt-soft">+ {finders.length - 3} autre{finders.length - 3 > 1 ? "s" : ""}</li>}
              </ol>
            )}
          </div>
        </div>
        {verdict}
        {isPlayer && showAnswer && choices}
      </>
    );
  } else if (afterQ && isPlayer) {
    body = <>{verdict}<p className="ds-t-body bt-soft" style={{ margin: 0 }}>{reveal ? tb.answerOnScreen : tb.answerAtEnd}</p></>;
  } else {
    const art = big || plays; // le téléphone d'un joueur du salon n'entend rien : pas de vinyle
    body = (
      <>
        <div className="bt-stage">
          {art && <Vinyl spin={listen && (deck.playing || !plays)} />}
          <div className="bt-text">
            <div ref={headRef} tabIndex={-1} style={{ outline: "none" }}><Prompt as="h2" text={heading} /></div>
            {sub && <p className="ds-t-body bt-soft">{sub}</p>}
            {plays && <SoundControls deck={deck} />}
          </div>
        </div>
        {listen && isPlayer && choices}
        {listen && !isPlayer && big && (
          <div className="bt-answers">
            <Equalizer on={deck.playing || !plays} label={plays ? tb.listening : tb.listenOnScreen} />
            <p className="ds-t-body bt-soft" style={{ margin: 0 }}>{answeredPlayers.length === 0 ? "Personne n’a encore répondu" : `${g.answered}/${g.players} ${tb.answers}`}</p>
            <PlayerList players={answeredPlayers} autoScroll />
          </div>
        )}
        {listen && isPlayer && g.iAnswered && <StatusBar>✓ {tb.yourAnswer} · {tb.waitOthers}</StatusBar>}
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
  if (big) {
    return (
      <Screen code={view.code} roomLabel={t.roomLabel} title={`${theme} · ${counter}`}
        timer={timing ? <Timer {...timerProps} variant="ring" size="max(44px, calc(60 * var(--s)))" /> : undefined}
        tools={plays ? <SoundToggle /> : undefined}>
        {content}
      </Screen>
    );
  }
  const pill = timing ? <Timer {...timerProps} variant="pill" /> : null;
  return (
    <div className="ds-screen">
      <main className="ds-body">
        <div className="bt-meta"><span className="ds-t-small bt-soft">{counter}</span>{isPlayer && view.mode === "distance" && <SoundToggle />}{pill && (timerSlot ? createPortal(pill, timerSlot) : pill)}</div>
        {content}
      </main>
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
