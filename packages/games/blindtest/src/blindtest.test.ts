import { describe, expect, it } from "vitest";
import type { Ctx, GameEvent, Player } from "@canape/core";
import {
  AUDIO_TOKEN_TTL_MS, INTRO_MS, REVEAL_MS, MAX_POINTS, SPEED_PENALTY, SUMMARY_MS, TRACKS_PER_GAME, THEMES,
  blindTestGame as g, lookupAudioToken, upcomingSources, validateTrack,
  type BlindState, type BlindTheme, type Track,
} from "./index.js";

const players: Player[] = [{ playerId: "a", pseudo: "A", avatar: "x" }, { playerId: "b", pseudo: "B", avatar: "x" }];
const mk = (i: number, over: Partial<Track> = {}): Track => ({
  id: `t${i}`, title: `Titre ${i}`, artist: `Artiste ${i}`, ask: i % 2 ? "artist" : "title",
  choices: ["w", "x", "y", "z"].map((c) => ({ text: `${c}${i}` })), correct: [i % 4], seconds: 10 + i,
  source: { type: "itunes", query: `Titre ${i} Artiste ${i}` }, ...over,
});
const theme: BlindTheme = { id: "t", name: "T", emoji: "🎵", hue: 1, tracks: Array.from({ length: 20 }, (_, i) => mk(i)) };
let seq = 0.137;
/** Aléa déterministe mais variable (jetons distincts). */
const ctx = (now: number): Ctx => ({ now, random: () => (seq = (seq * 9301 + 0.49297) % 1) });
const init = (cfg: object = {}, ps = players) => g.initialState({ themes: [theme], ...cfg }, ps, ctx(1000));
const ev = (from: GameEvent["from"], name: string, playerId?: string, data?: unknown): GameEvent => ({ from, name, playerId, data });
const run = (s: BlindState, e: GameEvent, now: number) => g.reduce(s, e, ctx(now));
const rightIdx = (s: BlindState) => s.tracks[s.index]!.correct[0]!;
const wrongIdx = (s: BlindState) => (rightIdx(s) + 1) % 4;
function listen(s0: BlindState, now = 1000 + INTRO_MS) { return run(s0, ev("timer", `i${s0.index}`), now).state; }

describe("blindtest : déroulé", () => {
  it("une partie = 15 morceaux tirés au hasard ; démarre par l'intro « Écoute ! » avec son minuteur", () => {
    const s = init();
    expect(s.tracks).toHaveLength(TRACKS_PER_GAME);
    expect(new Set(s.tracks.map((t) => t.id)).size).toBe(TRACKS_PER_GAME);
    expect(s.phase).toBe("intro");
    expect(g.start(s)).toEqual([{ type: "timer", id: "i0", endsAt: 1000 + INTRO_MS }]);
  });
  it("durée définie par morceau (seconds), pas de réglage hôte", () => {
    const s = init({ seconds: 5 });
    expect(s.duration).toBe(s.tracks[0]!.seconds * 1000);
    const l = listen(s);
    expect(l.endsAt - l.startedAt).toBe(s.tracks[0]!.seconds * 1000);
  });
  it("intro → écoute (chrono) → révélation → récap 3 s → morceau suivant → fin", () => {
    let s = init({ count: 2 });
    const l = run(s, ev("timer", "i0"), 5000);
    expect(l.state.phase).toBe("listen");
    expect(l.effects).toEqual([{ type: "timer", id: "l0", endsAt: l.state.endsAt }]);
    s = run(l.state, ev("timer", "l0"), l.state.endsAt).state;
    expect(s.phase).toBe("reveal");
    const n = run(s, ev("host", "next"), 20000);
    expect(n.state.phase).toBe("listen"); // aucune attente entre le résultat et le morceau suivant
    expect(n.state.startedAt).toBe(20000);
    expect(n.state.index).toBe(1);
    expect(n.effects.some((e) => e.type === "timer" && e.id === "l1")).toBe(true);
    let t = run(n.state, ev("timer", "l1"), n.state.endsAt).state;
    expect(t.endsAt).toBe(n.state.endsAt + REVEAL_MS); // résultat : 5 s au plus
    const done = run(t, ev("timer", "r1"), t.endsAt).state; // fin du minuteur : la partie se termine toute seule
    t = done;
    expect(done.phase).toBe("done");
    expect(g.isFinished(done)).toBe(true);
  });
  it("« Passer les résultats » : depuis la révélation ou le récap, directement au suivant", () => {
    let s = listen(init());
    s = run(s, ev("host", "skip"), s.startedAt + 10).state;
    expect(s.phase).toBe("reveal");
    const a = run(s, ev("host", "skip"), 9000);
    expect(a.state.index).toBe(1);
    const b = run(s, ev("host", "next"), 9000); // « next » mène directement au morceau suivant, sans attente
    expect(b.state.index).toBe(1);
    expect(b.state.phase).toBe("listen");
  });
  it("un joueur ne peut pas piloter la partie ni forger « unavailable »", () => {
    const s = init();
    expect(run(s, ev("player", "skip", "a"), 2000).state).toBe(s);
    expect(run(s, ev("host", "unavailable", undefined, { index: 0 }), 2000).state).toBe(s);
    expect(run(s, ev("player", "unavailable", "a", { index: 0 }), 2000).state).toBe(s);
  });
});

