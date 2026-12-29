import { describe, expect, it } from "vitest";
import type { Ctx, GameEvent, Player } from "@canape/core";
import { cleanClue, distribution, norm, undercoverGame as g, type UcState } from "./index.js";

const players = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, pseudo: `P${i}`, avatar: "av:1" }));
let T = 0;
const ctx = (): Ctx => ({ now: ++T * 1000, random: () => 0.37 });
const make = (n: number) => g.initialState(undefined, players(n), ctx());
const run = (s: UcState, ev: Partial<GameEvent> & { name: string }) => g.reduce(s, { from: "player", ...ev } as GameEvent, ctx()).state;
const timer = (s: UcState) => g.reduce(s, { from: "timer", name: `s${s.step}` }, ctx()).state;
const roleOf = (s: UcState, r: string) => s.players.filter((p) => s.roles[p] === r);
const clueRound = (s: UcState) => { let x = s; for (let i = 0; i < s.order.length; i++) x = run(x, { playerId: x.order[x.turn]!, name: "clue", data: { text: `mot${i}` } }); return x; };
const readyAll = (s: UcState) => s.players.reduce((x, p) => run(x, { playerId: p, name: "ready" }), s);
const voteAll = (s: UcState, target: (p: string) => string) => s.alive.reduce((x, p) => run(x, { playerId: p, name: "vote", data: { target: target(p) } }), s);

const nz = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

describe("Undercover : règles", () => {
  it("répartition des rôles selon l'effectif", () => {
    for (const [n, uc, wh] of [[3, 1, 0], [5, 1, 0], [6, 1, 1], [8, 1, 1], [9, 2, 1], [12, 2, 1]] as const) {
      const s = make(n);
      expect([roleOf(s, "undercover").length, roleOf(s, "white").length, roleOf(s, "civil").length]).toEqual([uc, wh, n - uc - wh]);
      expect(distribution(n)).toEqual({ undercover: uc, white: wh });
    }
    expect([g.minPlayers, g.maxPlayers, g.hostPlays]).toEqual([3, 12, true]);
  });

  it("indice : un mot ou une expression (« chat noir »), pas un des mots secrets", () => {
    const w = { civil: "Café", undercover: "Thé" };
    expect(cleanClue("  chaud ", w)).toBe("chaud");
    expect(cleanClue("  chat   noir ", w)).toBe("chat noir");
    expect(cleanClue("CAFE", w)).toBeNull();
    expect(cleanClue("thé", w)).toBeNull();
    expect(cleanClue("x".repeat(25), w)).toBeNull();
    expect(norm("Éléphant!")).toBe("elephant");
  });

  it("tour complet : rôles → indices (ordre imposé) → discussion → vote → révélation", () => {
    let s = readyAll(make(5));
    expect(s.phase).toBe("clues");
    const wrong = s.players.find((p) => p !== s.order[0])!;
    expect(run(s, { playerId: wrong, name: "clue", data: { text: "non" } })).toBe(s); // pas son tour
    s = clueRound(s);
    expect(s.phase).toBe("discussion");
    s = timer(s);
    expect(s.phase).toBe("vote");
    const target = roleOf(s, "civil")[0]!;
    expect(run(s, { playerId: target, name: "vote", data: { target } })).toBe(s); // pas pour soi
    s = voteAll(s, (p) => (p === target ? roleOf(s, "civil")[1]! : target));
    expect(s.phase).toBe("reveal");
    expect(s.eliminated).toBe(target);
    expect(s.alive).not.toContain(target);
  });

  it("égalité : revote entre ex æquo, puis tirage", () => {
    let s = timer(clueRound(readyAll(make(4)))); // vote
    const [a, b, c, d] = s.players as [string, string, string, string];
    s = run(run(run(run(s, { playerId: a, name: "vote", data: { target: b } }), { playerId: b, name: "vote", data: { target: a } }), { playerId: c, name: "vote", data: { target: a } }), { playerId: d, name: "vote", data: { target: b } });
    expect(s.phase).toBe("vote");
    expect(s.revote?.sort()).toEqual([a, b].sort());
    expect(run(s, { playerId: c, name: "vote", data: { target: d } })).toBe(s); // hors ex æquo
    s = voteAll(s, (p) => (p === a ? b : a));
    expect(s.phase).toBe("reveal");
    expect([a, b]).toContain(s.eliminated);
  });

  it("les civils gagnent quand l'Undercover tombe ; points 100", () => {
    let s = timer(clueRound(readyAll(make(5))));
    const uc = roleOf(s, "undercover")[0]!;
    s = timer(voteAll(s, (p) => (p === uc ? roleOf(s, "civil")[0]! : uc)));
    expect([s.phase, s.winner, s.finished]).toEqual(["done", "civils", true]);
    expect(nz(g.scores!(s))).toEqual(Object.fromEntries(roleOf(s, "civil").map((p) => [p, 100])));
  });

  it("les infiltrés gagnent à égalité numérique ; points 150", () => {
    let s = timer(clueRound(readyAll(make(3)))); // 2 civils + 1 undercover
    const civ = roleOf(s, "civil")[0]!, other = roleOf(s, "civil")[1]!, uc = roleOf(s, "undercover")[0]!;
    s = timer(voteAll(s, (p) => (p === civ ? uc : civ)));
    expect(s.eliminated).toBe(civ);
    expect(s.winner).toBe("infiltres");
    expect(nz(g.scores!(s))).toEqual({ [uc]: 150 });
    expect(other).toBeTruthy();
  });

  it("Mr White éliminé devine le mot : il gagne seul ; sinon la partie continue", () => {
    const toGuess = () => {
      let s = timer(clueRound(readyAll(make(6))));
      const w = roleOf(s, "white")[0]!;
      s = voteAll(s, (p) => (p === w ? roleOf(s, "civil")[0]! : w));
      expect([s.phase, s.eliminated]).toEqual(["reveal", w]);
      s = timer(s);
      expect(s.phase).toBe("guess");
      return { s, w };
    };
    const a = toGuess();
    const won = run(a.s, { playerId: a.w, name: "guess", data: { text: a.s.words.civil.toUpperCase() } });
    expect([won.winner, won.finished]).toEqual(["white", true]);
    expect(nz(g.scores!(won))).toEqual({ [a.w]: 150 });
    const b = toGuess();
    expect(run(b.s, { playerId: "p-x", name: "guess", data: { text: "x" } })).toBe(b.s); // pas lui
    const lost = run(b.s, { playerId: b.w, name: "guess", data: { text: "zzz" } });
    expect(lost.phase).toBe("clues"); // nouveau tour
    expect(lost.round).toBe(1);
  });

  it("minuteur périmé ignoré, partie finie figée, hôte peut terminer", () => {
    const s = make(4);
    expect(g.reduce(s, { from: "timer", name: "s999" }, ctx()).state).toBe(s);
    const end = g.reduce(s, { from: "host", name: "end" }, ctx()).state;
    expect(end.finished).toBe(true);
    expect(g.reduce(end, { from: "host", name: "skip" }, ctx()).state).toBe(end);
    expect(g.resume!(s, ctx())).toEqual([{ type: "timer", id: `s${s.step}`, endsAt: s.endsAt }]);
  });
});

