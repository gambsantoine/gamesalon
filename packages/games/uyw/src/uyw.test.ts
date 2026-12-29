import { afterEach, describe, expect, it } from "vitest";
import type { Ctx, GameEvent, Player } from "@canape/core";
import scenes from "../content/sub-scenes.json";
import { FINALE, INTRO_MS, MAX_PLAYERS, MINI_GAMES, PROMPT_MS, RESULTS_MS, cleanAnswer, uywGame as g, type MiniGame, type UywState } from "./index.js";

const players = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, pseudo: `P${i}`, avatar: "av:1" }));
const ctx = (now = 0): Ctx => ({ now, random: () => 0.1 });
let T = 0;
const run = (s: UywState, ev: Partial<GameEvent> & { name: string }) => g.reduce(s, { from: "player", ...ev } as GameEvent, ctx(++T)).state;
const timer = (s: UywState) => g.reduce(s, { from: "timer", name: `s${s.step}` }, ctx(++T)).state;
const host = (s: UywState, name: string) => g.reduce(s, { from: "host", playerId: "p0", name }, ctx(++T)).state;

/** Jeu de test déterministe, avec un leurre. */
const fake = (id: string, over: Partial<MiniGame> = {}): MiniGame => ({
  id, name: id, emoji: "🎲", tagline: "t", rules: ["r"], maxAnswer: 20, rounds: 2,
  pickPrompt: (_r, used) => ({ text: `${id}-${used.length}`, decoys: over.id === "d" ? ["Réponse bidon"] : [] }), ...over,
});

const saved = [...MINI_GAMES];
afterEach(() => { MINI_GAMES.splice(0, MINI_GAMES.length, ...saved); FINALE.game = null; T = 0; });
const use = (...games: MiniGame[]) => { MINI_GAMES.splice(0, MINI_GAMES.length, ...games); };

/** Écriture : tout le monde répond, puis passage à la présentation. */
const answerAll = (s: UywState, n: number) => { let x = s; for (let i = 0; i < n; i++) x = run(x, { playerId: `p${i}`, name: "answer", data: { text: `rep ${i}` } }); return x; };

