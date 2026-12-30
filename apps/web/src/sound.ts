import { useEffect, useRef, useSyncExternalStore } from "react";
import type { RoomView } from "@canape/core";
import { conn, store } from "./net";

/**
 * Sons du quiz, 100 % synthétisés (Web Audio API) : aucun fichier, aucune licence.
 * Un seul AudioContext partagé, créé/repris sur un geste utilisateur (autoplay bloqué sinon) ;
 * sans geste préalable, aucun son n'est tenté.
 */
import { AMBIENCE, createMasterBus, PACKS, scheduleNotes, SOUNDS, suspenseLoop, WW_SOUNDS, type Note, type PackName, type SoundName, type WwSoundName } from "./soundSynth";
export type { SoundName };

// ---- État partagé (muet mémorisé, contexte audio débloqué ?) ------------------------------------------------------
const KEY = "soundMuted";
let ctx: AudioContext | null = null;
let bus: AudioNode | null = null;
let state = { muted: store.get(KEY) === "1", unlocked: false };
const subs = new Set<() => void>();
const setState = (p: Partial<typeof state>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

/** Crée/reprend le contexte audio. À n'appeler que depuis un geste utilisateur. */
export function unlockAudio(): void {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      bus = createMasterBus(ctx).input; // gain maître élevé → limiteur → sortie
    }
    if (ctx.state === "suspended") void ctx.resume().then(() => setState({ unlocked: ctx?.state === "running" })).catch(() => undefined);
    setState({ unlocked: ctx.state === "running" });
    Object.values(FILES).forEach((u) => void loadBuffer(u)); // décodés d'avance : pas de retard au premier son
  } catch { /* audio indisponible : silence */ }
}
let armed = false;
/** Débloque l'audio au premier geste de la page (une seule fois). */
export function armUnlock() {
  if (armed || typeof window === "undefined") return;
  armed = true;
  const evs = ["pointerdown", "keydown", "touchend"] as const;
  const h = () => { unlockAudio(); if (state.unlocked) evs.forEach((e) => window.removeEventListener(e, h)); };
  evs.forEach((e) => window.addEventListener(e, h, { passive: true }));
  // Retour au premier plan : iOS/Android suspendent le contexte en arrière-plan.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ctx && ctx.state !== "running") unlockAudio(); });
}
export function setMuted(muted: boolean) { store.set(KEY, muted ? "1" : "0"); setState({ muted }); }
export function useSoundState() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
}

// ---- Effets ponctuels : durée plafonnée et coupure à chaque changement d'état ---------------------------------------
const MAX_SFX_S = 3, FADE_S = 0.25;
interface Live { stop: () => void; gain: GainNode }
const live = new Set<Live>();
function track(s: AudioBufferSourceNode, gain: GainNode) {
  const l: Live = { stop: () => { try { s.stop(); } catch { /* déjà arrêté */ } }, gain };
  live.add(l);
  s.onended = () => { live.delete(l); gain.disconnect(); };
}
/** Coupe tout effet en cours ou programmé (fondu de 80 ms). À appeler quand la phase de jeu change, avant les nouveaux sons. L'ambiance de fond n'est pas touchée. */
export function stopAllSounds(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const l of live) {
    try { l.gain.gain.cancelScheduledValues(t); l.gain.gain.setTargetAtTime(0, t, 0.025); } catch { /* silence */ }
    setTimeout(() => { l.stop(); try { l.gain.disconnect(); } catch { /* silence */ } }, 120);
  }
  live.clear();
}

