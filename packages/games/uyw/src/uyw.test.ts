import { describe, expect, it } from "vitest";
import type { Ctx, GameEvent, Player } from "@salon/core";
import { cleanAnswer, COMPUTER_VOTE_PENALTY, GAME_INTRO_MS, DUELS_PER_ROUND, MAX_ANSWER, POOLS, PROMPTS, REVEAL_MS, VOTE_MS, uywGame as g, type UywState } from "./index.js";

const ids = ["a", "b", "c", "d", "e"];
const mk = (n: number): Player[] => ids.slice(0, n).map((id) => ({ playerId: id, pseudo: id.toUpperCase(), avatar: "x" }));
let seq = 0.37;
const ctx = (now: number): Ctx => ({ now, random: () => (seq = (seq * 9301 + 0.49297) % 1) });
/** Partie juste après l'annonce de la manche (écriture ouverte à t = 1000). */
const writing = (s: UywState, now = 1000) => (s.phase === "intro" ? g.reduce(s, { from: "timer", name: `i${s.round}` }, ctx(now)).state : s);
const init = (cfg: object = {}, n = 4) => writing(g.initialState({ ...cfg }, mk(n), ctx(1000)));
const ev = (from: GameEvent["from"], name: string, playerId?: string, data?: unknown): GameEvent => ({ from, name, playerId, data });
const run = (s: UywState, e: GameEvent, now = 2000) => g.reduce(s, e, ctx(now));
const answer = (s: UywState, who: string, duel: number, text: unknown, now = 2000) => run(s, ev("player", "answer", who, { duel, text }), now);
/** Tout le monde écrit des réponses distinctes. */
function fillAll(s: UywState): UywState {
  s.duels.forEach((d, i) => d.authors.forEach((a) => { s = answer(s, a, i, `rep ${a}${i}`).state; }));
  return s;
}
const tasksOf = (s: UywState, who: string) => (g.view(s, "player", who) as { tasks: { duel: number }[] }).tasks;

describe("uyw : contenu", () => {
  it("au moins 80 amorces françaises, sans doublon", () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(PROMPTS).size).toBe(PROMPTS.length);
    for (const p of PROMPTS) expect(p.length).toBeGreaterThan(10);
  });
});

