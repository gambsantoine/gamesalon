/**
 * Synthèse des sons (sans dépendance, utilisable avec un AudioContext ou un OfflineAudioContext) :
 * bus maître (filtre passe-haut → gain maître → limiteur) et définition des notes.
 * Timbres doux façon marimba / clochette (sinus et triangle, extinction naturelle), entre 600 et 2600 Hz pour les petits haut-parleurs.
 */
export type SoundName = "intro" | "go" | "tick" | "tickLast" | "timeUp" | "right" | "wrong" | "recap" | "first" | "fanfare";

/** Réglages du bus maître (exportés pour les tests). */
export const BUS = {
  highpassHz: 300, // inutile et inaudible sur un téléphone, mais coûte de la marge de niveau
  ceiling: 0.89, // ≈ -1 dBFS
  masterGain: 0.8, // volume modéré : les sons accompagnent sans couvrir les voix ni la musique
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

/** f : fréquence (Hz) ; at/d : début/durée (s) ; to : fréquence finale (glissando) ; g : niveau ; bell : niveau de l'harmonique de clochette. */
export interface Note { f: number; at: number; d: number; type?: OscillatorType | "noise"; g?: number; to?: number; bell?: number; hold?: number }

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
/** Une seconde de bruit blanc (caisse claire, cymbale), générée une fois par contexte. */
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = b.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}

/** Programme les notes sur `dest` à partir de `t0`. Attaque franche, `hold` = durée tenue avant l'extinction ; « noise » = percussion filtrée autour de `f`. */
export function scheduleNotes(ctx: BaseAudioContext, dest: AudioNode, notes: Note[], t0: number, rate = 1, vol = 1): void {
  const envelope = (g: GainNode, s: number, e: number, peak: number, hold: number) => {
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(peak, s + 0.005);
    if (hold) g.gain.setValueAtTime(peak, s + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, e);
  };
  const voice = (n: Note, mult: number, type: OscillatorType, peak: number, d: number) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    const s = t0 + n.at, e = s + d;
    o.type = type;
    o.frequency.setValueAtTime(n.f * mult * rate, s);
    if (n.to) o.frequency.exponentialRampToValueAtTime(n.to * mult * rate, e);
    envelope(g, s, e, peak, Math.min(n.hold ?? 0, d * 0.8));
    o.connect(g); g.connect(dest); o.start(s); o.stop(e + 0.02);
  };
  const hit = (n: Note, peak: number) => {
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
    const s = t0 + n.at, e = s + n.d;
    src.buffer = noiseOf(ctx);
    band.type = "bandpass";
    band.frequency.value = n.f;
    band.Q.value = 0.8;
    envelope(g, s, e, peak, 0);
    src.connect(band); band.connect(g); g.connect(dest); src.start(s); src.stop(e + 0.02);
  };
  for (const n of notes) {
    const peak = (n.g ?? 0.35) * vol;
    if (n.type === "noise") { hit(n, peak); continue; }
    voice(n, 1, n.type ?? "sine", peak, n.d);
    // Harmonique brève à l'octave : le « tintement » de l'attaque.
    if (n.bell) voice(n, 2, "sine", peak * n.bell, n.d * 0.4);
  }
}

// Gamme de do majeur : les sons s'accordent entre eux.
const E5 = 659.3, G5 = 784, A5 = 880, C6 = 1046.5, D6 = 1174.7, E6 = 1318.5, G6 = 1568, C7 = 2093;
const DOUX: Record<SoundName, Note[]> = {
  intro: [{ f: G5, at: 0, d: 0.35, bell: 0.3 }, { f: C6, at: 0.1, d: 0.35, bell: 0.3 }, { f: E6, at: 0.2, d: 0.55, bell: 0.3 }],
  go: [{ f: C6, at: 0, d: 0.2, type: "triangle" }, { f: G6, at: 0.08, d: 0.45, bell: 0.3 }],
  // Décompte : petit « toc » de bois, qui monte à chaque seconde (voir `rate`) ; le dernier résonne plus longtemps.
  tick: [{ f: A5, at: 0, d: 0.12, type: "triangle", g: 0.3, bell: 0.25 }],
  tickLast: [{ f: A5, at: 0, d: 0.5, type: "triangle", g: 0.35, bell: 0.3 }, { f: E6, at: 0, d: 0.5, g: 0.2 }],
  // Fin du chrono : un gong léger (deux notes), terminé avant le verdict (à 0,95 s).
  timeUp: [{ f: D6, at: 0, d: 0.4, bell: 0.4 }, { f: A5, at: 0.18, d: 0.7, bell: 0.3 }],
  right: [C6, E6, G6, C7].map((f, i) => ({ f, at: i * 0.07, d: i === 3 ? 0.6 : 0.25, g: 0.3, bell: 0.25 })),
  // Mauvaise réponse : deux notes rondes qui descendent, sans buzzer agressif.
  wrong: [{ f: G5, at: 0, d: 0.25, type: "triangle", g: 0.4 }, { f: E5, at: 0.18, d: 0.5, type: "triangle", g: 0.4, to: 622.3 }],
  recap: [{ f: E6, at: 0, d: 0.18, bell: 0.3 }],
  first: [{ f: G6, at: 0, d: 0.15, g: 0.3, bell: 0.3 }, { f: C7, at: 0.09, d: 0.45, g: 0.3, bell: 0.2 }],
  fanfare: [
    { f: C6, at: 0, d: 0.2 }, { f: E6, at: 0.13, d: 0.2 }, { f: G6, at: 0.26, d: 0.2 }, { f: C7, at: 0.39, d: 0.45 },
    { f: G6, at: 0.75, d: 0.2 }, { f: C7, at: 0.9, d: 1.2 }, { f: E6, at: 0.9, d: 1.2, g: 0.2 }, { f: G5, at: 0.9, d: 1.2, g: 0.2 },
  ].map((n) => ({ g: 0.3, bell: 0.3, ...n })),
};

