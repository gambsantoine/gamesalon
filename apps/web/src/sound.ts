import { useEffect, useRef, useSyncExternalStore } from "react";
import type { RoomView } from "@salon/core";
import { conn, store } from "./net";

/**
 * Sons du quiz, 100 % synthétisés (Web Audio API) : aucun fichier, aucune licence.
 * Un seul AudioContext partagé, créé/repris sur un geste utilisateur (autoplay bloqué sinon) ;
 * sans geste préalable, aucun son n'est tenté.
 */
export type SoundName = "intro" | "go" | "tick" | "tickLast" | "timeUp" | "right" | "wrong" | "recap" | "first" | "fanfare";

// ---- État partagé (muet mémorisé, contexte audio débloqué ?) ------------------------------------------------------
const KEY = "soundMuted";
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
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
      master = ctx.createGain();
      master.gain.value = 0.7; // volume général
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume().then(() => setState({ unlocked: ctx?.state === "running" })).catch(() => undefined);
    setState({ unlocked: ctx.state === "running" });
  } catch { /* audio indisponible : silence */ }
}
let armed = false;
/** Débloque l'audio au premier geste de la page (une seule fois). */
function armUnlock() {
  if (armed || typeof window === "undefined") return;
  armed = true;
  const evs = ["pointerdown", "keydown", "touchend"] as const;
  const h = () => { unlockAudio(); if (state.unlocked) evs.forEach((e) => window.removeEventListener(e, h)); };
  evs.forEach((e) => window.addEventListener(e, h, { passive: true }));
}
export function setMuted(muted: boolean) { store.set(KEY, muted ? "1" : "0"); setState({ muted }); }
export function useSoundState() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
}

// ---- Synthèse ------------------------------------------------------------------------------------------------------
interface Note { f: number; at: number; d: number; type?: OscillatorType; g?: number; to?: number }
function play(notes: Note[], delay = 0, rate = 1, vol = 1) {
  if (!ctx || !master || ctx.state !== "running" || state.muted) return;
  try {
    const t0 = ctx.currentTime + delay + 0.02;
    for (const n of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const s = t0 + n.at, e = s + n.d, peak = (n.g ?? 0.25) * vol;
      o.type = n.type ?? "sine";
      o.frequency.setValueAtTime(n.f * rate, s);
      if (n.to) o.frequency.exponentialRampToValueAtTime(n.to * rate, e);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(peak, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, e);
      o.connect(g); g.connect(master); o.start(s); o.stop(e + 0.02);
    }
  } catch { /* silence */ }
}
const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5;
const SOUNDS: Record<SoundName, Note[]> = {
  intro: [{ f: C5, at: 0, d: 0.18 }, { f: G5, at: 0.14, d: 0.3, g: 0.2 }],
  go: [{ f: E5, at: 0, d: 0.12, type: "triangle" }, { f: A5, at: 0.09, d: 0.2, type: "triangle" }],
  // Décompte : « bloup » de bulle (le ton monte à chaque seconde, voir `rate`) puis « boing » de ressort sur la dernière seconde.
  tick: [{ f: 380, at: 0, d: 0.16, to: 760, g: 1 }, { f: 760, at: 0, d: 0.16, to: 1520, type: "triangle", g: 0.55 }, { f: 1500, at: 0.05, d: 0.08, type: "triangle", g: 0.25 }],
  tickLast: [{ f: 220, at: 0, d: 0.34, to: 660, g: 1 }, { f: 520, at: 0.04, d: 0.3, to: 1250, type: "triangle", g: 0.7 }, { f: 1040, at: 0.04, d: 0.3, to: 2500, type: "triangle", g: 0.35 }],
  // « Wah-wah-waaah » de trombone comique, court et doux.
  timeUp: [{ f: 392, at: 0, d: 0.15, to: 370, type: "triangle", g: 0.22 }, { f: 370, at: 0.17, d: 0.15, to: 349, type: "triangle", g: 0.22 }, { f: 349, at: 0.34, d: 0.36, to: 262, type: "triangle", g: 0.24 }],
  right: [C5, E5, G5, C6].map((f, i) => ({ f, at: i * 0.08, d: i === 3 ? 0.34 : 0.14, type: "triangle" as const, g: 0.22 })),
  wrong: [{ f: 392, at: 0, d: 0.5, to: 247, g: 0.2 }],
  recap: [{ f: 880, at: 0, d: 0.06, type: "triangle", g: 0.14 }],
  first: [{ f: C6, at: 0, d: 0.1, g: 0.14 }, { f: E6, at: 0.08, d: 0.18, g: 0.14 }],
  fanfare: [
    { f: C5, at: 0, d: 0.16 }, { f: C5, at: 0.18, d: 0.16 }, { f: C5, at: 0.36, d: 0.16 }, { f: G5, at: 0.54, d: 0.45 },
    { f: E5, at: 1.0, d: 0.14 }, { f: G5, at: 1.16, d: 0.14 }, { f: C6, at: 1.32, d: 0.65, g: 0.3 }, { f: E5, at: 1.32, d: 0.65, g: 0.15 }, { f: G5, at: 1.32, d: 0.65, g: 0.15 },
  ].map((n) => ({ type: "triangle" as const, ...n })),
};
/** Deux instances du hook montées en même temps (écran principal + vue de jeu) ne doivent jamais doubler un son. */
const recent = new Map<string, number>();
export const playSound = (name: SoundName, delay = 0, rate = 1, vol = 1) => {
  const key = `${name}@${delay}`, now = Date.now();
  if (now - (recent.get(key) ?? 0) < 300) return;
  recent.set(key, now);
  play(SOUNDS[name], delay, rate, vol);
};

// ---- Quels sons pour quel changement de vue (pure, testée) -----------------------------------------------------
export interface SoundSnap {
  quiz: boolean; kind?: "quiz" | "blind"; roomPhase: string; qkey: string; phase: string; endsAt: number; seconds: number;
  verdict: "right" | "wrong" | "neutral"; first: boolean;
}
export interface Cue { sound: SoundName; delay: number }

export function snapOf(view: RoomView): SoundSnap {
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
    const cues: Cue[] = [{ sound: "timeUp", delay: 0 }, { sound: next.verdict === "wrong" ? "wrong" : "right", delay: 0.8 }];
    if (next.first) cues.push({ sound: "first", delay: 1.5 });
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
    for (const c of soundsFor(before, snap)) {
      if (c.sound === "fanfare") { if (Date.now() - lastFanfare.current < 4000) continue; lastFanfare.current = Date.now(); }
      playSound(c.sound, c.delay);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, enabled]);
  // Décompte ludique sur les 5 dernières secondes (bulles de plus en plus aiguës, boing final).
  const running = enabled && snap.quiz && snap.phase === "question";
  const vol = snap.kind === "blind" ? 0.8 : 1; // blind test : un peu plus bas pour ne pas écraser la musique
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