describe("Use Your Words : moteur", () => {
  it("limites : 3 à 10 joueurs, hôte joueur, aucun réglage", () => {
    expect(g.minPlayers).toBe(3);
    expect(g.maxPlayers).toBe(MAX_PLAYERS);
    expect(MAX_PLAYERS).toBe(10);
    expect(g.hostPlays).toBe(true);
  });

  it("déroulé d'un jeu : intro → présentation → action → réponses → vote → résultats, 4 manches, puis jeu suivant", () => {
    use(fake("a", { rounds: undefined }), fake("b", { rounds: 1 }));
    let s = g.initialState(undefined, players(3), ctx(0));
    expect([s.phase, s.gameIdx]).toEqual(["intro", 0]);
    const seen: string[] = [];
    for (let round = 0; round < 4; round++) {
      if (s.phase === "intro") s = timer(s); // intro du jeu → présentation (les manches suivantes y arrivent seules)
      seen.push(s.phase + ":" + s.round);
      s = timer(s); expect(s.phase).toBe("action");
      s = answerAll(s, 3); expect(s.phase).toBe("answers"); // tout le monde a répondu : on enchaîne
      s = timer(s); expect(s.phase).toBe("vote");
      s = run(s, { playerId: "p0", name: "vote", data: { card: s.cards.find((c) => c.author === "p1")!.id } });
      s = run(s, { playerId: "p1", name: "vote", data: { card: s.cards.find((c) => c.author === "p2")!.id } });
      s = run(s, { playerId: "p2", name: "vote", data: { card: s.cards.find((c) => c.author === "p0")!.id } });
      expect(s.phase).toBe("results"); // tout le monde a voté : résultats
      s = timer(s);
    }
    expect(seen).toEqual(["prompt:0", "prompt:1", "prompt:2", "prompt:3"]);
    expect(s).toMatchObject({ phase: "intro", gameIdx: 1, round: 0 }); // 4 manches faites : intro du jeu suivant
    s = timer(s); expect(s.phase).toBe("prompt");
    s = timer(s); s = answerAll(s, 3); s = timer(s);
    for (let i = 0; i < 3; i++) s = run(s, { playerId: `p${i}`, name: "vote", data: { card: s.cards.find((c) => c.author === `p${(i + 1) % 3}`)!.id } });
    s = timer(s); // le jeu b n'a qu'une manche : fin
    expect([s.phase, g.isFinished(s)]).toEqual(["done", true]);
    expect(Object.values(g.scores!(s)).every((n) => n >= 0)).toBe(true);
    expect(Object.values(g.scores!(s)).reduce((a, b) => a + b, 0)).toBe(5 * 3 * 100); // 5 manches × 3 votes × 100 points
  });

  it("la finale passe en dernier", () => {
    use(fake("a", { rounds: 1 }));
    FINALE.game = fake("fin", { rounds: 1 });
    const s = g.initialState(undefined, players(3), ctx(0));
    expect(s.seq).toEqual(["a", "fin"]);
  });

  it("une seule réponse par manche, nettoyée et coupée à la longueur permise", () => {
    expect(cleanAnswer("  salut   tout  le monde  ", 50)).toBe("salut tout le monde");
    expect(cleanAnswer("x".repeat(100), 20)).toHaveLength(20);
    expect(cleanAnswer("   ", 20)).toBeNull();
    expect(cleanAnswer(42, 20)).toBeNull();
    use(fake("a"));
    let s = g.initialState(undefined, players(3), ctx()); s = timer(timer(s));
    s = run(s, { playerId: "p0", name: "answer", data: { text: "première" } });
    s = run(s, { playerId: "p0", name: "answer", data: { text: "seconde" } });
    expect(s.answers.p0).toBe("première");
    s = run(s, { playerId: "inconnu", name: "answer", data: { text: "intrus" } });
    expect(s.answers.inconnu).toBeUndefined();
  });

  it("jamais de vote pour sa propre réponse, ni double vote ; points = votes reçus × 100", () => {
    use(fake("a"));
    let s = g.initialState(undefined, players(3), ctx()); s = timer(timer(s)); s = answerAll(s, 3); s = timer(s);
    const own = s.cards.find((c) => c.author === "p0")!.id;
    const other = s.cards.find((c) => c.author === "p1")!.id;
    s = run(s, { playerId: "p0", name: "vote", data: { card: own } });
    expect(s.votes.p0).toBeUndefined();
    s = run(s, { playerId: "p0", name: "vote", data: { card: other } });
    s = run(s, { playerId: "p0", name: "vote", data: { card: s.cards.find((c) => c.author === "p2")!.id } });
    expect(s.votes.p0).toBe(other);
    s = run(s, { playerId: "p2", name: "vote", data: { card: other } });
    s = timer(s); // minuteur : le vote se clôt même si p1 n'a pas voté
    expect(s.phase).toBe("results");
    expect(s.gain).toEqual({ p1: 200 });
    expect(s.total).toMatchObject({ p0: 0, p1: 200, p2: 0 });
  });

  it("leurre de la maison : voter pour lui fait perdre des points (sans passer sous zéro)", () => {
    use(fake("d", { id: "d" }));
    let s = g.initialState(undefined, players(3), ctx()); s = timer(timer(s)); s = answerAll(s, 3); s = timer(s);
    expect(s.cards).toHaveLength(4);
    const decoy = s.cards.find((c) => c.author === null)!.id;
    s = run(s, { playerId: "p0", name: "vote", data: { card: decoy } });
    s = run(s, { playerId: "p1", name: "vote", data: { card: s.cards.find((c) => c.author === "p0")!.id } });
    s = timer(s);
    expect(s.gain).toEqual({ p0: 0 }); // p0 : +100 (vote de p1) −100 (voté pour le leurre)
    expect(s.total.p0).toBe(0);
    expect(s.results.find((r) => r.author === null)).toMatchObject({ text: "Réponse bidon", voters: ["p0"], points: -100 });
  });

  it("moins de deux réponses : pas de vote, on passe aux résultats", () => {
    use(fake("a"));
    let s = g.initialState(undefined, players(3), ctx()); s = timer(timer(s));
    s = run(s, { playerId: "p0", name: "answer", data: { text: "seul" } });
    s = timer(s); // temps écoulé
    expect(s.phase).toBe("results");
    expect(s.results).toHaveLength(1);
  });

  it("un minuteur périmé est ignoré ; l'hôte peut passer et terminer", () => {
    use(fake("a"));
    let s = g.initialState(undefined, players(3), ctx());
    const stale = { ...s };
    s = host(s, "skip"); expect(s.phase).toBe("prompt");
    expect(g.reduce(s, { from: "timer", name: `s${stale.step}` }, ctx(1)).state).toBe(s);
    s = host(s, "end");
    expect([s.phase, g.isFinished(s)]).toEqual(["done", true]);
  });

  it("confidentialité : pas de réponse avant la présentation, pas d'auteur avant les résultats, pas de vote des autres", () => {
    use(fake("a"));
    let s = g.initialState(undefined, players(3), ctx()); s = timer(timer(s));
    s = run(s, { playerId: "p0", name: "answer", data: { text: "secret p0" } });
    const act = JSON.stringify([g.view(s, "display"), g.view(s, "player", "p1")]);
    expect(act).not.toContain("secret p0");
    expect(g.view(s, "player", "p0")).toMatchObject({ iAnswered: true, myAnswer: "secret p0" });
    s = answerAll(s, 3); s = timer(s); // vote
    const v = JSON.stringify([g.view(s, "display"), g.view(s, "player", "p1")]);
    expect(v).not.toContain('"author"');
    expect(v).toContain("secret p0");
    expect(v).toContain("rep 1");
    s = run(s, { playerId: "p1", name: "vote", data: { card: s.cards.find((c) => c.author === "p0")!.id } });
    expect(JSON.stringify(g.view(s, "player", "p2"))).not.toContain('"myVote":"c');
    expect((g.view(s, "player", "p1") as { iVoted: boolean }).iVoted).toBe(true);
  });

  it("reprise après redémarrage : le minuteur de la phase est réarmé", () => {
    use(fake("a"));
    const s = g.initialState(undefined, players(3), ctx(1000));
    expect(g.resume?.(s, ctx())).toEqual([{ type: "timer", id: `s${s.step}`, endsAt: 1000 + INTRO_MS }]);
    expect(PROMPT_MS).toBeGreaterThan(0); expect(RESULTS_MS).toBeGreaterThan(0);
  });

  it("réglage : le nombre de manches choisi (1 à 5) remplace celui du jeu", () => {
    use(fake("a"));
    expect(g.initialState({ rounds: 3 }, players(3), ctx()).rounds).toBe(3);
    expect(g.initialState({ rounds: 99 }, players(3), ctx()).rounds).toBe(5);
    expect(g.initialState({ rounds: 0 }, players(3), ctx()).rounds).toBe(1);
    expect(g.initialState({}, players(3), ctx()).rounds).toBeNull();
    const s = g.initialState({ rounds: 1 }, players(3), ctx());
    expect(g.view(s, "display")).toMatchObject({ rounds: 1 });
  });
});

