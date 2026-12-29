import { describe, expect, it } from "vitest";
import type { Ctx, GameEvent, Player } from "@canape/core";
import { MIN_PLAYERS, QUESTIONS, RESULTS_MS, SPICY_CATEGORIES, bankFor, cleanCustom, topThree, whoIsMostGame as g, type WhoState } from "./index.js";

const names = ["a", "b", "c", "d", "e"];
const players: Player[] = names.map((id) => ({ playerId: id, pseudo: id.toUpperCase(), avatar: "x" }));
let seq = 0.31;
const ctx = (now: number): Ctx => ({ now, random: () => (seq = (seq * 9301 + 0.49297) % 1) });
const init = (cfg: object = {}, ps = players) => g.initialState({ ...cfg }, ps, ctx(1000));
const ev = (from: GameEvent["from"], name: string, playerId?: string, data?: unknown): GameEvent => ({ from, name, playerId, data });
const run = (s: WhoState, e: GameEvent, now = 2000) => g.reduce(s, e, ctx(now));
const vote = (s: WhoState, who: string, target: string, now = 2000) => run(s, ev("player", "vote", who, { target }), now);

describe("qui est le plus… : questions", () => {
  it("trois modes, au moins 50 questions chacun, sans doublon, toutes sous forme de question", () => {
    for (const m of ["kids", "normal", "spicy"] as const) {
      expect(QUESTIONS[m].length).toBeGreaterThanOrEqual(50);
      expect(new Set(QUESTIONS[m]).size).toBe(QUESTIONS[m].length);
      for (const q of QUESTIONS[m]) expect(q.endsWith("?"), q).toBe(true);
    }
  });
  it("le mode choisit la banque ; mode inconnu → normal", () => {
    expect(QUESTIONS.kids).toContain(init({ mode: "kids" }).question);
    expect(QUESTIONS.spicy).toContain(init({ mode: "spicy" }).question);
    expect(init({ mode: "nope" }).mode).toBe("normal");
  });
  it("pas de répétition tant qu'il reste des questions inédites ; banque épuisée → on recommence sans répéter la dernière", () => {
    let s = init({ questions: ["Q1 ?", "Q2 ?", "Q3 ?"] });
    const seen = [s.question];
    for (let n = 0; n < 2; n++) { s = run(s, ev("host", "newquestion")).state; seen.push(s.question); }
    expect(new Set(seen).size).toBe(3);
    const before = s.question;
    s = run(s, ev("host", "newquestion")).state;
    expect(s.question).not.toBe(before);
  });
});

describe("qui est le plus… : vote", () => {
  it("démarre en phase de vote avec son minuteur (20 s par défaut) ; sans limite : aucun minuteur", () => {
    const s = init();
    expect(s.phase).toBe("vote");
    expect(g.start!(s, ctx(1000))).toEqual([{ type: "timer", id: "v0", endsAt: 21000 }]);
    expect(g.start!(init({ voteSeconds: 0 }), ctx(1000))).toEqual([]);
    expect(MIN_PLAYERS).toBe(3);
  });
  it("un vote par joueur, jamais pour soi, seulement pour un participant, seulement pendant le vote", () => {
    const s = init();
    expect(vote(s, "a", "a").state.votes).toEqual({});
    expect(vote(s, "a", "zzz").state.votes).toEqual({});
    expect(vote(s, "zzz", "a").state.votes).toEqual({});
    const v = vote(s, "a", "b").state;
    expect(v.votes).toEqual({ a: "b" });
    expect(vote(v, "a", "c").state.votes).toEqual({ a: "b" }); // pas de second vote
    expect(run(s, ev("player", "vote", "a", { target: 3 })).state.votes).toEqual({});
  });
  it("tous ont voté → résultats tout de suite ; sinon le chrono clôt le vote", () => {
    let s = init();
    for (const [who, t] of [["a", "b"], ["b", "c"], ["c", "b"], ["d", "b"]] as const) s = vote(s, who, t).state;
    expect(s.phase).toBe("vote");
    const done = vote(s, "e", "a", 5000);
    expect(done.state.phase).toBe("results");
    expect(done.effects).toContainEqual({ type: "cancelTimer", id: "v0" });
    expect(done.effects).toContainEqual({ type: "timer", id: "r0", endsAt: 5000 + RESULTS_MS });
    const timed = run(vote(init(), "a", "b").state, ev("timer", "v0"), 21000);
    expect(timed.state.phase).toBe("results");
    expect(timed.state.top).toEqual([{ rank: 1, playerId: "b", votes: 1 }]);
  });
  it("un minuteur périmé (autre question) est ignoré", () => {
    const s = run(init(), ev("host", "newquestion")).state;
    expect(run(s, ev("timer", "v0"), 21000).state.phase).toBe("vote");
  });
  it("personne n'a voté : résultats vides", () => {
    expect(run(init(), ev("timer", "v0"), 21000).state.top).toEqual([]);
  });
});

