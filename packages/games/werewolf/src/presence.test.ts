import { describe, expect, it } from "vitest";
import { werewolfGame as g } from "./index.js";
import type { WwState } from "./state.js";
import { as, ctx, fire, make, pv, start, step, toPhase, toStep, tv, vote } from "./test-utils.js";

const away = (s: WwState, ids: string[]) => g.reduce(s, { from: "timer", name: "presence", data: { away: ids } }, ctx()).state;
const base = () => make(["wolf", "villager", "villager", "villager", "villager"]);

describe("Loup-Garou : joueurs hors-ligne", () => {
  it("la vue publique marque le siège absent", () => {
    const s = away(base(), ["p3"]);
    expect(tv(s).seats.find((x) => x.playerId === "p3")?.away).toBe(true);
    expect(tv(s).seats.find((x) => x.playerId === "p1")?.away).toBeUndefined();
  });

  it("un absent est « prêt » : la distribution part quand les présents le sont", () => {
    let s = away(base(), ["p4"]);
    for (const p of ["p0", "p1", "p2"]) s = as(s, p, "ready");
    expect(s.phase).toBe("deal");
    s = as(s, "p3", "ready");
    expect(s.phase).toBe("night");
  });

  it("devenir absent à la distribution débloque aussitôt", () => {
    let s = base();
    for (const p of ["p0", "p1", "p2", "p3"]) s = as(s, p, "ready");
    expect(away(s, ["p4"]).phase).toBe("night");
  });

  it("loup absent : son étape est passée sans attendre, durée inchangée", () => {
    let s = start(base());
    s = toStep(away(s, ["p0"]), "wolves");
    expect(s.due).toBe(s.minAt); // comme une étape sans acteur
    expect(s.endsAt).toBeGreaterThan(s.minAt); // la durée affichée ne bouge pas
    const seq = s.seq;
    s = fire(s); // « se rendort », puis l'étape suivante
    s = fire(s);
    expect(s.seq).not.toBe(seq);
    expect(s.dead).toEqual([]);
  });

  it("absent en cours d'étape après que les autres ont joué : étape close à minAt, pas à endsAt", () => {
    let s = toStep(start(base()), "wolves");
    expect(s.due).toBe(s.endsAt);
    s = away(s, ["p0"]);
    expect(s.due).toBe(s.minAt);
  });

  it("l'absent qui revient pendant son étape peut agir", () => {
    let s = toStep(away(start(base()), ["p0"]), "wolves");
    expect(s.due).toBe(s.minAt);
    s = away(s, []);
    expect(s.due).toBe(s.endsAt);
    s = as(s, "p0", "act", { id: "wolves", targets: ["p1"] });
    expect(s.night.done).toContain("p0");
  });

  it("le vote du jour se clôt quand tous les présents ont voté", () => {
    let s = toPhase(start(base()), "vote");
    s = away(s, ["p4"]);
    s = vote(s, ["p0", "p1", "p2"], "p3");
    expect(s.phase).toBe("vote");
    s = vote(s, ["p3"], "p2");
    expect(s.phase).not.toBe("vote");
  });

  it("devenir absent quand tous les autres ont déjà voté clôt le vote", () => {
    let s = toPhase(start(base()), "vote");
    s = vote(s, ["p0", "p1", "p2", "p3"], "p4");
    expect(s.phase).toBe("vote");
    expect(away(s, ["p4"]).phase).not.toBe("vote");
  });

  it("tout le monde absent (coupure générale) : ignoré", () => {
    const s = away(base(), base().players);
    expect(s.away).toEqual([]);
    expect(s.phase).toBe("deal");
  });

  it("l'absent qui revient est de nouveau attendu à la distribution", () => {
    let s = away(base(), ["p4"]);
    s = away(s, []);
    for (const p of ["p0", "p1", "p2", "p3"]) s = as(s, p, "ready");
    expect(s.phase).toBe("deal");
    expect(pv(s, "p4").me?.prompt).toEqual({ kind: "ready" });
  });
});