describe("Sub the Title", () => {
  const sub = MINI_GAMES.find((m) => m.id === "sub-the-title")!;

  it("barème et limites : 80 caractères, 45 s d'écriture, +150 par vote, −50 pour le House Censor", () => {
    expect(sub).toMatchObject({ maxAnswer: 80, actionSeconds: 45, voteSeconds: 20, votePoints: 150, decoyPenalty: 50 });
    expect(sub.rules).toHaveLength(3);
  });

  it("chaque scène a une vidéo, un poster, une description et un House Censor ; l'énoncé n'a plus de début/fin", () => {
    for (const sc of scenes) expect(sc).toMatchObject({ video: expect.stringMatching(/^\/uyw\/sub\//), poster: expect.stringMatching(/^\/uyw\/sub\//), text: expect.any(String), censor: expect.any(String) });
    const p = sub.pickPrompt(() => 0, []);
    expect(Object.keys(p).sort()).toEqual(["decoys", "poster", "text", "video"]);
    expect(p.decoys).toEqual([scenes[0]!.censor]);
    expect(sub.pickPrompt(() => 0, [scenes[0]!.text]).text).toBe(scenes[1]!.text);
  });

  it("partie : réponses de 80 caractères, House Censor mêlé aux cartes, +150 / −50, clip dans la vue", () => {
    use(sub);
    let s = g.initialState(undefined, players(3), ctx());
    s = timer(timer(s));
    const sc = scenes.find((x) => x.text === s.prompt!.text)!;
    expect(g.view(s, "display")).toMatchObject({ prompt: { video: sc.video, poster: sc.poster } });
    expect(JSON.stringify(g.view(s, "display"))).not.toContain(sc.censor); // le censeur n'apparaît qu'avec les réponses
    s = run(s, { playerId: "p0", name: "answer", data: { text: "x".repeat(200) } });
    expect(s.answers.p0).toHaveLength(80);
    s = answerAll({ ...s, answers: {} }, 3); s = timer(s);
    expect(s.phase).toBe("vote");
    expect(s.cards).toHaveLength(4);
    const censor = s.cards.find((c) => c.author === null)!;
    expect(censor.text).toBe(sc.censor);
    s = run(s, { playerId: "p0", name: "vote", data: { card: censor.id } });
    s = run(s, { playerId: "p1", name: "vote", data: { card: s.cards.find((c) => c.author === "p0")!.id } });
    s = run(s, { playerId: "p2", name: "vote", data: { card: s.cards.find((c) => c.author === "p0")!.id } });
    expect(s.phase).toBe("results");
    expect(s.gain).toEqual({ p0: 300 - 50 });
    expect(s.results.find((r) => r.author === null)).toMatchObject({ voters: ["p0"], points: -50 });
  });
});
