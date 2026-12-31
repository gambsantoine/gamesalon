/** Contrat de données de Loup-Garou : partagé par le moteur, les écrans (télé et téléphone), les bots et les tests. */

// ── Rôles ────────────────────────────────────────────────────────────────────
export type Camp = "village" | "wolves" | "solo";

/** 21 rôles + 9 variantes (https://help.wolfy.net/fr/article/presentation-detaillee-des-roles-19pmyij/). */
export const ROLE_IDS = [
  // loups
  "wolf", "black-wolf", "chatty-wolf", "letter-wolf",
  // solitaires
  "white-wolf", "mercenary", "tricky-dwarf", "sick-rat",
  // villageois
  "villager", "seer", "witch", "little-girl", "hunter", "guard", "cupid", "mentalist", "necromancer",
  "gravedigger", "dictator", "red-hood", "pyromancer", "heir",
  // variantes
  "blue-hood", "pink-hood", "wolf-hood", "pillager", "healer", "poisoner", "chatty-seer", "aura-seer",
] as const;
export type RoleId = (typeof ROLE_IDS)[number];

/** Variante → rôle de base (une seule variante par rôle de base dans une composition). */
export const VARIANT_OF: Partial<Record<RoleId, RoleId>> = {
  "blue-hood": "red-hood", "pink-hood": "red-hood", "wolf-hood": "red-hood",
  pillager: "heir", "letter-wolf": "chatty-wolf",
  healer: "witch", poisoner: "witch", "chatty-seer": "seer", "aura-seer": "seer",
};

// ── Options de lancement (envoyées par l'hôte, validées par `initialState`) ──
export type Pace = "fast" | "normal" | "long";
/** Narrateur : coupé, version rapide (moins de 2 s) ou version longue. */
export type Voice = "off" | "short" | "long";
export const VOICES: Voice[] = ["off", "short", "long"];
export interface WwOptions {
  /** Cartes de la partie : rôle → nombre. La somme (après ajouts automatiques) doit égaler le nombre de joueurs. */
  composition: Partial<Record<RoleId, number>>;
  /** Le rôle d'un mort est dévoilé à tous (défaut : true). */
  revealDead: boolean;
  pace: Pace;
  voice: Voice;
  music: boolean;
  /** Loup Bavard / Lettré : un leurre qui échoue voit son pouvoir bloqué la nuit suivante (défaut) ou rien. */
  decoyPenalty?: "block" | "none";
}

// ── Phases ───────────────────────────────────────────────────────────────────
/** Raisons rapides d'un vote du jour (clés de texte `ww.reason.<id>`). */
export const VOTE_REASONS = ["silent", "accused", "flip", "suspect", "feeling"] as const;
export type VoteReason = (typeof VOTE_REASONS)[number];
export const REASON_MAX = 60;

export type WwPhase = "deal" | "night" | "dawn" | "mayor" | "day" | "vote" | "reveal" | "power" | "done";

/** Étapes de la nuit, dans l'ordre. Toutes durent le même temps (anti-fuite), même sans joueur du rôle. */
export const NIGHT_STEPS = [
  "heir", "cupid", "sick-rat", "tricky-dwarf", "guard", "seer", "pyromancer", "wolves", "witch", "white-wolf", "necromancer",
] as const;
export type NightStep = (typeof NIGHT_STEPS)[number];

// ── Journal public (télé) ────────────────────────────────────────────────────
export interface WwLogEntry {
  id: number;
  /** Clé de texte (`i18n.ts`, bloc `ww.log`) ; jamais d'action secrète. */
  key: string;
  args?: Record<string, string>;
  kind: "phase" | "death" | "vote" | "mayor" | "info";
}

// ── Vue publique (télé, hôte sans carte, et base de toutes les vues) ────────
export interface WwSeat {
  playerId: string;
  alive: boolean;
  mayor: boolean;
  /** Présent si le joueur est mort et que `revealDead` est vrai, ou à la fin de la partie. */
  role?: RoleId;
  /** Hors-ligne (affiché transparent). */
  away?: boolean;
}

