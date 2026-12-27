import { auraOf } from "../camps.js";
import { makeSeer } from "./seer.js";

/** Voit l'aura (claire ou obscure) au lieu du rôle : obscur = rôle capable de tuer. */
export const auraSeer = makeSeer("aura-seer", (role, player) => ({ info: { key: "ww.info.aura", args: { player, aura: auraOf(role) } } }), "seer");
