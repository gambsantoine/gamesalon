import { aliveIds, pickTargets, type WwState } from "../state.js";
import type { RoleDef } from "./def.js";

const cands = (d: WwState) => aliveIds(d).filter((p) => p !== d.guardLast);

/** Protège un joueur (lui-même compris), jamais deux nuits de suite le même. Personne = passe. */
export const guard: RoleDef = {
  id: "guard", camp: "village", step: "guard",
  prompt: (d) => ({ kind: "pick", id: "guard", count: 1, candidates: cands(d), optional: true }),
  act(d, _pid, data) {
    const t = pickTargets(data, cands(d), 1, true);
    if (!t) return false;
    if (t[0]) { d.night.guard = t[0]; d.night.saves.push(t[0]); }
    return true;
  },
};

/** Fin de l'étape : on retient la dernière protection (rien protégé = plus d'interdit). */
export const guardEnd = (d: WwState): void => { d.guardLast = d.night.guard; };