describe("uyw : saisie", () => {
  it("4 duels par manche quel que soit le nombre de joueurs, deux auteurs distincts par duel, amorces toutes différentes", () => {
    for (const n of [3, 4, 5]) {
      const s = init({}, n);
      expect(s.duels).toHaveLength(DUELS_PER_ROUND);
      for (const d of s.duels) { expect(new Set(d.authors).size).toBe(2); expect(n - 2).toBeGreaterThan(0); }
      expect(new Set(s.duels.map((d) => d.prompt)).size).toBe(DUELS_PER_ROUND);
      for (const p of ids.slice(0, n)) expect(tasksOf(s, p).length).toBeGreaterThan(0);
    }
    expect(init().rounds).toBe(3);
  });
  it("démarre avec son minuteur d'écriture (60 s par défaut, réglable)", () => {
    const s = init();
    expect(g.start!(s, ctx(1000))).toEqual([{ type: "timer", id: "w0", endsAt: 61000 }]);
    expect(g.start!(init({ writeSeconds: 90 }), ctx(1000))).toEqual([{ type: "timer", id: "w0", endsAt: 91000 }]);
    expect(init({ writeSeconds: 7 }).writeSeconds).toBe(60);
  });
  it("texte nettoyé, limité à 80 caractères côté module", () => {
    expect(cleanAnswer("  salut \n\t  tout   le monde ")).toBe("salut tout le monde");
    expect(cleanAnswer("x".repeat(500))).toHaveLength(MAX_ANSWER);
    expect(cleanAnswer(42)).toBe("");
    const s = init();
    const a = s.duels[0]!.authors[0];
    expect(answer(s, a, 0, "y".repeat(300)).state.duels[0]!.answers[a]).toHaveLength(MAX_ANSWER);
  });
  it("réponse vide, non-auteur, duel inconnu ou réponse déjà donnée : ignorés (vide signalé à l'auteur)", () => {
    const s = init();
    const [a, b] = s.duels[0]!.authors;
    const outsider = ids.find((x) => !s.duels[0]!.authors.includes(x))!;
    expect(answer(s, a, 0, "   ").state.duels[0]!.answers).toEqual({});
    expect((g.view(answer(s, a, 0, "  ").state, "player", a) as { rejected: { reason: string } }).rejected.reason).toBe("empty");
    expect(answer(s, outsider, 0, "triche").state.duels[0]!.answers).toEqual({});
    expect(answer(s, a, 99, "x").state).toBe(s);
    expect(answer(s, a, 0.5, "x").state).toBe(s);
    const one = answer(s, a, 0, "première").state;
    expect(answer(one, a, 0, "seconde").state.duels[0]!.answers[a]).toBe("première");
    expect(b).toBeDefined();
  });
  it("doublon avec la réponse de l'adversaire (accents, casse, ponctuation) refusé", () => {
    const s = init();
    const [a, b] = s.duels[0]!.authors;
    const one = answer(s, a, 0, "Épique !").state;
    const dup = answer(one, b, 0, "epique").state;
    expect(dup.duels[0]!.answers[b]).toBeUndefined();
    expect((g.view(dup, "player", b) as { rejected: { reason: string } }).rejected.reason).toBe("dup");
    const ok = answer(dup, b, 0, "autre chose").state;
    expect(ok.duels[0]!.answers[b]).toBe("autre chose");
    expect((g.view(ok, "player", b) as { rejected: unknown }).rejected).toBeNull();
  });
  it("tout le monde a écrit → passage immédiat au vote ; au bout du chrono, les absents reçoivent une réponse de l'ordinateur", () => {
    let s = init();
    expect(fillAll(s).phase).toBe("vote");
    s = answer(s, s.duels[0]!.authors[0], 0, "seule").state;
    expect(s.phase).toBe("write");
    const t = run(s, ev("timer", "w0"), 61000);
    expect(t.state.phase).toBe("vote");
    expect(t.state.queue).toHaveLength(DUELS_PER_ROUND); // plus aucun duel sauté
    const d0 = t.state.duels[0]!;
    expect(d0.generated[d0.authors[0]]).toBeUndefined(); // celui qui a écrit garde sa réponse
    expect(d0.answers[d0.authors[0]]).toBe("seule");
    expect(d0.generated[d0.authors[1]]).toBe(true);
    expect(POOLS[d0.prompt]).toContain(d0.answers[d0.authors[1]]); // le pool de CETTE amorce
  });
});

describe("uyw : pools propres à chaque amorce", () => {
  it("chaque amorce a son pool : au moins 5 réponses distinctes de 80 caractères au plus, pas partagées entre amorces", () => {
    const seen = new Map<string, string>();
    for (const q of PROMPTS) {
      const pool = POOLS[q]!;
      expect(pool.length, q).toBeGreaterThanOrEqual(5);
      expect(new Set(pool.map((x) => x.toLowerCase())).size, q).toBe(pool.length);
      for (const x of pool) {
        expect(x.length, x).toBeLessThanOrEqual(MAX_ANSWER);
        expect(seen.get(x.toLowerCase()), `« ${x} » déjà dans une autre amorce`).toBeUndefined();
        seen.set(x.toLowerCase(), q);
      }
    }
  });
  it("la réponse de l'ordinateur vient du pool de l'amorce du duel, jamais d'une autre", () => {
    for (let k = 0; k < 30; k++) {
      const s = init();
      const [a] = s.duels[0]!.authors;
      const r = run(s, ev("player", "computer", a, { duel: 0 })).state;
      expect(POOLS[s.duels[0]!.prompt]).toContain(r.duels[0]!.answers[a]);
    }
  });
});

