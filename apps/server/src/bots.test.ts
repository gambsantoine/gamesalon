import { describe, expect, it } from "vitest";
import { werewolfGame as ww, type WwState } from "@canape/game-werewolf";
import { botMove } from "./bots.js";

describe("botMove", () => {
  it("répond au quiz une seule fois, dans les choix", () => {
    const v = { phase: "question", iAnswered: false, question: { choiceCount: 4 } };
    expect(botMove("quiz", v, "b", () => 0.99)).toEqual({ name: "answer", data: { choices: [3] } });
    expect(botMove("quiz", { ...v, iAnswered: true }, "b")).toBeNull();
    expect(botMove("quiz", { ...v, phase: "reveal" }, "b")).toBeNull();
  });
  it("ne vote jamais pour lui-même (Undercover et Grand Vote)", () => {
    const uc = { phase: "vote", me: { alive: true }, iVoted: false, alive: ["b", "x"], candidates: null };
    expect(botMove("undercover", uc, "b")).toEqual({ name: "vote", data: { target: "x" } });
    const wm = { phase: "vote", iVoted: false, candidates: ["b", "x"], selfVote: false };
    expect(botMove("whoismost", wm, "b")).toEqual({ name: "vote", data: { target: "x" } });
  });
  it("Undercover : prêt, puis indice à son tour", () => {
    expect(botMove("undercover", { phase: "roles", me: {}, iReady: false }, "b")).toEqual({ name: "ready" });
    expect(botMove("undercover", { phase: "clues", me: {}, myTurn: true }, "b")?.name).toBe("clue");
    expect(botMove("undercover", { phase: "clues", me: {}, myTurn: false }, "b")).toBeNull();
  });
  it("Use Your Words : écrit une fois (80 car. max), vote pour une carte qui n'est pas la sienne", () => {
    const w = botMove("uyw", { phase: "action", iAnswered: false, game: { maxAnswer: 10 } }, "b");
    expect(w?.name).toBe("answer");
    expect((w!.data as { text: string }).text.length).toBeLessThanOrEqual(10);
    expect(botMove("uyw", { phase: "action", iAnswered: true }, "b")).toBeNull();
    const vote = { phase: "vote", iVoted: false, mine: ["c0"], cards: [{ id: "c0" }, { id: "c1" }] };
    expect(botMove("uyw", vote, "b")).toEqual({ name: "vote", data: { card: "c1" } });
    expect(botMove("uyw", { ...vote, iVoted: true }, "b")).toBeNull();
  });
  it("Loup-Garou : 5, 6 et 8 bots jouent une partie complète jusqu'à la fin, sans blocage (plusieurs graines)", () => {
    for (const [seed, count] of [1, 2, 3, 4, 5, 6, 7, 8].flatMap((s) => [5, 6, 8].map((c) => [s, c] as const))) {
      let x = seed * 7919;
      const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
      let now = 1000;
      const ctx = () => ({ now, random: rnd });
      const ids = Array.from({ length: count }, (_, i) => `b${i}`);
      let s = ww.initialState(undefined as never, ids.map((playerId) => ({ playerId, pseudo: playerId, avatar: "a" })), ctx()) as WwState;
      let moves = 0;
      for (let i = 0; i < 20000 && !ww.isFinished(s); i++) {
        let moved = false;
        for (const id of ids) {
          const m = botMove("werewolf", ww.view(s, "player", id) as Record<string, unknown>, id, rnd);
          if (!m) continue;
          const r = ww.reduce(s, { from: "player", playerId: id, name: m.name, data: m.data }, ctx());
          if (r.state !== s) { s = r.state; moved = true; moves++; }
        }
        now += 2000;
        if (!moved) { // plus rien à jouer : l'échéance du minuteur arrive
          const t = ww.resume!(s, ctx())[0];
          if (t?.type === "timer") { now = Math.max(now, t.endsAt); s = ww.reduce(s, { from: "timer", name: t.id }, ctx()).state; }
        }
      }
      expect(ww.isFinished(s), `graine ${seed}, ${count} joueurs`).toBe(true);
      expect(moves).toBeGreaterThan(count);
      expect((ww.view(s, "display") as { phase: string }).phase).toBe("done");
    }
  });
});

describe("bots : passer son tour au Loup-Garou", () => {
  const v = { me: { prompt: { kind: "pick", id: "seer", count: 1, candidates: ["a", "b"] } } };
  it("passe parfois son tour (jamais pour les loups), sinon agit", () => {
    expect(botMove("werewolf", v, "x", () => 0.1)).toEqual({ name: "skip" });
    expect(botMove("werewolf", v, "x", () => 0.5)?.name).toBe("act");
    expect(botMove("werewolf", { me: { prompt: { ...v.me.prompt, id: "wolves" } } }, "x", () => 0.1)?.name).toBe("act");
  });
});
