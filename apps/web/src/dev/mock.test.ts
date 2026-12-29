import { describe, expect, it } from "vitest";
import { CHOICE_TEXT_MAX, QUESTION_TEXT_MAX } from "@canape/game-quiz";
import { PSEUDO_MAX } from "@canape/core";
import { SCENARIOS, ROLES, TEXT_MODES, buildMock, pickQuestion } from "./mock";

describe("données simulées de /dev", () => {
  it("même graine = même écran ; graine différente = autre contenu", () => {
    const a = buildMock("quiz-question", "tv", 42, "normal", 1_000);
    const b = buildMock("quiz-question", "tv", 42, "normal", 1_000);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const texts = new Set(Array.from({ length: 30 }, (_, i) => pickQuestion(i + 1, "normal").q.text));
    expect(texts.size).toBeGreaterThan(15);
  });
  it("tous les scénarios × rôles × textes produisent une vue cohérente", () => {
    for (const s of SCENARIOS) for (const r of ROLES) for (const t of TEXT_MODES) {
      const { view } = buildMock(s.id, r.id, 7, t.id, 5_000);
      expect(view.players.length).toBeGreaterThanOrEqual(2);
      expect(view.players.every((p) => p.pseudo.length <= PSEUDO_MAX)).toBe(true);
      if (r.id !== "tv") expect(view.players.some((p) => p.playerId === view.you.playerId)).toBe(true);
      if (s.id.startsWith("quiz")) expect(view.game?.id).toBe("quiz");
      if (s.id.startsWith("blind")) expect(view.game?.id).toBe("blindtest");
      if (s.id.startsWith("who-")) expect(view.game?.id).toBe("whoismost");
      if (s.id.startsWith("uyw-")) expect(view.game?.id).toBe("uyw");
      if (s.id.startsWith("uc-")) expect(view.game?.id).toBe("undercover");
      if (s.id.startsWith("ww-") && !s.id.startsWith("ww-pick-")) expect(view.game?.id).toBe("werewolf");
    }
  });
  it("les textes extrêmes restent dans les limites de l'éditeur (140 / 30 caractères)", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { q } = pickQuestion(seed, "max");
      expect(q.text.length).toBeLessThanOrEqual(QUESTION_TEXT_MAX);
      for (const c of q.choices) expect((c.text ?? "").length).toBeLessThanOrEqual(CHOICE_TEXT_MAX);
    }
  });
  it("Undercover : la TV ne reçoit jamais de mot secret avant la révélation", () => {
    for (const sc of ["uc-roles", "uc-clues", "uc-discussion", "uc-vote"] as const) {
      const g = buildMock(sc, "tv", 3, "normal").view.game?.view as { me?: unknown; eliminated: unknown };
      expect(g.me).toBeUndefined();
      expect(g.eliminated).toBeNull();
    }
  });
  it("la bonne réponse n'est jamais envoyée avant la révélation", () => {
    for (const sc of ["quiz-question", "quiz-answered", "blind-listen"] as const) {
      const g = buildMock(sc, "player", 3, "normal").view.game?.view as { question: { correct?: number[] } };
      expect(g.question.correct).toBeUndefined();
    }
  });
});