describe("Undercover : confidentialité", () => {
  it("la TV et les autres joueurs ne voient jamais mots ni rôles avant la fin", () => {
    let s = readyAll(make(6));
    const secrets = (st: UcState) => [st.words.civil, st.words.undercover];
    const check = (st: UcState) => {
      if (st.phase === "done") return;
      const tv = JSON.stringify(g.view(st, "display"));
      const eliminatedWord = st.eliminated ? [st.roles[st.eliminated] === "civil" ? st.words.civil : st.words.undercover] : [];
      for (const w of secrets(st)) if (!eliminatedWord.includes(w)) expect(tv).not.toContain(w);
      if (!st.eliminated) expect(tv).not.toMatch(/"(undercover|white|civil)"/);
      expect(tv).not.toContain('"votes"');
      for (const p of st.players) {
        const mine = g.view(st, "player", p) as { me: { role: string; word: string | null } };
        expect(mine.me.role).toBe(st.roles[p] === "white" ? "white" : "civil"); // l'Undercover se croit civil
        const other = st.players.find((q) => q !== p && st.roles[q] !== st.roles[p] && !st.eliminated)!;
        if (other) expect(JSON.stringify({ ...mine, me: undefined })).not.toContain(`"${other}":"${st.roles[other]}"`);
      }
    };
    check(s);
    s = clueRound(s); check(s);
    s = timer(s); check(s);
    s = voteAll(s, (p) => (p === "p0" ? "p1" : "p0")); check(s);
    s = timer(s); check(s);
    const done = g.reduce(s, { from: "host", name: "end" }, ctx()).state;
    expect(JSON.stringify(g.view(done, "display"))).toContain(done.words.civil);
  });
});