describe("qui est le plus… : Top 3", () => {
  it("classement par votes, 3 premiers seulement", () => {
    const t = topThree({ a: "x", b: "x", c: "x", d: "y", e: "y", f: "z", g: "w" });
    expect(t).toEqual([{ rank: 1, playerId: "x", votes: 3 }, { rank: 2, playerId: "y", votes: 2 }, { rank: 3, playerId: "w", votes: 1 }, { rank: 3, playerId: "z", votes: 1 }]);
  });
  it("ex æquo : même rang, rang suivant sauté ; les rangs au-delà de 3 sont exclus", () => {
    expect(topThree({ a: "x", b: "y", c: "z", d: "w" }).map((r) => r.rank)).toEqual([1, 1, 1, 1]);
    expect(topThree({ a: "x", b: "x", c: "y", d: "y", e: "z", f: "w" }).map((r) => [r.rank, r.playerId])).toEqual([[1, "x"], [1, "y"], [3, "w"], [3, "z"]]);
    expect(topThree({ a: "x", b: "x", c: "x", d: "y", e: "y", f: "z", g: "w", h: "v" }).map((r) => r.rank)).toEqual([1, 2, 3, 3, 3]);
  });
});

describe("qui est le plus… : déroulé", () => {
  it("résultats → question suivante automatique (ou à la main) ; l'hôte peut clôturer le vote et terminer", () => {
    let s = vote(init(), "a", "b").state;
    s = run(s, ev("host", "skip"), 3000).state;
    expect(s.phase).toBe("results");
    const next = run(s, ev("timer", "r0"), 3000 + RESULTS_MS);
    expect(next.state).toMatchObject({ phase: "vote", index: 1, votes: {}, top: [] });
    expect(next.effects).toContainEqual({ type: "timer", id: "v1", endsAt: 3000 + RESULTS_MS + 20000 });
    const manual = run(s, ev("host", "skip"), 4000);
    expect(manual.state).toMatchObject({ phase: "vote", index: 1 });
    expect(manual.effects).toContainEqual({ type: "cancelTimer", id: "r0" });
    const end = run(manual.state, ev("host", "end"));
    expect(end.state.finished).toBe(true);
    expect(g.isFinished(end.state)).toBe(true);
    expect(run(end.state, ev("host", "skip")).state).toBe(end.state);
  });
  it("un joueur ne peut pas piloter la partie", () => {
    const s = init();
    for (const name of ["skip", "end", "newquestion"]) expect(run(s, ev("player", name, "a")).state.phase === "done").toBe(false);
    expect(run(s, ev("player", "end", "a")).state.finished).toBe(false);
  });
  it("passer la question : la majorité des joueurs la passe, sans résultats ; option désactivable", () => {
    let s = init();
    const q0 = s.question;
    s = run(s, ev("player", "skip", "a")).state;
    s = run(s, ev("player", "skip", "a")).state;
    expect(s.skips).toEqual(["a"]);
    s = run(s, ev("player", "skip", "b")).state;
    expect(s.index).toBe(0);
    const r = run(s, ev("player", "skip", "c"));
    expect(r.state).toMatchObject({ phase: "vote", index: 1, skips: [] });
    expect(r.state.question).not.toBe(q0);
    expect(r.effects).toContainEqual({ type: "cancelTimer", id: "v0" });
    expect(run(init({ allowSkip: false }), ev("player", "skip", "a")).state.skips).toEqual([]);
  });
  it("reprise après redémarrage du serveur : le bon minuteur est réarmé", () => {
    const s = init();
    expect(g.resume!(s, ctx(1500))).toEqual([{ type: "timer", id: "v0", endsAt: 21000 }]);
    const r = run(s, ev("host", "skip"), 3000).state;
    expect(g.resume!(r, ctx(3500))).toEqual([{ type: "timer", id: "r0", endsAt: 3000 + RESULTS_MS }]);
  });
  it("pas de points pour le score général", () => {
    expect(g.scores!(init())).toEqual({});
  });
});

describe("qui est le plus… : anonymat", () => {
  it("aucune vue ne contient qui a voté pour qui", () => {
    let s = init();
    s = vote(s, "a", "b").state; s = vote(s, "c", "b").state;
    for (const role of ["player", "host", "display"] as const) {
      const json = JSON.stringify(g.view(s, role, "a"));
      expect(json.includes('"votes"'), role).toBe(false);
      expect(json.includes('"a":"b"'), role).toBe(false);
    }
    expect(g.view(s, "display")).toMatchObject({ voted: 2, total: 5, votedIds: ["a", "c"] });
    expect(g.view(s, "player", "a")).toMatchObject({ iVoted: true, myVote: "b" });
    expect(g.view(s, "player", "c")).toMatchObject({ iVoted: true, myVote: "b" });
    expect(g.view(s, "player", "d")).toMatchObject({ iVoted: false, myVote: null });
    expect((g.view(s, "player", "d") as { votedIds?: string[] }).votedIds).toBeUndefined();
    expect((g.view(s, "player", "d") as { top?: unknown }).top).toBeUndefined();
  });
  it("le Top 3 n'apparaît qu'aux résultats, pour tous en même temps, sans les votants", () => {
    const s = run(vote(init(), "a", "b").state, ev("host", "skip"), 3000).state;
    for (const role of ["player", "host", "display"] as const) expect((g.view(s, role, "d") as { top: unknown }).top).toEqual([{ rank: 1, playerId: "b", votes: 1 }]);
  });
});