/** Accord plaqué (cuivres synthétiques) : dents de scie + carré à l'unisson. */
const stab = (fs: number[], at: number, d: number, g = 0.16): Note[] => fs.flatMap((f) => [
  { f, at, d, g, type: "sawtooth" as const, hold: d * 0.5 }, { f: f * 1.005, at, d, g: g * 0.6, type: "square" as const, hold: d * 0.5 },
]);
const snare = (at: number, g = 0.5, d = 0.12): Note => ({ f: 2200, at, d, g, type: "noise" });
const crash = (at: number, d = 0.6, g = 0.35): Note => ({ f: 6000, at, d, g, type: "noise" });
/** Bloc de bois sec : la hauteur chute très vite, c'est ce qui donne le « claquement ». */
const clack = (at: number, f = 1500, g = 0.45): Note => ({ f, at, d: 0.09, to: f * 0.6, g, type: "triangle" });

/** « Plateau » : style jeu télé, percussif et cuivré. C'est le jeu de sons utilisé en partie. */
const PLATEAU: Record<SoundName, Note[]> = {
  intro: [...stab([C6, E6], 0, 0.14), ...stab([D6, G5 * 2], 0.15, 0.14), ...stab([E6, G6, C7], 0.3, 0.55), snare(0), snare(0.15), crash(0.3)],
  go: [snare(0, 0.5), ...stab([G5, C6], 0, 0.1), ...stab([C6, E6, G6], 0.11, 0.35), crash(0.11, 0.35, 0.25)],
  tick: [clack(0), snare(0, 0.22, 0.05), { f: A5, at: 0, d: 0.16, g: 0.18, type: "square" }, clack(0.5, 1150, 0.25)],
  tickLast: [clack(0), clack(0.12), clack(0.24), ...[0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56].map((at, i) => snare(at, 0.18 + i * 0.05, 0.07)), { f: A5, at: 0, d: 0.65, to: A5 * 2, g: 0.2, type: "sawtooth", hold: 0.55 }],
  timeUp: [...stab([G5, D6, G6], 0, 0.13, 0.2), snare(0, 0.6), ...stab([G5, D6, G6], 0.16, 0.13, 0.2), snare(0.16, 0.6), ...stab([C6, E6, G6, C7], 0.34, 0.55, 0.17), snare(0.34, 0.7, 0.2), crash(0.34, 0.6, 0.45)],
  right: [...[C6, E6, G6, C7].map((f, i) => ({ f, at: i * 0.06, d: 0.14, g: 0.28, type: "square" as const })), ...stab([E6, G6, C7], 0.25, 0.45, 0.14), crash(0.25, 0.45, 0.25)],
  wrong: [...stab([E5 * 1.06, G5], 0, 0.18, 0.2), snare(0, 0.4), { f: G5, at: 0.2, d: 0.55, to: 600, g: 0.3, type: "sawtooth", hold: 0.3 }],
  recap: [clack(0, 1800), ...stab([E6, G6], 0.05, 0.2, 0.14)],
  first: [{ f: G6, at: 0, d: 0.09, g: 0.3, type: "square" }, { f: C7, at: 0.08, d: 0.09, g: 0.3, type: "square" }, { f: G6 * 2, at: 0.16, d: 0.4, g: 0.25, bell: 0.3 }, crash(0.16, 0.35, 0.2)],
  fanfare: [
    ...stab([C6, E6], 0, 0.14), snare(0), ...stab([C6, E6], 0.18, 0.14), snare(0.18), ...stab([C6, E6], 0.36, 0.14), snare(0.36),
    ...stab([E6, G6], 0.54, 0.4), crash(0.54), ...stab([D6, A5 * 2], 1.0, 0.18), ...stab([E6, G6, C7], 1.22, 1.1, 0.17), snare(1.22, 0.7, 0.2), crash(1.22, 1.0, 0.4),
  ],
};