// ---- Fichiers audio (mp3/ogg/wav déposés dans src/sfx/ : `<son>.mp3`) : prioritaires sur la synthèse, partout -------------
const FILES = import.meta.glob("./sfx/*.{mp3,ogg,wav}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const sfxUrl = (name: string): string | null => {
  const hit = Object.keys(FILES).find((f) => f.replace(/^\.\/sfx\//, "").replace(/\.(mp3|ogg|wav)$/, "") === name);
  return hit ? FILES[hit]! : null;
};
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const loadBuffer = (url: string): Promise<AudioBuffer | null> => {
  if (!ctx) return Promise.resolve(null);
  let p = buffers.get(url);
  if (!p) { const c = ctx; p = fetch(url).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).catch(() => null); buffers.set(url, p); }
  return p;
};
/** Joue le fichier `name` s'il existe (renvoie true même si muet : la synthèse ne doit pas le doubler). */
function playFile(name: string, delay = 0, rate = 1, vol = 1): boolean {
  const url = sfxUrl(name);
  if (!url) return false;
  if (!ctx || !bus || ctx.state !== "running" || state.muted) return true;
  void loadBuffer(url).then((buf) => {
    if (!buf || !ctx || !bus) return;
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); g.connect(bus);
    const at = ctx.currentTime + delay + 0.02, len = Math.min(buf.duration / rate, MAX_SFX_S);
    // Jamais plus de MAX_SFX_S : fondu de sortie puis arrêt (les fichiers font parfois 5 à 70 s).
    g.gain.setValueAtTime(vol, at + Math.max(0, len - FADE_S)); g.gain.linearRampToValueAtTime(0, at + len);
    s.start(at); s.stop(at + len + 0.02);
    track(s, g);
  });
  return true;
}

// ---- Synthèse (voir soundSynth.ts : bus maître + limiteur) ---------------------------------------------------------
function play(notes: Note[], delay = 0, rate = 1, vol = 1) {
  if (!ctx || !bus || ctx.state !== "running" || state.muted) return;
  try {
    const g = ctx.createGain(), at = ctx.currentTime + delay + 0.02;
    g.connect(bus);
    scheduleNotes(ctx, g, notes, at, rate, vol);
    g.gain.setValueAtTime(1, at + MAX_SFX_S - FADE_S); g.gain.linearRampToValueAtTime(0, at + MAX_SFX_S);
    live.add({ stop: () => undefined, gain: g });
    setTimeout(() => { g.disconnect(); }, (delay + MAX_SFX_S + 0.5) * 1000);
  } catch { /* silence */ }
}
/** Page /dev/sons : joue un son d'un autre style, ou le fond sonore proposé (renvoie de quoi l'arrêter). */
export const previewSound = (pack: PackName, name: SoundName, delay = 0, rate = 1) => { if (pack === "plateau" && playFile(name, delay, rate)) return; play(PACKS[pack][name], delay, rate); };
export function previewLoop(seconds: number): () => void {
  if (!ctx || !bus || ctx.state !== "running" || state.muted) return () => {};
  const out = ctx.createGain();
  out.connect(bus);
  scheduleNotes(ctx, out, suspenseLoop(seconds), ctx.currentTime + 0.02);
  return () => out.disconnect();
}
// ---- Loup-Garou (télé) : effets ponctuels et ambiance de fond avec fondu enchaîné ---------------------------------------
export const playWwSound = (name: WwSoundName | "night", vol = 1) => { if (!playFile(name, 0, 1, vol) && name !== "night") play(WW_SOUNDS[name], 0, 1, vol); };
const AMB_VOL = 0.5, AMB_DUCKED = 0.15;
let amb: { kind: "night" | "day"; out: GainNode; timer: ReturnType<typeof setTimeout> | undefined; src?: AudioBufferSourceNode } | null = null;
/** Boucle d'ambiance (`null` = arrêt) ; changer de `kind` fait un fondu enchaîné ; `ducked` baisse le volume pendant la voix. */
export function setAmbience(kind: "night" | "day" | null, ducked = false): void {
  const c = ctx;
  const live = !!c && !!bus && c.state === "running" && !state.muted;
  const want = live ? kind : null;
  if (amb && amb.kind === want && c) { amb.out.gain.setTargetAtTime(ducked ? AMB_DUCKED : AMB_VOL, c.currentTime, 0.3); return; }
  if (amb && c) {
    const old = amb;
    amb = null;
    clearTimeout(old.timer);
    old.out.gain.setTargetAtTime(0, c.currentTime, 0.7);
    setTimeout(() => { try { old.src?.stop(); } catch { /* déjà arrêté */ } old.out.disconnect(); }, 4000);
  }
  if (!want || !c || !bus) return;
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(bus);
  out.gain.setTargetAtTime(ducked ? AMB_DUCKED : AMB_VOL, c.currentTime, 0.8);
  const { seconds, notes } = AMBIENCE[want];
  const cur: NonNullable<typeof amb> = { kind: want, out, timer: undefined };
  const file = sfxUrl(`ambience-${want}`);
  const loop = (at: number) => {
    try { scheduleNotes(c, out, notes as Note[], at); } catch { /* silence */ }
    cur.timer = setTimeout(() => loop(at + seconds), Math.max(100, (at + seconds - c.currentTime - 1) * 1000));
  };
  if (file) {
    void loadBuffer(file).then((buf) => {
      if (!buf || amb !== cur) return;
      const src = c.createBufferSource();
      src.buffer = buf; src.loop = true; src.connect(out); src.start();
      cur.src = src;
    });
  } else loop(c.currentTime + 0.05);
  amb = cur;
}
/** Deux instances du hook montées en même temps (écran principal + vue de jeu) ne doivent jamais doubler un son. */
const recent = new Map<string, number>();
export const playSound = (name: SoundName, delay = 0, rate = 1, vol = 1) => {
  const key = `${name}@${delay}`, now = Date.now();
  if (now - (recent.get(key) ?? 0) < 300) return;
  recent.set(key, now);
  if (!playFile(name, delay, rate, vol)) play(SOUNDS[name], delay, rate, vol);
};