describe("whoismost : hôte qui joue", () => {
  it("l'hôte-joueur (rôle « host ») peut voter", () => {
    const players = ["a", "b", "c"].map((id) => ({ playerId: id, pseudo: id, avatar: "x" }));
    const s = g.initialState({ mode: "spicy" }, players, { now: 0, random: Math.random });
    expect((g.view(s, "host", "a") as { iVoted?: boolean }).iVoted).toBe(false);
    expect((g.view(s, "display") as { iVoted?: boolean }).iVoted).toBeUndefined();
  });
});

describe("whoismost : vote pour soi", () => {
  const players = ["a", "b", "c"].map((id) => ({ playerId: id, pseudo: id, avatar: "x" }));
  const c = { now: 0, random: Math.random };
  const self = (mode: "spicy" | "normal") => g.reduce(g.initialState({ mode }, players, c), { from: "player", playerId: "a", name: "vote", data: { target: "a" } }, c).state.votes;
  it("autorisé en Spicy seulement", () => {
    expect(self("spicy")).toEqual({ a: "a" });
    expect(self("normal")).toEqual({});
  });
});

describe("catégories Spicy et questions des joueurs", () => {
  const players = ["a", "b", "c"].map((id) => ({ playerId: id, pseudo: id, avatar: "av:1", score: 0, present: true }) as never);
  const c = { now: 0, random: () => 0 };
  it("n'utilise que les catégories choisies ; une liste vide ou inconnue = tout", () => {
    const only = SPICY_CATEGORIES.find((x) => x.id === "argent")!;
    expect(bankFor("spicy", ["argent"])).toEqual(only.questions);
    expect(bankFor("spicy", [])).toEqual(QUESTIONS.spicy);
    expect(bankFor("spicy", ["nimporte"])).toEqual(QUESTIONS.spicy);
    expect(bankFor("normal", ["argent"])).toEqual(QUESTIONS.normal);
    const s = g.initialState({ mode: "spicy", categories: ["argent"] }, players, c);
    expect(only.questions).toContain(s.question);
  });
  it("chaque catégorie a au moins 10 questions, sans doublon entre catégories", () => {
    for (const cat of SPICY_CATEGORIES) expect(cat.questions.length, cat.id).toBeGreaterThanOrEqual(10);
    expect(new Set(QUESTIONS.spicy).size).toBe(QUESTIONS.spicy.length);
  });
  it("nettoie les questions des joueurs (longueur, doublon, point d'interrogation)", () => {
    expect(cleanCustom(["Qui ronfle le plus fort", "court ?", "x".repeat(101), "qui ronfle le plus fort ?", 42, "Qui ment le plus ?"]))
      .toEqual(["Qui ronfle le plus fort ?", "Qui ment le plus ?"]);
    expect(cleanCustom("n'importe quoi")).toEqual([]);
  });
  it("pose les questions des joueurs en priorité, une sur trois, puis plus jamais", () => {
    const custom = ["Qui a mangé mon gâteau hier soir ?", "Qui a perdu les clés de la maison ?"];
    let r = { state: g.initialState({ mode: "normal", custom }, players, c), effects: [] as unknown[] };
    const asked: string[] = [r.state.question];
    for (let i = 0; i < 7; i++) {
      r = g.reduce(r.state, { from: "host", playerId: "h", name: "newquestion" }, c) as never;
      asked.push(r.state.question);
    }
    expect(custom.every((q) => asked.includes(q))).toBe(true);
    expect(asked.filter((q) => custom.includes(q))).toHaveLength(2);
    expect(asked.indexOf(asked.find((q) => custom.includes(q))!)).toBe(1);
  });
});

describe("votes publics", () => {
  const voted = (cfg: object) => {
    let s = init(cfg);
    for (const [who, to] of [["a", "b"], ["b", "c"], ["c", "b"], ["d", "b"], ["e", "c"]] as const) s = vote(s, who, to).state;
    return s; // tout le monde a voté : le vote se clôt
  };
  it("par défaut anonyme : jamais de liste de votants", () => {
    const s = voted({});
    expect(s.phase).toBe("results");
    expect(g.view(s, "display")).not.toHaveProperty("voters");
  });
  it("activé : qui a voté pour qui, seulement au résultat, pour tous les rôles", () => {
    const s = voted({ publicVotes: true });
    for (const role of ["display", "player"] as const) expect((g.view(s, role, "a") as { voters: Record<string, string[]> }).voters).toEqual({ b: ["a", "c", "d"], c: ["b", "e"] });
    const open = init({ publicVotes: true });
    expect(g.view(vote(open, "a", "b").state, "display")).not.toHaveProperty("voters");
  });
});