describe("uyw : réponse de l'ordinateur", () => {
  it("le joueur qui sèche reçoit une réponse du pool, une seule fois, jamais celle de l'adversaire", () => {
    const s = init({ prompts: PROMPTS.slice(0, 12), pool: ["Alpha", "Beta"] });
    const [a, b] = s.duels[0]!.authors;
    const one = run(s, ev("player", "computer", a, { duel: 0 })).state;
    expect(["Alpha", "Beta"]).toContain(one.duels[0]!.answers[a]);
    expect(one.duels[0]!.generated[a]).toBe(true);
    expect((g.view(one, "player", a) as { tasks: { duel: number; mine: string; generated: boolean }[] }).tasks.find((t) => t.duel === 0)).toMatchObject({ generated: true });
    expect(run(one, ev("player", "computer", a, { duel: 0 })).state).toBe(one); // déjà répondu
    const two = run(one, ev("player", "computer", b, { duel: 0 })).state;
    expect(two.duels[0]!.answers[b]).not.toBe(two.duels[0]!.answers[a]);
    expect(run(s, ev("player", "computer", "zzz", { duel: 0 })).state).toBe(s);
    expect(run(s, ev("host", "computer")).state).toBe(s);
  });
  it("barème : l'auteur de la réponse de l'ordinateur gagne la moitié ; chaque votant de cette réponse perd 500", () => {
    let s = init({ prompts: PROMPTS.slice(0, 12), pool: ["Alpha", "Beta"] }, 5);
    const [a, b] = s.duels[0]!.authors;
    s = answer(s, a, 0, "Humaine").state;
    s = run(s, ev("player", "computer", b, { duel: 0 })).state;
    s = fillAll(s);
    // les 4 duels sont complets : vote du duel 0 ; les 3 votants choisissent la réponse de l'ordinateur (b)
    const idx = s.queue[0]!;
    const voters = ids.slice(0, 5).filter((x) => !s.duels[idx]!.authors.includes(x));
    const pos = s.duels[idx]!.authors.indexOf(b) as 0 | 1;
    s = { ...s, points: Object.fromEntries(voters.map((v) => [v, 2000])) };
    for (const v of voters) s = run(s, ev("player", "vote", v, { choice: pos })).state;
    expect(s.phase).toBe("reveal");
    expect(s.duels[idx]!.generated[b]).toBe(true);
    // unanimité : 1000 + 500 = 1500, moitié pour l'ordinateur = 750 ; l'auteur humain n'a rien
    expect(s.points[b]).toBe(750);
    expect(s.points[a] ?? 0).toBe(0);
    for (const v of voters) expect(s.points[v]).toBe(2000 - COMPUTER_VOTE_PENALTY);
    const view = g.view(s, "display") as { reveal: { playerId: string; generated: boolean }[]; penalties: { playerId: string; points: number }[] };
    expect(view.reveal.find((r) => r.playerId === b)!.generated).toBe(true);
    expect(view.penalties).toEqual(voters.map((v) => ({ playerId: v, points: -COMPUTER_VOTE_PENALTY })).sort((x, y) => 0));
  });
  it("voter pour une réponse humaine ne coûte rien ; le score ne descend jamais sous 0", () => {
    let s = init({ prompts: PROMPTS.slice(0, 12), pool: ["Alpha", "Beta"] }, 5);
    const [a, b] = s.duels[0]!.authors;
    s = run(answer(s, a, 0, "Humaine").state, ev("player", "computer", b, { duel: 0 })).state;
    s = fillAll(s);
    const idx = s.queue[0]!;
    const voters = ids.slice(0, 5).filter((x) => !s.duels[idx]!.authors.includes(x));
    const hum = s.duels[idx]!.authors.indexOf(a) as 0 | 1;
    for (const v of voters) s = run(s, ev("player", "vote", v, { choice: hum })).state;
    expect(s.points[a]).toBe(1500);
    for (const v of voters) expect(s.points[v] ?? 0).toBe(0);
    expect(Object.values(g.scores!(s)).every((x) => x >= 0)).toBe(true);
  });
});

