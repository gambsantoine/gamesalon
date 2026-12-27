import { isAlive, type WwState } from "../state.js";
import type { RoleId } from "../types.js";
import type { RoleDef } from "./def.js";

const anyAlive = (d: WwState, role: RoleId) => d.players.some((p) => d.roles[p] === role && isAlive(d, p));

/** Immunisé contre les loups (ni tué ni infecté) tant que la condition de protection tient. */
export const redHood: RoleDef = {
  id: "red-hood", camp: "village",
  autoAdd: (c) => ((c.hunter ?? 0) >= 1 ? {} : { hunter: 1 }),
  immuneToWolves: (d) => anyAlive(d, "hunter"),
};
export const blueHood: RoleDef = {
  id: "blue-hood", camp: "village", variantOf: "red-hood",
  autoAdd: () => ({ villager: 2 }),
  immuneToWolves: (d) => anyAlive(d, "villager"),
};
export const pinkHood: RoleDef = {
  id: "pink-hood", camp: "village", variantOf: "red-hood",
  autoAdd: (c) => ((c.cupid ?? 0) >= 1 ? {} : { cupid: 1 }),
  immuneToWolves: (d) => !!d.lovers && d.lovers.every((p) => isAlive(d, p)),
};
