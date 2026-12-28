import type { Camp, NightStep, RoleId } from "./types.js";

const WOLVES: RoleId[] = ["wolf", "black-wolf", "chatty-wolf", "letter-wolf"];
const SOLOS: RoleId[] = ["white-wolf", "mercenary", "tricky-dwarf", "sick-rat"];
/** Aura « obscure » de la Voyante d'Aura : rôles capables de tuer (tous les autres sont « clairs »). */
const DARK: RoleId[] = [...WOLVES, "white-wolf", "tricky-dwarf", "witch", "poisoner", "hunter", "pyromancer"];

/** Rôles qui appellent chaque étape de nuit ; une étape n'existe dans une partie que si l'un d'eux est dans la composition de départ (les loups : toujours). */
export const STEP_ROLES: Record<NightStep, RoleId[] | "always"> = {
  heir: ["heir", "pillager"], cupid: ["cupid"], "sick-rat": ["sick-rat"], "tricky-dwarf": ["tricky-dwarf"], guard: ["guard"],
  seer: ["seer", "chatty-seer", "aura-seer"], pyromancer: ["pyromancer"], wolves: "always", witch: ["witch", "healer", "poisoner"],
  "white-wolf": ["white-wolf"], necromancer: ["necromancer"],
};

export const campOf = (role: RoleId): Camp => (WOLVES.includes(role) ? "wolves" : SOLOS.includes(role) ? "solo" : "village");
export const auraOf = (role: RoleId): "light" | "dark" => (DARK.includes(role) ? "dark" : "light");
