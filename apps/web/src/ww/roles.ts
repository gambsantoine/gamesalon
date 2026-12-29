import { ROLE_LABELS, VARIANT_OF, campOf, roleDef, type Camp, type RoleId } from "@canape/game-werewolf";

/** Métadonnées d'affichage d'un rôle (assistant, cartes, télé, téléphone). Ne dit jamais comment le rôle est tiré. */
export interface RoleMeta { id: RoleId; camp: Camp; name: string; desc: string; icon: string; variantOf?: RoleId; available: boolean }

const DESC: Record<RoleId, string> = {
  wolf: "Chaque nuit, les loups choisissent ensemble une victime à dévorer. Le jour, il se fait passer pour un villageois.",
  "black-wolf": "Loup qui peut, une fois dans la partie, infecter la victime des loups : elle garde son rôle mais devient loup.",
  "chatty-wolf": "Loup qui doit placer un mot imposé dans la discussion avant le soir, sous peine de mourir.",
  "letter-wolf": "Loup qui ne doit surtout pas prononcer la lettre interdite du jour, sous peine de mourir.",
  "white-wolf": "Loup solitaire : une nuit sur deux, il peut tuer un joueur, même un autre loup. Il gagne seul.",
  mercenary: "Une cible lui est annoncée le premier jour. Si le village l'élimine au premier vote, il gagne seul ; sinon il devient villageois.",
  "tricky-dwarf": "Chaque nuit, il tente de deviner le rôle d'un joueur : juste, la cible meurt ; faux, elle peut le démasquer.",
  "sick-rat": "Chaque nuit, il contamine deux joueurs. Il gagne seul quand tous les survivants sont contaminés.",
  villager: "Aucun pouvoir : il observe, débat et vote pour démasquer les loups.",
  seer: "Chaque nuit, elle découvre le rôle exact d'un joueur de son choix.",
  witch: "Une potion de vie pour sauver la victime des loups, une potion de mort pour tuer un joueur. Une seule potion par nuit.",
  "little-girl": "La nuit, elle lit les messages des loups, mais sous des pseudos anonymes.",
  hunter: "À sa mort, il tire sur un joueur de son choix, qui meurt à son tour.",
  guard: "Chaque nuit, il protège un joueur (lui-même compris), jamais deux nuits de suite le même.",
  cupid: "La première nuit, il lie deux joueurs par l'amour : si l'un meurt, l'autre meurt de chagrin.",
  mentalist: "Peu avant la fin du vote, il apprend si le vote en cours vise un loup ou non.",
  necromancer: "Il lit et écrit dans le chat des morts pendant la nuit.",
  gravedigger: "À sa mort, il désigne un joueur : deux noms sont annoncés, le sien et un du camp opposé.",
  dictator: "Une fois, il tente un coup d'État : s'il exécute un loup, il devient Maire ; sinon il meurt.",
  "red-hood": "Immunisé contre les loups tant que le Chasseur est en vie.",
  pyromancer: "Il arrose des joueurs de nuit en nuit, puis déclenche l'explosion. Il doit être vivant au matin.",
  heir: "Il désigne un testateur et hérite de ses pouvoirs non consommés à sa mort.",
  "blue-hood": "Immunisé contre les loups tant qu'un Simple Villageois est en vie.",
  "pink-hood": "Immunisé contre les loups tant que les deux amoureux sont en vie.",
  "wolf-hood": "Immunisé contre les loups tant que le Loup Noir est en vie.",
  pillager: "Il reçoit le rôle de la première personne morte, et ce rôle est annoncé à tous.",
  healer: "Sorcière réduite à la potion de vie : elle peut sauver la victime des loups.",
  poisoner: "Sorcière réduite à la potion de mort : elle peut tuer un joueur.",
  "chatty-seer": "Voyante dont le rôle observé est annoncé à tous à l'aube (sans dire de qui il s'agit).",
  "aura-seer": "Voyante qui voit l'aura d'un joueur : claire ou obscure (obscure = peut tuer).",
};

export const ROLE_META = Object.fromEntries(
  (Object.keys(DESC) as RoleId[]).map((id): [RoleId, RoleMeta] => [id, {
    id, camp: campOf(id), name: ROLE_LABELS[id], desc: DESC[id], icon: `/ww/roles/${id}.svg`,
    ...(VARIANT_OF[id] ? { variantOf: VARIANT_OF[id] } : {}), available: isRoleAvailable(id),
  }]),
) as Record<RoleId, RoleMeta>;

/** Rôle jouable (présent dans le registre du moteur) ou « Bientôt ». */
export function isRoleAvailable(id: RoleId): boolean { return !!roleDef(id); }

/** Groupes d'affichage : rôles de base dans l'ordre ; leurs variantes viennent avec `variantsOf`. */
export const ROLE_GROUPS: { id: Camp; label: string; roles: RoleId[] }[] = [
  { id: "wolves", label: "Loups", roles: ["wolf", "black-wolf", "chatty-wolf"] },
  { id: "solo", label: "Solitaires", roles: ["white-wolf", "mercenary", "tricky-dwarf", "sick-rat"] },
  { id: "village", label: "Villageois", roles: ["villager", "seer", "witch", "little-girl", "hunter", "guard", "cupid", "mentalist", "necromancer", "gravedigger", "dictator", "red-hood", "pyromancer", "heir"] },
];
export const variantsOf = (base: RoleId): RoleId[] => (Object.keys(VARIANT_OF) as RoleId[]).filter((v) => VARIANT_OF[v] === base);
