import { aliveIds, pickTargets, type Line, type WwState } from "../state.js";
import type { RoleId } from "../types.js";
import type { RoleDef } from "./def.js";

/** Voyante et ses variantes : seul ce que l'on apprend diffère. */
export function makeSeer(id: RoleId, learn: (role: RoleId, target: string) => { info: Line; announce?: Line }, variantOf?: RoleId): RoleDef {
  const cands = (d: WwState, pid: string) => aliveIds(d).filter((p) => p !== pid);
  return {
    id, camp: "village", step: "seer", ...(variantOf ? { variantOf } : {}),
    prompt: (d, pid) => ({ kind: "pick", id: "seer", count: 1, candidates: cands(d, pid), optional: false }),
    act(d, pid, data) {
      const t = pickTargets(data, cands(d, pid), 1, false);
      if (!t) return false;
      const { info, announce } = learn(d.roles[t[0]!]!, t[0]!);
      (d.infos[pid] ??= []).push(info);
      if (announce) d.night.announce.push(announce);
      return true;
    },
  };
}

export const seer = makeSeer("seer", (role, player) => ({ info: { key: "ww.info.seer", args: { player, role } } }));
