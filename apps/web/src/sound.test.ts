import { describe, expect, it, vi } from "vitest";
import { shouldVibrateOnOpen, soundsFor, type SoundSnap } from "./sound";

const s = (o: Partial<SoundSnap> = {}): SoundSnap => ({ quiz: true, roomPhase: "playing", qkey: "q1#0", phase: "intro", endsAt: 0, seconds: 20, verdict: "neutral", first: false, ...o });
const names = (a: SoundSnap | null, b: SoundSnap) => soundsFor(a, b).map((c) => c.sound);

describe("sons du quiz", () => {
  it("rien au premier rendu ni sans changement", () => {
    expect(names(null, s())).toEqual([]);
    expect(names(s(), s())).toEqual([]);
  });
  it("intro, go, résultat, récap", () => {
    expect(names(s({ qkey: "q0#0", phase: "summary" }), s())).toEqual(["intro"]);
    expect(names(s(), s({ phase: "question" }))).toEqual(["go"]);
    expect(names(s({ phase: "question" }), s({ phase: "reveal", verdict: "right" }))).toEqual(["timeUp", "right"]);
    expect(names(s({ phase: "question" }), s({ phase: "reveal", verdict: "wrong" }))).toEqual(["timeUp", "wrong"]);
    expect(names(s({ phase: "question" }), s({ phase: "reveal", verdict: "right", first: true }))).toEqual(["timeUp", "right", "first"]);
    expect(names(s({ phase: "reveal" }), s({ phase: "summary" }))).toEqual(["recap"]);
  });
  it("pas de rattrapage en arrivant en cours de partie", () => {
    expect(names(s({ quiz: false, phase: "" }), s({ phase: "question" }))).toEqual([]);
  });
  it("fanfare à la fin (phase done ou salle en résultats)", () => {
    expect(names(s({ phase: "summary" }), s({ phase: "done" }))).toEqual(["fanfare"]);
    expect(names(s(), s({ quiz: false, roomPhase: "results" }))).toEqual(["fanfare"]);
  });
});

describe("sons du blind test", () => {
  const b = (o: Partial<SoundSnap> = {}) => s({ kind: "blind", ...o });
  it("pas de « go » : la musique démarre ; intro seulement au 1er morceau (depuis le salon)", () => {
    expect(names(b(), b({ phase: "question" }))).toEqual([]);
    expect(names(s({ quiz: false, phase: "", qkey: "" }), b())).toEqual(["intro"]);
  });
  it("reveal → morceau suivant directement en écoute : aucun son d'intro", () => {
    expect(names(b({ phase: "reveal" }), b({ qkey: "q2#1", phase: "question" }))).toEqual([]);
  });
  it("fin de chrono, verdict, fanfare comme le quiz", () => {
    expect(names(b({ phase: "question" }), b({ phase: "reveal", verdict: "wrong" }))).toEqual(["timeUp", "wrong"]);
    expect(names(b({ phase: "reveal" }), b({ phase: "done" }))).toEqual(["fanfare"]);
  });
});

describe("vibration d'ouverture", () => {
  it("seulement au passage à question, joueur pouvant répondre, jamais au rechargement", () => {
    expect(shouldVibrateOnOpen("intro", "question", true)).toBe(true);
    expect(shouldVibrateOnOpen("intro", "question", false)).toBe(false);
    expect(shouldVibrateOnOpen(null, "question", true)).toBe(false);
    expect(shouldVibrateOnOpen("question", "question", true)).toBe(false);
    expect(shouldVibrateOnOpen("question", "reveal", true)).toBe(false);
  });
});

describe("bus audio maître", () => {
  it("gain maître élevé + limiteur réglé, relié à la sortie", async () => {
    const { createMasterBus, BUS, SOUNDS } = await import("./soundSynth");
    const param = () => ({ value: 0 });
    const node = () => ({ connect: vi.fn() });
    const ctx = {
      destination: {},
      createBiquadFilter: () => ({ ...node(), type: "", frequency: param() }),
      createGain: () => ({ ...node(), gain: param() }),
      createDynamicsCompressor: () => ({ ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    } as unknown as BaseAudioContext;
    const bus = createMasterBus(ctx);
    expect(bus.master.gain.value).toBe(BUS.masterGain);
    expect(BUS.masterGain).toBeGreaterThan(1);
    expect(bus.limiter.threshold.value).toBeLessThanOrEqual(-3);
    expect(bus.limiter.ratio.value).toBeGreaterThanOrEqual(12);
    expect(bus.limiter.knee.value).toBe(0);
    expect(bus.limiter.connect).toHaveBeenCalled();
    expect(BUS.ceiling).toBeLessThan(1);
    for (const notes of Object.values(SOUNDS)) for (const n of notes) expect(n.f).toBeGreaterThanOrEqual(600);
  });
});