describe("blindtest : réponses et scores", () => {
  it("réponse unique seulement, une fois, seulement pendant l'écoute", () => {
    const s0 = init();
    expect(run(s0, ev("player", "answer", "a", { choices: [0] }), 2000).state).toBe(s0); // intro : refusé
    const s = listen(s0);
    expect(run(s, ev("player", "answer", "a", { choices: [0, 1] }), s.startedAt + 100).state).toBe(s);
    expect(run(s, ev("player", "answer", "a", { choices: [7] }), s.startedAt + 100).state).toBe(s);
    expect(run(s, ev("player", "answer", "zzz", { choices: [0] }), s.startedAt + 100).state).toBe(s);
    const a = run(s, ev("player", "answer", "a", { choices: [1] }), s.startedAt + 100).state;
    expect(a.answers.a!.choice).toBe(1);
    expect(run(a, ev("player", "answer", "a", { choices: [2] }), s.startedAt + 200).state.answers.a!.choice).toBe(1);
  });
  it("score = vitesse : 1000 à l'instant 0, 500 à la dernière seconde, 0 si faux ou absent", () => {
    let s = listen(init());
    const t0 = s.startedAt;
    s = run(s, ev("player", "answer", "a", { choices: [rightIdx(s)] }), t0).state;
    s = run(s, ev("player", "answer", "b", { choices: [wrongIdx(s)] }), t0 + 100).state; // fin anticipée
    expect(s.phase).toBe("reveal");
    expect(s.result!.gain).toEqual({ a: MAX_POINTS, b: 0 });
    let late = listen(init());
    late = run(late, ev("player", "answer", "a", { choices: [rightIdx(late)] }), late.endsAt).state;
    late = run(late, ev("timer", "l0"), late.endsAt).state;
    expect(late.result!.gain.a).toBe(MAX_POINTS - SPEED_PENALTY);
    expect(late.result!.gain.b).toBe(0);
    expect(g.scores!(late)).toEqual({ a: 500, b: 0 });
  });
  it("fin anticipée quand tous ont répondu (minuteur annulé)", () => {
    let s = listen(init());
    s = run(s, ev("player", "answer", "a", { choices: [0] }), s.startedAt + 10).state;
    const r = run(s, ev("player", "answer", "b", { choices: [0] }), s.startedAt + 20);
    expect(r.state.phase).toBe("reveal");
    expect(r.effects).toEqual([{ type: "cancelTimer", id: "l0" }, { type: "timer", id: "r0", endsAt: r.state.endsAt }]);
  });
});