// ---- Quels sons pour quel changement de vue (pure, testée) -----------------------------------------------------
export interface SoundSnap {
  quiz: boolean; kind?: "quiz" | "blind"; roomPhase: string; qkey: string; phase: string; endsAt: number; seconds: number;
  verdict: "right" | "wrong" | "neutral"; first: boolean;
}
export interface Cue { sound: SoundName; delay: number }

/** Jeux sans « question » : leurs phases sont ramenées à celles du quiz (saisie ou vote = question, résultat = reveal). */
function partySnap(view: RoomView): SoundSnap | null {
  const id = view.game?.id;
  if (id !== "uyw" && id !== "whoismost") return null;
  const g = view.game!.view as { phase: string; endsAt: number; gameIdx?: number; round?: number; index?: number } | undefined;
  if (!g) return null;
  const phase = g.phase === "action" || g.phase === "vote" ? "question" : g.phase === "results" ? "reveal" : g.phase;
  const qkey = id === "uyw" ? `g${g.gameIdx}.r${g.round}` : `q${g.index}`;
  return { quiz: true, roomPhase: view.phase, qkey, phase, endsAt: g.endsAt, seconds: 0, verdict: "neutral", first: false };
}

export function snapOf(view: RoomView): SoundSnap {
  const party = partySnap(view);
  if (party) return party;
  const kind = view.game?.id === "quiz" ? "quiz" : view.game?.id === "blindtest" ? "blind" : undefined;
  const g = kind ? (view.game!.view as {
    index: number; phase: string; endsAt: number; seconds: number; question: { id: string }; correct?: boolean; gain?: number;
    speeds?: { playerId: string; ms: number | null }[]; iAnswered?: boolean;
  } | undefined) : undefined;
  if (!g) return { quiz: false, roomPhase: view.phase, qkey: "", phase: "", endsAt: 0, seconds: 0, verdict: "neutral", first: false };
  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const phase = kind === "blind" && g.phase === "listen" ? "question" : g.phase; // blind « listen » ↔ quiz « question »
  const ok = !!g.correct || (g.gain ?? 0) > 0;
  const firstId = (g.speeds ?? []).find((s) => s.ms !== null)?.playerId;
  return {
    quiz: true, kind, roomPhase: view.phase, qkey: `${g.question.id}#${g.index}`, phase, endsAt: g.endsAt, seconds: g.seconds,
    verdict: !isPlayer ? "neutral" : ok ? "right" : "wrong", first: isPlayer && !!g.correct && firstId === view.you.playerId,
  };
}

