import { campOf } from "../camps.js";
import { aliveIds, pickTargets, type WwState } from "../state.js";
import type { RoleDef } from "./def.js";

const targets = (d: WwState) => aliveIds(d).filter((p) => campOf(d.roles[p]!) !== "wolves");

/** Vote commun des loups ; chaque loup peut changer sa cible tant que l'étape dure. */
export const wolf: RoleDef = {
  id: "wolf", camp: "wolves", step: "wolves", revote: true,
  prompt: (d) => ({ kind: "pick", id: "wolves", count: 1, candidates: targets(d), optional: false }),
  act(d, pid, data) {
    const t = pickTargets(data, targets(d), 1, false);
    if (!t) return false;
    d.night.wolfVotes[pid] = t[0]!;
    return true;
  },
};

/** Fin de l'étape des loups : la cible la plus votée (égalité = tirage), personne si aucun vote. */
export function wolvesEnd(d: WwState, ctx: { random: () => number }): void {
  const tally: Record<string, number> = {};
  for (const [w, t] of Object.entries(d.night.wolfVotes)) if (campOf(d.roles[w]!) === "wolves" && !d.dead.includes(w)) tally[t] = (tally[t] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(tally));
  const tied = Object.keys(tally).filter((p) => tally[p] === max);
  if (!tied.length) return;
  const victim = tied[Math.min(tied.length - 1, Math.floor(ctx.random() * tied.length))]!;
  d.night.victim = victim;
  d.night.attacks.push({ who: victim, by: "wolves" });
}
