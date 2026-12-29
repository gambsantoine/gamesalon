import type { Camp, RoleId } from "@canape/game-werewolf";
import { ROLE_META, isRoleAvailable } from "./roles";

/** Groupes de l'assistant de l'hôte (noms, descriptions et disponibilité : `ww/roles.ts`). */
export const PICK_GROUPS: { id: string; title: string; camp: Camp | "variant"; roles: RoleId[] }[] = [
  { id: "wolves", title: "Loups-Garous", camp: "wolves", roles: ["wolf", "black-wolf", "chatty-wolf"] },
  { id: "solo", title: "Solitaires", camp: "solo", roles: ["white-wolf", "mercenary", "tricky-dwarf", "sick-rat"] },
  { id: "village", title: "Villageois", camp: "village", roles: ["villager", "seer", "witch", "little-girl", "hunter", "guard", "cupid", "mentalist", "necromancer", "gravedigger", "dictator", "red-hood", "pyromancer", "heir"] },
  { id: "variants", title: "Variantes de rôles", camp: "variant", roles: ["letter-wolf", "chatty-seer", "aura-seer", "healer", "poisoner", "blue-hood", "pink-hood", "wolf-hood", "pillager"] },
];

export const roleName = (r: RoleId) => ROLE_META[r].name;
/** Couleur du camp (le Chaperon Loup a l'anneau des loups, comme la maquette). */
export const roleCamp = (r: RoleId): Camp => (r === "wolf-hood" ? "wolves" : ROLE_META[r].camp);
/** Jouable par le moteur ? Sinon « Bientôt ». */
export const roleReady = isRoleAvailable;

export const CAMP_NAME: Record<Camp, string> = { wolves: "Loups", village: "Village", solo: "Solitaire" };

export const ROLE_DESC = Object.fromEntries(Object.values(ROLE_META).map((m) => [m.id, m.desc])) as Record<RoleId, string>;