export function soundsFor(prev: SoundSnap | null, next: SoundSnap): Cue[] {
  if (!prev) return []; // premier rendu / rechargement : silence
  if (prev.quiz && next.roomPhase === "results" && prev.roomPhase !== "results") return [{ sound: "fanfare", delay: 0 }];
  if (!next.quiz) return [];
  if (next.phase === "done" && prev.phase !== "done") return [{ sound: "fanfare", delay: 0 }];
  if (!prev.quiz) return next.phase === "intro" ? [{ sound: "intro", delay: 0 }] : []; // depuis le salon : intro du 1er morceau/question ; sinon pas de rattrapage
  if (next.qkey !== prev.qkey) return next.phase === "intro" ? [{ sound: "intro", delay: 0 }] : [];
  if (next.phase === prev.phase) return [];
  if (prev.phase === "intro" && next.phase === "question") return next.kind === "blind" ? [] : [{ sound: "go", delay: 0 }]; // blind : la musique démarre
  if (prev.phase === "question" && next.phase === "reveal") {
    const cues: Cue[] = [{ sound: "timeUp", delay: 0 }, { sound: next.verdict === "wrong" ? "wrong" : "right", delay: 0.95 }];
    if (next.first) cues.push({ sound: "first", delay: 1.7 });
    return cues;
  }
  if (prev.phase === "reveal" && next.phase === "summary") return [{ sound: "recap", delay: 0 }];
  return [];
}

/** Sons du quiz déclenchés par les changements de phase/question de la vue. `enabled` : cet appareil joue-t-il les sons ? */
export function useQuizSounds(view: RoomView, enabled: boolean): void {
  const snap = snapOf(view);
  const prev = useRef<SoundSnap | null>(null);
  const lastFanfare = useRef(0);
  const sig = `${snap.quiz}|${snap.roomPhase}|${snap.qkey}|${snap.phase}`;
  useEffect(() => { if (enabled) armUnlock(); }, [enabled]);
  useEffect(() => {
    const before = prev.current;
    prev.current = snap;
    if (!enabled || (typeof document !== "undefined" && document.hidden)) return;
    stopAllSounds(); // l'état a changé : les sons de l'état précédent s'arrêtent
    for (const c of soundsFor(before, snap)) {
      if (c.sound === "fanfare") { if (Date.now() - lastFanfare.current < 4000) continue; lastFanfare.current = Date.now(); }
      playSound(c.sound, c.delay);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, enabled]);
  // Décompte ludique sur les 5 dernières secondes (bulles de plus en plus aiguës, boing final).
  const running = enabled && snap.quiz && snap.phase === "question";
  const vol = snap.kind === "blind" ? 0.85 : 1; // blind test : un peu plus bas pour ne pas écraser la musique
  useEffect(() => {
    if (!running) return;
    let last = -1;
    const id = setInterval(() => {
      if (document.hidden) return;
      const sec = Math.ceil((snap.endsAt - conn.serverNow()) / 1000);
      if (sec !== last && sec >= 1 && sec <= 5) { playSound(sec === 1 ? "tickLast" : "tick", 0, 1 + (5 - sec) * 0.16, vol); }
      last = sec;
    }, 200);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, snap.endsAt]);
}

// ---- Vibration d'ouverture de la saisie (téléphone) ----------------------------------------------------------------
/** Préférence « vibrations » (défaut : activée). Désactivable via `store.set("vibrate", "0")` ; pas d'interface dédiée. */
export const vibrationEnabled = () => store.get("vibrate") !== "0";
/** Vrai au passage à la phase « question » (options cliquables pour ce joueur) ; jamais au rechargement en milieu de phase (prevPhase = null). */
export function shouldVibrateOnOpen(prevPhase: string | null, phase: string, open: boolean): boolean {
  return prevPhase !== null && prevPhase !== "question" && phase === "question" && open;
}
/** Un seul déclenchement par question (clé = id) ; silencieux si `navigator.vibrate` est absent (iPhone/Safari). */
export function useVibrateOnOpen(qid: string, phase: string, open: boolean): void {
  const prev = useRef<{ qid: string; phase: string } | null>(null);
  const done = useRef("");
  useEffect(() => {
    const before = prev.current && prev.current.qid === qid ? prev.current.phase : prev.current ? "intro" : null;
    prev.current = { qid, phase };
    if (!shouldVibrateOnOpen(before, phase, open) || done.current === qid || !vibrationEnabled()) return;
    done.current = qid;
    try { navigator.vibrate?.([60, 40, 60]); } catch { /* non supporté */ }
  }, [qid, phase, open]);
}
