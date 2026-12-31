import { ROLE_LABELS, type RoleId } from "@canape/game-werewolf";

/** Tous les textes français partagés de Loup-Garou (journal, narration, informations privées, raisons, chats). Une clé inconnue s'affiche telle quelle. */
const wake = (who: string, what: string) => `${who} se réveille${what ? ` ${what}` : ""}.`;
/** Voix « rapide » : moins de 2 s de parole. Clé = nom de fichier sans extension (`short-<clé>.mp3`) ; sert aussi de texte à la synthèse du navigateur. */
const ROLES_SHORT: [string, string][] = [["heir", "L'Héritier"], ["cupid", "Cupidon"], ["sick-rat", "Le Rat Malade"], ["tricky-dwarf", "Le Nain Tracassin"], ["guard", "Le Garde"], ["seer", "La Voyante"], ["pyromancer", "Le Pyromancien"], ["witch", "La Sorcière"], ["white-wolf", "Le Loup Blanc"], ["necromancer", "Le Nécromancien"]];
export const SHORT_SAY: Record<string, string> = {
  deal: "Voyez votre carte.", night: "La nuit tombe.", dawn: "Le jour se lève.", day: "Débattez.", mayor: "Élisez un Maire.", vote: "Votez !",
  hunter: "Le Chasseur tire.", mayorSuccessor: "Un successeur.", "wake-wolves": "Les loups se réveillent.", "sleep-wolves": "Les loups dorment.",
  "end-village": "Victoire du village.", "end-wolves": "Victoire des loups.", "end-white-wolf": "Le Loup Blanc gagne.", "end-lovers": "Victoire des amoureux.",
  "end-mercenary": "Le Mercenaire gagne.", "end-tricky-dwarf": "Le Nain Tracassin gagne.", "end-sick-rat": "Le Rat Malade gagne.", "end-none": "Personne ne gagne.",
  ...Object.fromEntries(ROLES_SHORT.flatMap(([k, n]) => [[`wake-${k}`, `${n} se réveille.`], [`sleep-${k}`, `${n} dort.`]])),
};
export const TEXTS: Record<string, string> = {
  // journal public
  "ww.log.night": "La nuit {n} tombe sur le village.",
  "ww.log.dawn": "Le jour {n} se lève.",
  "ww.log.noDeath": "Personne n'est mort cette nuit.",
  "ww.log.death.wolves": "{player} a été dévoré par les loups{roleTail}.",
  "ww.log.death.poison": "{player} a été empoisonné{roleTail}.",
  "ww.log.death.vote": "{player} est mort{roleTail}.",
  "ww.log.death.hunter": "{player} est abattu par le Chasseur{roleTail}.",
  "ww.log.death.grief": "{player} meurt de chagrin{roleTail}.",
  "ww.log.death": "{player} est mort{roleTail}.",
  "ww.log.lovers": "{a} et {b} étaient amoureux.",
  "ww.log.chattySeer": "La Voyante a vu un rôle : {role}.",
  "ww.log.hunterDies": "{player} était le Chasseur : il tire une dernière fois.",
  "ww.log.hunterShoots": "Le Chasseur tire sur {player}.",
  "ww.log.mayorDies": "{player} était le Maire : il désigne son successeur.",
  "ww.log.mayorElection": "Le village élit son Maire.",
  "ww.log.mayor": "{player} devient Maire.",
  "ww.log.noMayor": "Personne n'est élu Maire.",
  "ww.log.day": "Jour {n} : le village débat.",
  "ww.log.vote": "{voter} vote contre {target}{why}.",
  "ww.log.voteChange": "{voter} change son vote : {from} → {target}{why}.",
  "ww.log.voteWithdraw": "{voter} retire son vote contre {target}.",
  "ww.log.voteResult": "{player} est éliminé avec {votes} voix{roleTail}.",
  "ww.log.voteTie": "Égalité : personne n'est éliminé.",
  "ww.log.voteNone": "Aucun vote : personne n'est éliminé.",
  "ww.log.end": "Fin de la partie : {camp}.",
  // narration (voix)
  "ww.say.deal": "Découvrez votre carte, sans la montrer à personne.",
  "ww.say.night": "La nuit tombe : le village s'endort.",
  "ww.say.wake.heir": wake("L'Héritier", "et désigne son testateur"),
  "ww.say.wake.cupid": wake("Cupidon", "et lie deux amoureux"),
  "ww.say.wake.sick-rat": wake("Le Rat Malade", "et contamine"),
  "ww.say.wake.tricky-dwarf": wake("Le Nain Tracassin", "et tente une devinette"),
  "ww.say.wake.guard": wake("Le Garde", "et protège un joueur"),
  "ww.say.wake.seer": wake("La Voyante", "et observe un joueur"),
  "ww.say.wake.pyromancer": wake("Le Pyromancien", ""),
  "ww.say.wake.wolves": "Les loups se réveillent et choisissent leur victime.",
  "ww.say.wake.witch": wake("La Sorcière", "et décide de ses potions"),
  "ww.say.wake.white-wolf": wake("Le Loup Blanc", ""),
  "ww.say.wake.necromancer": wake("Le Nécromancien", "et écoute les morts"),
  "ww.say.sleep.heir": "L'Héritier se rendort.", "ww.say.sleep.cupid": "Cupidon se rendort.", "ww.say.sleep.sick-rat": "Le Rat Malade se rendort.",
  "ww.say.sleep.tricky-dwarf": "Le Nain Tracassin se rendort.", "ww.say.sleep.guard": "Le Garde se rendort.", "ww.say.sleep.seer": "La Voyante se rendort.",
  "ww.say.sleep.pyromancer": "Le Pyromancien se rendort.", "ww.say.sleep.wolves": "Les loups se rendorment.", "ww.say.sleep.witch": "La Sorcière se rendort.",
  "ww.say.sleep.white-wolf": "Le Loup Blanc se rendort.", "ww.say.sleep.necromancer": "Le Nécromancien se rendort.",
  "ww.say.dawn": "Le jour se lève sur le village.",
  "ww.say.day": "Le village débat : qui est un loup ?",
  "ww.say.mayor": "Le village élit son Maire.",
  "ww.say.vote": "Il est temps de voter.",
  "ww.say.hunter": "Le Chasseur tire une dernière fois.",
  "ww.say.mayorSuccessor": "Le Maire désigne son successeur.",
  "ww.say.end.village": "Le village a gagné !",
  "ww.say.end.wolves": "Les loups ont gagné !",
  "ww.say.end.white-wolf": "Le Loup Blanc a gagné, seul !",
  "ww.say.end.lovers": "Les amoureux ont gagné !",
  "ww.say.end.mercenary": "Le Mercenaire a gagné !",
  "ww.say.end.tricky-dwarf": "Le Nain Tracassin a gagné !",
  "ww.say.end.sick-rat": "Le Rat Malade a gagné !",
  "ww.say.end.none": "Personne n'a gagné.",
  // étapes de nuit (barre d'état)
  "ww.step.heir": "L'Héritier se réveille", "ww.step.cupid": "Cupidon se réveille", "ww.step.sick-rat": "Le Rat Malade se réveille",
  "ww.step.tricky-dwarf": "Le Nain Tracassin se réveille", "ww.step.guard": "Le Garde se réveille", "ww.step.seer": "La Voyante se réveille",
  "ww.step.pyromancer": "Le Pyromancien se réveille", "ww.step.wolves": "Les loups se réveillent", "ww.step.witch": "La Sorcière se réveille",
  "ww.step.white-wolf": "Le Loup Blanc se réveille", "ww.step.necromancer": "Le Nécromancien se réveille",
  // phases
  "ww.phase.deal": "Distribution des cartes", "ww.phase.night": "Nuit", "ww.phase.dawn": "L'aube se lève", "ww.phase.mayor": "Élection du Maire",
  "ww.phase.day": "Jour", "ww.phase.vote": "Vote", "ww.phase.reveal": "Résultat du vote", "ww.phase.power": "Dernier souffle", "ww.phase.done": "Fin de la partie",
  // camps et vainqueurs
  "ww.camp.village": "Village", "ww.camp.wolves": "Loups", "ww.camp.solo": "Solitaire", "ww.camp.lovers": "Amoureux",
  "ww.win.village": "Le village", "ww.win.wolves": "Les loups", "ww.win.white-wolf": "Le Loup Blanc", "ww.win.lovers": "Les amoureux",
  "ww.win.mercenary": "Le Mercenaire", "ww.win.tricky-dwarf": "Le Nain Tracassin", "ww.win.sick-rat": "Le Rat Malade", "ww.win.none": "Personne",
  "ww.aura.light": "claire", "ww.aura.dark": "obscure",
  // informations privées
  "ww.info.seer": "{player} est {role}.",
  "ww.info.aura": "{player} a une aura {aura}.",
  "ww.info.lover": "Tu es amoureux de {player}.",
  "ww.info.cupid": "{a} et {b} sont amoureux.",
  // raisons rapides du vote
  "ww.reason.silent": "Il n'a rien dit", "ww.reason.accused": "Il m'a accusé", "ww.reason.flip": "Il a changé d'avis",
  "ww.reason.suspect": "Il est suspect", "ww.reason.feeling": "Mon intuition",
  // messages rapides des chats
  "ww.quick.agree": "D'accord", "ww.quick.disagree": "Pas d'accord", "ww.quick.hurry": "Dépêchons-nous", "ww.quick.silent": "Chut !", "ww.quick.unsure": "Pas sûr…",
};

const PLAYER_ARGS = ["player", "voter", "target", "from", "a", "b"];

/** Texte français d'une clé du moteur. `name` convertit un identifiant de joueur en pseudo ; clé inconnue = clé brute (jamais d'écran vide). */
export function ww(key: string, args: Record<string, string> = {}, name: (id: string) => string = (id) => id): string {
  const k = key === "ww.log.death" ? `ww.log.death.${args.cause}` : key;
  const tpl = TEXTS[k] ?? TEXTS[key];
  if (tpl === undefined) return key;
  const v: Record<string, string> = {};
  for (const [a, x] of Object.entries(args)) v[a] = PLAYER_ARGS.includes(a) ? name(x) : a === "role" ? ROLE_LABELS[x as RoleId] ?? x : a === "aura" ? ww(`ww.aura.${x}`) : a === "camp" ? ww(`ww.win.${x}`) : x;
  const why = args.reasonKey ? ww(args.reasonKey) : args.reason;
  v.why = why ? ` : « ${why} »` : "";
  v.roleTail = args.role ? ` (${v.role})` : "";
  return tpl.replace(/\{(\w+)\}/g, (_, a: string) => v[a] ?? "");
}
