import type { Camp, RoleId } from "./types.js";

const WOLVES: RoleId[] = ["wolf", "black-wolf", "chatty-wolf", "letter-wolf"];
const SOLOS: RoleId[] = ["white-wolf", "mercenary", "tricky-dwarf", "sick-rat"];
/** Aura « obscure » de la Voyante d'Aura : rôles capables de tuer (tous les autres sont « clairs »). */
const DARK: RoleId[] = [...WOLVES, "white-wolf", "tricky-dwarf", "witch", "poisoner", "hunter", "pyromancer"];

export const campOf = (role: RoleId): Camp => (WOLVES.includes(role) ? "wolves" : SOLOS.includes(role) ? "solo" : "village");
export const auraOf = (role: RoleId): "light" | "dark" => (DARK.includes(role) ? "dark" : "light");