export interface WwPublic {
  phase: WwPhase;
  day: number;
  /** Étape de nuit en cours (null hors nuit). Identique pour tous : n'indique pas si un joueur est concerné. */
  step: NightStep | null;
  /** Étapes de nuit de la partie, dans l'ordre (seulement les rôles sélectionnés) : publique, ne dit pas qui les porte. */
  nightPlan: NightStep[];
  startedAt: number;
  endsAt: number;
  /** Ordre des sièges sur l'ovale. */
  seats: WwSeat[];
  log: WwLogEntry[];
  /** Phrase du narrateur : `n` augmente à chaque nouvelle phrase, la télé la prononce une fois. */
  narration: { n: number; key: string; args?: Record<string, string> } | null;
  /** Composition de départ et rôles encore en jeu (publics, sans dire qui). */
  composition: Partial<Record<RoleId, number>>;
  remaining: Partial<Record<RoleId, number>>;
  /** Progression : `deal` = cartes vues, `vote`/`mayor` = votes reçus. */
  /** Vote du jour PUBLIC (vote, révélation) : cible → votants. L'élection du Maire reste secrète. */
  votes?: Record<string, string[]>;
  progress: { done: number; total: number } | null;
  candidates?: string[];
  options: Pick<WwOptions, "revealDead" | "voice" | "music" | "pace">;
  winner?: { camp: "village" | "wolves" | "white-wolf" | "lovers" | "mercenary" | "tricky-dwarf" | "sick-rat"; players: string[] };
  /** Fin de partie : le rôle de chacun. */
  finalRoles?: Record<string, RoleId>;
}

// ── Vue privée d'un joueur (rôle `player` ou `host` qui joue) ───────────────
/** Ce que le joueur doit faire maintenant (null = rien : écran d'attente identique pour tous). */
export type WwPrompt =
  | { kind: "pick"; id: string; count: 1 | 2; candidates: string[]; optional: boolean }
  | { kind: "potions"; victim: string | null; life: boolean; death: boolean; single: "life" | "death" | null }
  | { kind: "guess"; target: string; roles: RoleId[] }
  | { kind: "power"; id: "hunter" | "gravedigger" | "mayor-successor"; candidates: string[] }
  | { kind: "vote"; candidates: string[]; revote?: boolean }
  | { kind: "mayor"; candidates: string[]; running: boolean }
  | { kind: "ready" };

export interface WwChatLine { id: number; from: string; text: string; at: number }
export interface WwChat { lines: WwChatLine[]; quick: string[]; canWrite: boolean }

export interface WwMe {
  role: RoleId;
  camp: Camp;
  alive: boolean;
  /** Change (nouvelle valeur) quand c'est mon tour de me réveiller : le téléphone vibre. */
  wake: string | null;
  prompt: WwPrompt | null;
  /** Lignes d'information privées (résultat de la Voyante, victime de la Sorcière, aura…), clé i18n + args. */
  info: { key: string; args?: Record<string, string> }[];
  /** Indicatifs visibles de moi seul : loups connus, amoureux, contaminés. */
  marks: { wolves: string[]; lovers: string[]; infected: string[] };
  chats: { wolves?: WwChat; dead?: WwChat };
  /** Loups vivants, étape des loups : cible actuelle de chaque loup (marques de cible dans le chat). */
  wolfTargets?: Record<string, string>;
  /** Loup Bavard : mot ; Loup Lettré : lettre interdite ; porté aussi par 2 à 3 leurres fixes (pouvoir bloqué s'ils échouent) ; l'hôte valide tous les mots sans savoir qui est le loup. */
  word?: { text: string; kind: "say" | "avoid" };
  /** Mentaliste : indice reçu 30 s avant la fin du vote. */
  hint?: "good" | "bad";
  iVoted: boolean;
}

export interface WwView extends WwPublic { me?: WwMe }

// ── Événements (client → moteur) ─────────────────────────────────────────────
// joueur : ready · act {id, targets?: string[], choice?: string} · chat {channel, text} · quick {channel, id} · vote {target: string | null, reason?: VoteReason | string} (jour : changeable, null = retirer ; raison obligatoire si nul autre ne vote pour cette cible ; Maire : target seul) · run (candidat Maire)
// hôte   : skip · end
// hôte (suite) : confirmWord {playerId, ok}
export type ChatChannel = "wolves" | "dead";
