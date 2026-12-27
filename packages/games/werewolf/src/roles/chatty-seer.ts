import { makeSeer, } from "./seer.js";

/** Comme la Voyante, mais le rôle vu est annoncé à tous à l'aube (sans dire qui l'a vu ni de qui il s'agit). */
export const chattySeer = makeSeer("chatty-seer", (role, player) => ({
  info: { key: "ww.info.seer", args: { player, role } },
  announce: { key: "ww.log.chattySeer", args: { role } },
}), "seer");