describe("blindtest : vues (anti-triche)", () => {
  const roles = ["display", "host", "player"] as const;
  it("jamais la bonne réponse, le titre, l'artiste, la source ni l'audio avant la révélation (tous rôles)", () => {
    let s = init();
    for (const phase of ["intro", "listen"] as const) {
      if (phase === "listen") s = listen(s);
      const t = s.tracks[s.index]!;
      for (const r of roles) {
        const v = JSON.stringify(g.view(s, r, "a"));
        expect(v, `${phase}/${r} correct`).not.toContain('"correct":[');
        expect(v).not.toContain(t.title);
        expect(v).not.toContain(t.artist);
        expect(v).not.toContain("itunes");
        expect(v).not.toContain("query");
        expect(v).not.toContain('"track"');
      }
    }
  });
  it("l'intro n'a ni choix ni audio ; l'audio n'arrive qu'à l'écran principal, pendant l'écoute", () => {
    const s0 = init();
    for (const r of roles) {
      const v = g.view(s0, r, "a") as { audio?: unknown; question: { choices: unknown[] } };
      expect(v.audio).toBeUndefined();
      expect(v.question.choices).toEqual([]);
    }
    const s = listen(s0);
    const t = s.tracks[0]!;
    const d = g.view(s, "display") as { audio?: { src: string; start: number; end: number }; question: { choices: unknown[] } };
    expect(d.question.choices).toHaveLength(4);
    expect(d.audio).toEqual({ src: `/api/audio/${s.tokens[0]}`, start: 1, end: 1 + t.seconds });
    expect(d.audio!.src).not.toMatch(/https?:|itunes/);
    expect((g.view(s, "player", "a") as { audio?: unknown }).audio).toBeUndefined();
    expect((g.view(s, "host", "a") as { audio?: unknown }).audio).toBeUndefined();
    expect(JSON.stringify(g.view(s, "player", "a"))).not.toContain("/api/audio");
  });
  it("selfPlay (distanciel) : chaque joueur reçoit aussi l'audio, jamais avant l'écoute", () => {
    const s0 = init({ selfPlay: true });
    expect((g.view(s0, "player", "a") as { audio?: unknown }).audio).toBeUndefined();
    const s = listen(s0);
    expect((g.view(s, "player", "a") as { audio?: unknown }).audio).toBeDefined();
  });
  it("start / end explicites dans la vue ; plus d'audio dès la révélation", () => {
    const s0 = g.initialState({ themes: [{ ...theme, tracks: [mk(0, { start: 5, end: 25, seconds: 12 })] }] }, players, ctx(1000));
    const s = listen(s0);
    expect((g.view(s, "display") as { audio: { start: number; end: number } }).audio).toMatchObject({ start: 5, end: 25 });
    const r = run(s, ev("host", "skip"), s.startedAt + 5).state;
    expect((g.view(r, "display") as { audio?: unknown }).audio).toBeUndefined();
  });
  it("à la révélation : bonne réponse, titre, artiste, pochette (via le relais), décomptes et vitesses", () => {
    let s = listen(init());
    s = run(s, ev("player", "answer", "a", { choices: [rightIdx(s)] }), s.startedAt + 800).state;
    s = run(s, ev("host", "skip"), s.startedAt + 900).state;
    const t = s.tracks[0]!;
    for (const r of roles) {
      const v = g.view(s, r, "a") as { question: { correct: number[] }; track: { title: string; artist: string; cover: string }; counts: number[]; speeds: { playerId: string; ms: number | null; ok: boolean }[]; correct?: boolean; gain?: number };
      expect(v.question.correct).toEqual(t.correct);
      expect(v.track).toEqual({ title: t.title, artist: t.artist, cover: `/api/audio/${s.tokens[0]}/cover` });
      expect(v.counts.reduce((x, y) => x + y, 0)).toBe(1);
      expect(v.speeds[0]).toEqual({ playerId: "a", ms: 800, ok: true, gain: expect.any(Number) });
      expect(v.speeds[1]).toEqual({ playerId: "b", ms: null, ok: false, gain: 0 });
      expect(JSON.stringify(v)).not.toContain("itunes");
    }
    expect((g.view(s, "player", "a") as { correct: boolean }).correct).toBe(true);
  });
  it("pochette locale pour les sources url / file", () => {
    const s0 = g.initialState({ themes: [{ ...theme, tracks: [mk(0, { source: { type: "file", path: "x.mp3" }, cover: "/blindtest/covers/x.jpg" })] }] }, players, ctx(1000));
    let s = listen(s0);
    s = run(s, ev("host", "skip"), s.startedAt + 5).state;
    expect((g.view(s, "display") as { track: { cover: string } }).track.cover).toBe("/blindtest/covers/x.jpg");
  });
  it("les thèmes intégrés se jouent de bout en bout", () => {
    expect(THEMES.length).toBeGreaterThanOrEqual(2);
    for (const th of THEMES) {
      const s = g.initialState({ themeId: th.id }, players, ctx(1));
      expect(s.themeId).toBe(th.id);
      expect(s.tracks.every((t) => validateTrack(t).length === 0)).toBe(true);
    }
    expect(g.initialState(undefined, players, ctx(1)).themeId).toBeNull(); // mélange
  });
});

