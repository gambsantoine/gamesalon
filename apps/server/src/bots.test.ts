import { describe, expect, it } from "vitest";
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
});
