import { aliveIds, type WwState } from "../state.js";
import type { RoleId } from "../types.js";
import type { RoleDef } from "./def.js";

/** Sorcière (2 potions) et ses variantes (1 seule potion). Une seule potion par nuit ; la mort outrepasse Garde et Chaperon. */
export function makeWitch(id: RoleId, life: boolean, death: boolean, variantOf?: RoleId): RoleDef {
  return {
    id, camp: "village", step: "witch", ...(variantOf ? { variantOf } : {}),
    setup: (d, pid) => { d.potions[pid] = { life, death }; },
    canAct: (d, pid) => !!d.potions[pid] && (d.potions[pid]!.life || d.potions[pid]!.death),
    prompt(d, pid) {
      const p = d.potions[pid]!;
      return { kind: "potions", victim: d.night.victim, life: p.life && d.night.victim !== null, death: p.death, single: life && !death ? "life" : death && !life ? "death" : null };
    },
    act(d, pid, data) {
      const p = d.potions[pid]!;
      const { choice, targets } = (data ?? {}) as { choice?: unknown; targets?: unknown };
      if (choice === "none") return true;
      if (choice === "life") {
        if (!p.life || d.night.victim === null) return false;
        p.life = false;
        d.night.saves.push(d.night.victim);
        return true;
      }
      if (choice === "death") {
        const t = Array.isArray(targets) && targets.length === 1 ? targets[0] : null;
        if (!p.death || typeof t !== "string" || t === pid || !aliveIds(d).includes(t)) return false;
        p.death = false;
        d.night.attacks.push({ who: t, by: "other" });
        return true;
      }
      return false;
    },
  };
}
export const witch = makeWitch("witch", true, true);