describe("blindtest : jetons audio (lookupAudioToken)", () => {
  it("valide seulement pour le morceau courant, après le début de l'écoute", () => {
    const s0 = init();
    const tok = s0.tokens[0]!;
    expect(lookupAudioToken(s0, tok, 1500)).toEqual({ status: "invalid" }); // intro : jamais avant l'écoute
    const s = listen(s0);
    const ok = lookupAudioToken(s, tok, s.startedAt + 10);
    expect(ok).toMatchObject({ status: "ok", index: 0, source: { type: "itunes" } });
    expect(lookupAudioToken(s, s0.tokens[1]!, s.startedAt)).toEqual({ status: "invalid" }); // morceau futur
    expect(lookupAudioToken(s, "n'importe-quoi", s.startedAt)).toEqual({ status: "invalid" });
  });
  it("expire : trop ancien, ou morceau passé", () => {
    const s = listen(init());
    expect(lookupAudioToken(s, s.tokens[0]!, s.openedAt + AUDIO_TOKEN_TTL_MS + 1)).toEqual({ status: "expired" });
    const next = run(run(s, ev("host", "skip"), s.startedAt + 5).state, ev("host", "skip"), s.startedAt + 6).state;
    expect(next.index).toBe(1);
    expect(lookupAudioToken(next, s.tokens[0]!, s.startedAt + 7)).toEqual({ status: "expired" });
  });
  it("jetons forts si le serveur fournit tokenSeed, tous distincts", () => {
    const seed = Array.from({ length: 15 }, (_, i) => i.toString(16).padStart(24, "a")).join("");
    const s = init({ tokenSeed: seed });
    expect(s.tokens).toEqual(Array.from({ length: 15 }, (_, i) => seed.slice(i * 24, (i + 1) * 24)));
    const s2 = init();
    expect(new Set(s2.tokens).size).toBe(s2.tokens.length);
    expect(s2.tokens.every((t) => /^[0-9a-f]{24}$/.test(t))).toBe(true);
  });
  it("upcomingSources : morceau courant + suivants", () => {
    const s = init();
    expect(upcomingSources(s, 2).map((u) => u.index)).toEqual([0, 1, 2]);
  });
});

describe("blindtest : morceau indisponible (repli)", () => {
  it("« unavailable » du serveur saute le morceau sans point, annule les minuteurs et ouvre le suivant", () => {
    const s = init();
    const r = run(s, ev("timer", "unavailable", undefined, { index: 0 }), 2000);
    expect(r.state.index).toBe(1);
    expect(r.state.phase).toBe("listen");
    expect(r.state.skipped).toEqual([0]);
    expect(r.effects).toContainEqual({ type: "cancelTimer", id: "i0" });
    expect(r.effects).toContainEqual({ type: "timer", id: "l1", endsAt: r.state.endsAt });
    expect(r.state.totals).toEqual({ a: 0, b: 0 });
  });
  it("ignoré si l'index n'est plus le bon ; fin de partie si c'est le dernier morceau", () => {
    const s = init({ count: 1 });
    expect(run(s, ev("timer", "unavailable", undefined, { index: 4 }), 2000).state).toBe(s);
    const r = run(s, ev("timer", "unavailable", undefined, { index: 0 }), 2000);
    expect(r.state.phase).toBe("done");
    expect(g.isFinished(r.state)).toBe(true);
  });
  it("resume réarme le bon minuteur", () => {
    const s = init();
    expect(g.resume!(s, ctx(1))).toEqual([{ type: "timer", id: "i0", endsAt: s.endsAt }]);
    const l = listen(s);
    expect(g.resume!(l, ctx(1))).toEqual([{ type: "timer", id: "l0", endsAt: l.endsAt }]);
  });
});

