/**
 * Synthèse des sons (sans dépendance, utilisable avec un AudioContext ou un OfflineAudioContext) :
 * bus maître (filtre passe-haut → gain maître élevé → limiteur) et définition des notes.
 * Les petits haut-parleurs reproduisent mal les graves : les timbres sont riches en harmoniques, entre 800 et 3500 Hz.
 */
export type SoundName = "intro" | "go" | "tick" | "tickLast" | "timeUp" | "right" | "wrong" | "recap" | "first" | "fanfare";

/** Réglages du bus maître (exportés pour les tests). */
export const BUS = {
  highpassHz: 300, // inutile et inaudible sur un téléphone, mais coûte de la marge de niveau
  ceiling: 0.89, // ≈ -1 dBFS
  masterGain: 1.6, // gain maître élevé : le limiteur rattrape les crêtes
  limiter: { threshold: -4, knee: 0, ratio: 20, attack: 0.001, release: 0.12 },
} as const;

/** Construit le bus maître ; retourne le nœud d'entrée sur lequel brancher toutes les voix. */
export function createMasterBus(ctx: BaseAudioContext): { input: AudioNode; master: GainNode; limiter: DynamicsCompressorNode } {
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = BUS.highpassHz;
  const master = ctx.createGain();
  master.gain.value = BUS.masterGain;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = BUS.limiter.threshold;
  limiter.knee.value = BUS.limiter.knee;
  limiter.ratio.value = BUS.limiter.ratio;
  limiter.attack.value = BUS.limiter.attack;
  limiter.release.value = BUS.limiter.release;
  hp.connect(master);
  master.connect(limiter);
  const ceiling = ctx.createGain(); // marge de sécurité : le limiteur laisse passer de rares dépassements de quelques échantillons
  ceiling.gain.value = BUS.ceiling;
  limiter.connect(ceiling);
  ceiling.connect(ctx.destination);
  return { input: hp, master, limiter };
}

/** f : fréquence (Hz) ; at/d : début/durée (s) ; to : fréquence finale (glissando) ; g : niveau ; oct : ajoute le doublage à l'octave supérieure. */
export interface Note { f: number; at: number; d: number; type?: OscillatorType; g?: number; to?: number; oct?: number }

/** Programme les notes sur `dest` à partir de `t0`. Attaque rapide (4 ms) et extinction exponentielle : pas de clic. */
export function scheduleNotes(ctx: BaseAudioContext, dest: AudioNode, notes: Note[], t0: number, rate = 1, vol = 1): void {
  const voice = (n: Note, f: number, type: OscillatorType, peak: number) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    const s = t0 + n.at, e = s + n.d;
    o.type = type;
    o.frequency.setValueAtTime(f * rate, s);
    if (n.to) o.frequency.exponentialRampToValueAtTime(n.to * (f / n.f) * rate, e);
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(peak, s + 0.004);
    g.gain.setValueAtTime(peak, s + Math.min(n.d * 0.45, 0.25)); // palier : plus d'énergie (RMS) qu'une décroissance immédiate
    g.gain.exponentialRampToValueAtTime(0.0001, e);
    o.connect(g); g.connect(dest); o.start(s); o.stop(e + 0.02);
  };
  for (const n of notes) {
    const peak = (n.g ?? 0.4) * vol, type = n.type ?? "square";
    voice(n, n.f, type, peak);
    if (n.oct) voice(n, n.f * 2, "sawtooth", peak * n.oct);
  }
}

// Notes (Hz) : tout reste entre ~800 et 3500 Hz pour les petits haut-parleurs.
const C6 = 1046.5, D6 = 1174.7, E6 = 1318.5, G6 = 1568, A6 = 1760, C7 = 2093, E7 = 2637;
export const SOUNDS: Record<SoundName, Note[]> = {
  intro: [{ f: C6, at: 0, d: 0.2, oct: 0.4 }, { f: G6, at: 0.14, d: 0.4, oct: 0.4 }],
  go: [{ f: E6, at: 0, d: 0.14, type: "triangle", g: 0.6, oct: 0.5 }, { f: A6, at: 0.1, d: 0.26, type: "triangle", g: 0.6, oct: 0.5 }],
  // Décompte : bip net carré + octave, plus aigu à chaque seconde (voir `rate`) ; le dernier est plus long, plus aigu, avec glissando.
  tick: [{ f: 1000, at: 0, d: 0.17, g: 0.45, oct: 0.6 }, { f: 1500, at: 0, d: 0.17, type: "triangle", g: 0.3 }],
  tickLast: [{ f: 1100, at: 0, d: 0.55, to: 1700, g: 0.45, oct: 0.6 }, { f: 1650, at: 0, d: 0.55, to: 2550, type: "triangle", g: 0.35 }, { f: 825, at: 0, d: 0.55, to: 1275, type: "sawtooth", g: 0.2 }],
  // Alarme de fin de chrono : trois doubles bips (deux tons alternés) forts et nets, ~0,75 s, sans chevaucher le verdict (à 0,95 s).
  timeUp: [0, 0.25, 0.5].flatMap((at) => [
    { f: 2093, at, d: 0.11, g: 0.4, oct: 0.5 }, { f: 1568, at, d: 0.11, type: "sawtooth" as const, g: 0.22 },
    { f: 2637, at: at + 0.115, d: 0.11, g: 0.4, oct: 0.4 }, { f: 1976, at: at + 0.115, d: 0.11, type: "sawtooth" as const, g: 0.22 },
  ]),
  right: [C6, E6, G6, C7].map((f, i) => ({ f, at: i * 0.09, d: i === 3 ? 0.5 : 0.16, g: 0.4, oct: 0.5 })),
  // Mauvaise réponse : buzzer descendant, net et clairement différent (grave-médium, sawtooth + carré).
  wrong: [{ f: 880, at: 0, d: 0.28, to: 600, type: "sawtooth", g: 0.45 }, { f: 700, at: 0.3, d: 0.5, to: 380, type: "sawtooth", g: 0.45, oct: 0.5 }, { f: 1000, at: 0, d: 0.78, to: 560, g: 0.2 }],
  recap: [{ f: 1760, at: 0, d: 0.09, type: "triangle", g: 0.45, oct: 0.4 }],
  first: [{ f: C7, at: 0, d: 0.12, g: 0.4, oct: 0.4 }, { f: E7, at: 0.1, d: 0.3, g: 0.4, oct: 0.4 }],
  fanfare: [
    { f: C6, at: 0, d: 0.17 }, { f: C6, at: 0.2, d: 0.17 }, { f: C6, at: 0.4, d: 0.17 }, { f: G6, at: 0.6, d: 0.5 },
    { f: E6, at: 1.15, d: 0.16 }, { f: G6, at: 1.33, d: 0.16 }, { f: C7, at: 1.52, d: 0.9, g: 0.45 }, { f: E6, at: 1.52, d: 0.9, g: 0.25 }, { f: G6, at: 1.52, d: 0.9, g: 0.25 },
    { f: D6 * 2, at: 1.52, d: 0.9, g: 0.2 },
  ].map((n) => ({ g: 0.4, oct: 0.5, ...n })),
};