describe("uyw : anti-fuite de la vue", () => {
  it("écriture : un joueur ne voit que ses propres amorces/réponses, l'écran jamais les réponses", () => {
    let s = init();
    const [a, b] = s.duels[0]!.authors;
    s = answer(s, a, 0, "SECRET-A").state;
    expect(JSON.stringify(g.view(s, "display"))).not.toContain("SECRET-A");
    expect(JSON.stringify(g.view(s, "host"))).not.toContain("SECRET-A");
    expect(JSON.stringify(g.view(s, "player", b))).not.toContain("SECRET-A");
    expect(JSON.stringify(g.view(s, "player", a))).toContain("SECRET-A");
    const other = ids.slice(0, 4).find((x) => !s.duels[0]!.authors.includes(x))!;
    expect(tasksOf(s, other).every((t) => t.duel !== 0)).toBe(true);
  });
  it("vote : réponses anonymes, aucun auteur ni vote individuel", () => {
    const s = fillAll(init());
    const d = s.duels[s.queue[0]!]!;
    const voter = ids.find((x) => !d.authors.includes(x))!;
    const v = run(s, ev("player", "vote", voter, { choice: 0 })).state;
    for (const role of ["display", "host"] as const) {
      const json = JSON.stringify(g.view(v, role));
      expect(json).not.toContain('"authors"');
      expect(json).not.toContain('"reveal"');
      expect(json).toContain("votedIds");
    }
    const pv = g.view(v, "player", voter) as { answers: string[]; iVoted: boolean; myChoice: number };
    expect(pv.answers).toEqual(d.authors.map((a) => d.answers[a]));
    expect(pv.iVoted).toBe(true);
    expect(JSON.stringify(g.view(v, "player", d.authors[0]))).not.toContain('"myChoice":0');
    // l'identité d'un auteur ne figure pas dans la vue du vote (hors liste générale des participants)
    const other = JSON.stringify({ ...(g.view(v, "display") as object), players: undefined, votedIds: undefined, totals: undefined });
    for (const a of d.authors) expect(other).not.toContain(`"${a}"`);
  });
});

