import { describe, expect, it } from "vitest";
import type { Ctx, GameEvent, Player } from "@salon/core";
import { cleanAnswer, MAX_ANSWER, PROMPTS, REVEAL_MS, VOTE_MS, uywGame as g, type UywState } from "./index.js";

const ids = ["a", "b", "c", "d", "e"];
const mk = (n: number): Player[] => ids.slice(0, n).map((id) => ({ playerId: id, pseudo: id.toUpperCase(), avatar: "x" }));
let seq = 0.37;
const ctx = (now: number): Ctx => ({ now, random: () => (seq = (seq * 9301 + 0.49297) % 1) });
const init = (cfg: object = {}, n = 4) => g.initialState({ ...cfg }, mk(n), ctx(1000));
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
  it("chaque joueur reçoit 2 amorces, chaque amorce est donnée à 2 joueurs", () => {
    for (const n of [3, 4, 5]) {
      const s = init({}, n);
      expect(s.duels).toHaveLength(n);
      for (const p of ids.slice(0, n)) expect(tasksOf(s, p)).toHaveLength(2);
      for (const d of s.duels) expect(new Set(d.authors).size).toBe(2);
      expect(new Set(s.duels.map((d) => d.prompt)).size).toBe(n);
    }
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
  it("tout le monde a écrit → passage immédiat au vote ; sinon le chrono ferme l'écriture", () => {
    let s = init();
    const all = fillAll(s);
    expect(all.phase).toBe("vote");
    s = answer(s, s.duels[0]!.authors[0], 0, "seule").state;
    expect(s.phase).toBe("write");
    const t = run(s, ev("timer", "w0"), 61000);
    expect(t.state.round).toBe(1); // aucun duel complet : manche suivante (3 manches par défaut)
  });
  it("duels incomplets exclus du vote ; aucun duel complet → manche suivante", () => {
    const s = init({ rounds: 2 });
    const t = run(s, ev("timer", "w0"), 61000);
    expect(t.state.phase).toBe("write");
    expect(t.state.round).toBe(1);
    expect(t.effects).toContainEqual({ type: "timer", id: "w1", endsAt: 61000 + 60000 });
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
    s = answer(s, s.duels[0]!.authors[0], 0, "a").state;
    s = answer(s, s.duels[0]!.authors[1], 0, "b").state;
    s = run(s, ev("host", "skip")).state;
    expect(s.phase).toBe("vote");
    s = run(s, ev("host", "skip")).state;
    expect(s.phase).toBe("reveal");
    s = run(s, ev("host", "skip")).state;
    expect(s.phase).toBe("write");
    expect(s.round).toBe(1);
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