/** « Arcade » : bips de console, très vifs. */
const chip = (fs: number[], step: number, last: number, g = 0.25): Note[] => fs.map((f, i) => ({ f, at: i * step, d: i === fs.length - 1 ? last : step * 1.2, g, type: "square" as const }));
const ARCADE: Record<SoundName, Note[]> = {
  intro: chip([C6, E6, G6, E6, G6, C7], 0.07, 0.35),
  go: chip([G5, C6, E6, G6], 0.05, 0.25),
  tick: chip([C7], 0.09, 0.09, 0.22),
  tickLast: chip([C6, E6, G6, C7, E6 * 2], 0.06, 0.35, 0.22),
  timeUp: [...chip([C7, G6, E6, C7, G6, E6], 0.07, 0.1, 0.28), { f: C7, at: 0.45, d: 0.4, g: 0.3, type: "square", to: C6 }, crash(0.45, 0.35, 0.3)],
  right: chip([E6, G6, C7, G6, C7, E6 * 2], 0.06, 0.3),
  wrong: chip([G6, E6, C6, G5, E5], 0.09, 0.35, 0.28),
  recap: chip([G6, C7], 0.06, 0.15),
  first: chip([C7, E6 * 2, G6 * 2], 0.07, 0.3, 0.22),
  fanfare: chip([C6, C6, C6, G6, E6, G6, C7, G6, C7, E6 * 2], 0.12, 0.7),
};

export const PACKS = { plateau: PLATEAU, arcade: ARCADE, doux: DOUX };
export type PackName = keyof typeof PACKS;
export const SOUNDS = PLATEAU;

/**
 * Proposition de fond sonore pendant la question (composition originale) : basse sautillante et charleston, qui s'accélère sur les 5 dernières secondes.
 * Pas encore joué en partie : écoutable sur /dev/sons.
 */
export function suspenseLoop(seconds: number): Note[] {
  const bass = [220, 220, 330, 220, 262, 262, 392, 330];
  const notes: Note[] = [];
  for (let at = 0, i = 0; at < seconds - 0.05; i++) {
    const step = seconds - at <= 5 ? 0.19 : 0.25;
    notes.push({ f: bass[i % bass.length]! * 2, at, d: step * 0.8, g: 0.13, type: "triangle" }, { f: 8000, at, d: 0.03, g: i % 2 ? 0.16 : 0.07, type: "noise" });
    if (i % 4 === 2) notes.push(snare(at, 0.14, 0.08));
    at += step;
  }
  return notes;
}

// ---- Loup-Garou : effets et boucles d'ambiance (télé) ---------------------------------------------------------------
export type WwSoundName = "howl" | "dawn" | "death" | "vote";
export const WW_SOUNDS: Record<WwSoundName, Note[]> = {
  howl: [{ f: 330, to: 740, at: 0, d: 0.9, g: 0.22, type: "triangle", hold: 0.3 }, { f: 740, to: 440, at: 0.9, d: 1.5, g: 0.2, type: "triangle", hold: 0.4 }, { f: 349, to: 784, at: 0.05, d: 0.9, g: 0.08 }],
  dawn: [C6, E6, G6, C7].map((f, i) => ({ f, at: i * 0.35, d: 1.4, g: 0.18, bell: 0.35 })),
  death: [{ f: 330, to: 196, at: 0, d: 1.4, g: 0.3, type: "triangle", hold: 0.3, bell: 0.3 }, { f: 247, to: 165, at: 0.25, d: 1.6, g: 0.2, type: "triangle" }],
  vote: [clack(0, 1300, 0.3)],
};

/** Boucle d'ambiance (durée en secondes, notes) : nuit = nappe grave en la mineur et clochettes éparses ; jour = accords clairs et arpège léger. Basses ≥ 200 Hz : le bus coupe en dessous de 300 Hz. */
export const AMBIENCE = {
  night: { seconds: 16, notes: [
    ...[[220, 0], [262, 4], [196, 8], [247, 12]].flatMap(([f, at]) => [{ f: f!, at: at!, d: 4.5, g: 0.07, type: "triangle" as const, hold: 2.5 }, { f: f! * 1.5, at: at!, d: 4.5, g: 0.04, hold: 2.5 }]),
    ...[[659.3, 1.5], [784, 6.2], [523.3, 10.4], [659.3, 13.8]].map(([f, at]) => ({ f: f!, at: at!, d: 2.2, g: 0.06, bell: 0.3 })),
  ] as Note[] },
  day: { seconds: 16, notes: [
    ...[[262, 0], [330, 4], [349, 8], [392, 12]].flatMap(([f, at]) => [{ f: f!, at: at!, d: 4, g: 0.07, type: "triangle" as const, hold: 2 }, { f: f! * 2, at: at!, d: 4, g: 0.04, hold: 2 }]),
    ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [[C6, 0], [E6, 0.5], [G6, 1]].map(([f, at]) => ({ f: f!, at: k * 2 + at!, d: 0.7, g: 0.035, bell: 0.3 }))),
  ] as Note[] },
} as const;