describe("blindtest : saut automatique et refrain", () => {
  const withChorus = { ...theme, tracks: theme.tracks.map((t, i) => ({ ...t, chorus: 40 + i, start: 5, source: { type: "youtube" as const, id: `abcdefghi${String(i).padStart(2, "0")}` } })) };
  const start = (cfg: object = {}) => listen(g.initialState({ themes: [withChorus], ...cfg }, players, ctx(1000)));

  it("saut automatique désactivé par défaut : une bonne réponse n'arrête pas l'écoute", () => {
    const s = start();
    expect(s.autoSkip).toBe(false);
    const r = run(s, ev("player", "answer", "a", { choices: [rightIdx(s)] }), 6000);
    expect(r.state.phase).toBe("listen");
  });
  it("saut automatique activé : la première bonne réponse passe tout de suite à la révélation, une mauvaise non", () => {
    const s = start({ autoSkip: true });
    const bad = run(s, ev("player", "answer", "a", { choices: [wrongIdx(s)] }), 6000);
    expect(bad.state.phase).toBe("listen");
    const ok = run(bad.state, ev("player", "answer", "b", { choices: [rightIdx(s)] }), 7000);
    expect(ok.state.phase).toBe("reveal");
    expect(ok.effects).toContainEqual({ type: "cancelTimer", id: `l${s.index}` });
  });
  it("l'hôte (seulement) bascule le saut automatique en cours de partie", () => {
    const s = start();
    expect(run(s, ev("host", "autoskip", undefined, { on: true }), 6000).state.autoSkip).toBe(true);
    expect(run(s, ev("host", "autoskip"), 6000).state.autoSkip).toBe(true); // sans donnée : bascule
    expect(run(s, ev("player", "autoskip", "a", { on: true }), 6000).state.autoSkip).toBe(false);
  });
  it("« Aller au refrain » : l'audio repart du refrain et couvre le temps restant ; sans refrain, rien ne se passe", () => {
    const s = start();
    const t = s.tracks[s.index]!;
    const r = run(s, ev("host", "chorus"), 8000).state;
    expect(r.jump).toMatchObject({ n: 1, pos: t.chorus, at: 8000 });
    const view = g.view(r, "display") as { audio: { start: number; end: number; at: number; jump: number }; hasChorus: boolean };
    expect(view.hasChorus).toBe(true);
    expect(view.audio).toMatchObject({ start: t.chorus, at: 8000, jump: 1 });
    expect(view.audio.end).toBeCloseTo(t.chorus! + (s.endsAt - 8000) / 1000, 5);
    expect(run(r, ev("player", "chorus", "a"), 9000).state.jump?.n).toBe(1);
    const noChorus = listen(g.initialState({ themes: [theme] }, players, ctx(1000)));
    expect(run(noChorus, ev("host", "chorus"), 8000).state.jump).toBeNull();
  });
  it("morceau YouTube : l'extrait n'est pas plafonné à 30 s ; chorus et question valides ou refusés", () => {
    const t = withChorus.tracks[0]!;
    expect(validateTrack({ ...t, start: 100, end: undefined }).filter((e) => /extrait|fin|start|end/.test(e))).toEqual([]);
    expect(validateTrack({ ...t, source: { type: "itunes", query: "a b" }, start: 0, end: 50, seconds: 10 })).toContain("fin de l'extrait > 30 s");
    expect(validateTrack({ ...t, source: { type: "youtube", id: "court" } })).toContain("source youtube : identifiant de 11 caractères");
    expect(validateTrack({ ...t, chorus: -1 })).toContain("chorus >= 0");
  });
});

describe("blindtest : attente du son (waitAudio)", () => {
  const ready = (s: BlindState, index: number, now: number) => run(s, ev("timer", "ready", undefined, { index }), now);
  it("le premier morceau attend le son, avec au moins le décompte « Écoute ! »", () => {
    const s = init({ waitAudio: true });
    expect((g.view(s, "display") as { loading: boolean }).loading).toBe(true);
    const early = ready(s, 0, 2000).state;
    expect(early).toMatchObject({ phase: "intro", endsAt: 1000 + INTRO_MS });
    expect(ready(s, 0, 20_000).state).toMatchObject({ phase: "listen", startedAt: 20_000 });
  });
  it("le morceau suivant démarre tout de suite s'il est prêt, sinon il attend", () => {
    const start = ready(init({ waitAudio: true, count: 2 }), 0, 20_000).state;
    const revealed = run(start, ev("host", "skip"), 21_000).state;
    expect(run(ready(revealed, 1, 21_500).state, ev("host", "next"), 22_000).state).toMatchObject({ index: 1, phase: "listen" });
    const waiting = run(revealed, ev("host", "next"), 22_000).state;
    expect(waiting).toMatchObject({ index: 1, phase: "intro" });
    expect(ready(waiting, 1, 25_000).state).toMatchObject({ phase: "listen", startedAt: 25_000 });
  });
});