describe("uyw : vote et points", () => {
  const setup = (n = 5) => {
    const s = fillAll(init({}, n));
    const d = s.duels[s.queue[0]!]!;
    const vs = ids.slice(0, n).filter((x) => !d.authors.includes(x));
    return { s, d, vs };
  };
  const vote = (s: UywState, who: string, choice: unknown, now = 3000) => run(s, ev("player", "vote", who, { choice }), now);
  it("pas pour soi (auteurs exclus), un vote par joueur, choix valide uniquement", () => {
    const { s, d, vs } = setup();
    expect(vote(s, d.authors[0], 0).state).toBe(s);
    expect(vote(s, d.authors[1], 1).state).toBe(s);
    expect(vote(s, vs[0]!, 2).state).toBe(s);
    expect(vote(s, vs[0]!, "0").state).toBe(s);
    const one = vote(s, vs[0]!, 0).state;
    expect(vote(one, vs[0]!, 1).state.duels[s.queue[0]!]!.votes[vs[0]!]).toBe(0);
  });
  it("tous les votants ont voté → révélation immédiate avec points 1000 × part des votes", () => {
    const { s, d, vs } = setup();
    let x = s;
    x = vote(x, vs[0]!, 0).state; x = vote(x, vs[1]!, 0).state;
    expect(x.phase).toBe("vote");
    const r = vote(x, vs[2]!, 1);
    expect(r.state.phase).toBe("reveal");
    const rd = r.state.duels[s.queue[0]!]!;
    expect(rd.points).toEqual([667, 333]);
    expect(rd.bonus).toBe(false);
    expect(r.state.points[d.authors[0]]).toBe(667);
    expect(r.effects).toContainEqual({ type: "timer", id: "r0.0", endsAt: 3000 + REVEAL_MS });
    const view = g.view(r.state, "display") as { reveal: { playerId: string; votes: number; points: number }[] };
    expect(view.reveal.map((x) => x.playerId)).toEqual([...d.authors]);
    expect(view.reveal.map((x) => x.votes)).toEqual([2, 1]);
  });
  it("unanimité (au moins 2 votes) → bonus", () => {
    const { s, d, vs } = setup();
    let x = s;
    for (const v of vs) x = vote(x, v, 1).state;
    expect(x.phase).toBe("reveal");
    expect(x.duels[s.queue[0]!]!.points).toEqual([0, 1500]);
    expect(x.duels[s.queue[0]!]!.bonus).toBe(true);
    expect(x.points[d.authors[1]]).toBe(1500);
    expect(g.scores!(x)[d.authors[1]]).toBe(1500);
  });
  it("à 3 joueurs : un seul votant, pas de bonus ; égalité → points partagés", () => {
    const s = fillAll(init({}, 3));
    const d = s.duels[s.queue[0]!]!;
    const voter = ids.slice(0, 3).find((x) => !d.authors.includes(x))!;
    const r = vote(s, voter, 0).state;
    expect(r.duels[s.queue[0]!]!.points).toEqual([1000, 0]);
    const s5 = setup(5);
    let x = s5.s;
    x = vote(x, s5.vs[0]!, 0).state; x = vote(x, s5.vs[1]!, 1).state;
    x = run(x, ev("timer", "v0.0"), 99999).state; // le chrono clôt
    expect(x.duels[s5.s.queue[0]!]!.points).toEqual([500, 500]);
  });
  it("chrono sans vote : 0 point ; les timers périmés sont ignorés", () => {
    const { s } = setup();
    expect(run(s, ev("timer", "v0.1"), 9999).state).toBe(s);
    expect(run(s, ev("timer", "w0"), 9999).state).toBe(s);
    const r = run(s, ev("timer", "v0.0"), 3000 + VOTE_MS);
    expect(r.state.phase).toBe("reveal");
    expect(r.state.duels[s.queue[0]!]!.points).toEqual([0, 0]);
  });
});

