import type { Ctx } from "@canape/core";
import type { NightStep, RoleId } from "../types.js";
import type { WwState } from "../state.js";
import type { RoleDef } from "./def.js";
import { auraSeer } from "./aura-seer.js";
import { chattySeer } from "./chatty-seer.js";
import { cupid } from "./cupid.js";
import { guard, guardEnd } from "./guard.js";
import { healer } from "./healer.js";
import { hunter } from "./hunter.js";
import { littleGirl } from "./little-girl.js";
import { poisoner } from "./poisoner.js";
import { blueHood, pinkHood, redHood } from "./red-hood.js";
import { seer } from "./seer.js";
import { villager } from "./villager.js";
import { witch } from "./witch.js";
import { wolf, wolvesEnd } from "./wolf.js";

/** Registre des rôles disponibles. Un rôle des lots B/C s'ajoute ici (et dans STEP_END s'il clôt une étape), sans toucher au noyau. */
export const ROLES: Partial<Record<RoleId, RoleDef>> = Object.fromEntries(
  [villager, wolf, seer, chattySeer, auraSeer, witch, healer, poisoner, littleGirl, hunter, guard, cupid, redHood, blueHood, pinkHood].map((r) => [r.id, r]),
);

export const roleDef = (id: RoleId): RoleDef | undefined => ROLES[id];

/** Ce qui se résout à la fin d'une étape de nuit (appelé même sans porteur du rôle). */
export const STEP_END: Partial<Record<NightStep, (d: WwState, ctx: Ctx) => void>> = { guard: guardEnd, wolves: wolvesEnd };
