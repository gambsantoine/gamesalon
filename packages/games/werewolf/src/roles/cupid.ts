import { aliveIds, pickTargets } from "../state.js";
import type { RoleDef } from "./def.js";

/** Nuit 1 : lie deux joueurs (lui-même possible). Les amoureux se découvrent aussitôt et ont un chat privé. */
export const cupid: RoleDef = {
  id: "cupid", camp: "village", step: "cupid", seesLovers: true,
  canAct: (d) => d.day === 1 && d.lovers === null,
  prompt: (d) => ({ kind: "pick", id: "cupid", count: 2, candidates: aliveIds(d), optional: false }),
  act(d, pid, data) {
    const t = pickTargets(data, aliveIds(d), 2, false);
    if (!t) return false;
    const [a, b] = t as [string, string];
    d.lovers = [a, b];
    (d.infos[a] ??= []).push({ key: "ww.info.lover", args: { player: b } });
    (d.infos[b] ??= []).push({ key: "ww.info.lover", args: { player: a } });
    (d.infos[pid] ??= []).push({ key: "ww.info.cupid", args: { a, b } });
    return true;
  },
};