describe("uyw : manches, hôte, reprise", () => {
  function playDuel(s: UywState): UywState {
    const idx = s.queue[s.pos]!;
    const d = s.duels[idx]!;
    for (const v of s.players.filter((p) => !d.authors.includes(p))) s = run(s, ev("player", "vote", v, { choice: 0 })).state;
    return s;
  }
  it("3 manches par défaut, une amorce différente à chaque duel, fin avec classement et scores", () => {
    let s = init({}, 4);
    const prompts = new Set<string>();
    let rounds = 0;
    while (!g.isFinished(s) && rounds < 10) {
      rounds++;
      s.duels.forEach((d) => prompts.add(d.prompt));
      s = fillAll(s);
      expect(s.phase).toBe("vote");
      while (s.phase === "vote") {
        s = playDuel(s);
        expect(s.phase === "reveal" || s.phase === "vote").toBe(true);
        s = run(s, ev("timer", `r${s.round}.${s.pos}`), 50000).state;
      }
      s = writing(s, 50000); // annonce de la manche suivante
    }
    expect(rounds).toBe(3);
    expect(prompts.size).toBe(12);
    expect(s.phase).toBe("done");
    expect(g.isFinished(s)).toBe(true);
    const view = g.view(s, "display") as { ranking: { playerId: string; points: number }[] };
    expect(view.ranking).toHaveLength(4);
    expect(view.ranking.map((r) => r.points)).toEqual([...view.ranking.map((r) => r.points)].sort((a, b) => b - a));
    expect(Object.values(g.scores!(s)).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
  it("rounds réglable (1 à 5), valeur invalide → 3", () => {
    expect(init({ rounds: 5 }).rounds).toBe(5);
    expect(init({ rounds: 99 }).rounds).toBe(3);
    const one = fillAll(init({ rounds: 1 }, 3));
    expect(one.phase).toBe("vote");
  });
  it("l'hôte peut passer l'écriture, le vote, la révélation, ou terminer", () => {
    let s = init();
    s = run(s, ev("host", "skip")).state; // les réponses manquantes viennent du pool
    expect(s.phase).toBe("vote");
    s = run(s, ev("host", "skip")).state;
    expect(s.phase).toBe("reveal");
    for (let k = 0; k < 2 * DUELS_PER_ROUND - 2; k++) s = run(s, ev("host", "skip")).state; // les 3 autres duels (vote + révélation)
    s = run(s, ev("host", "skip")).state;
    expect(s.phase).toBe("intro");
    expect(s.round).toBe(1);
    s = run(s, ev("host", "skip")).state;
    expect(s.phase).toBe("write");
    const e = run(s, ev("host", "end"));
    expect(e.state.finished).toBe(true);
    expect(e.effects).toContainEqual({ type: "cancelTimer", id: "w1" });
    expect(run(e.state, ev("host", "skip")).state).toBe(e.state);
  });
  it("reprise : minuteur réarmé selon la phase", () => {
    const s = init();
    expect(g.resume!(s, ctx(5000))).toEqual([{ type: "timer", id: "w0", endsAt: s.endsAt }]);
    const v = fillAll(s);
    expect(g.resume!(v, ctx(5000))).toEqual([{ type: "timer", id: "v0.0", endsAt: v.endsAt }]);
    const r = run(v, ev("host", "skip")).state;
    expect(g.resume!(r, ctx(5000))).toEqual([{ type: "timer", id: "r0.0", endsAt: r.endsAt }]);
    expect(g.resume!(run(r, ev("host", "end")).state, ctx(5000))).toEqual([]);
  });
});

describe("uyw : hôte qui joue", () => {
  it("l'hôte-joueur (rôle « host ») reçoit ses amorces", () => {
    const players = ["a", "b", "c"].map((id) => ({ playerId: id, pseudo: id, avatar: "x" }));
    const c = { now: 0, random: Math.random };
    const s = g.reduce(g.initialState(undefined, players, c), { from: "timer", name: "i0" }, c).state;
    expect((g.view(s, "host", "a") as { tasks?: unknown[] }).tasks?.length).toBeGreaterThan(0);
    expect((g.view(s, "display") as { tasks?: unknown[] }).tasks).toBeUndefined();
  });
});

describe("uyw : annonce de manche", () => {
  it("la partie commence par la présentation du jeu, chaque manche par une annonce, sans amorce, puis ouvre l'écriture", () => {
    const s = g.initialState({}, mk(4), ctx(1000));
    expect(s.phase).toBe("intro");
    expect(g.start!(s, ctx(1000))).toEqual([{ type: "timer", id: "i0", endsAt: 1000 + GAME_INTRO_MS }]);
    expect(g.view(s, "player", "a")).not.toHaveProperty("tasks");
    expect(run(s, ev("timer", "i0"), 6000).state).toMatchObject({ phase: "write", startedAt: 6000, endsAt: 66000 });
    expect(run(s, ev("host", "skip"), 2000).state.phase).toBe("write");
  });
});

describe("uyw : tout le monde joue", () => {
  it("chaque joueur a au moins une amorce à chaque manche, même à 12", () => {
    const players = Array.from({ length: 12 }, (_, i) => ({ playerId: `p${i}`, pseudo: `P${i}`, avatar: "x" }));
    const s = g.initialState({}, players, ctx(1000));
    expect(new Set(s.duels.flatMap((d) => d.authors)).size).toBe(12);
  });
});
