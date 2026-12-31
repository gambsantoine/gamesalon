import type { NightStep, Pace, RoleId, WwChatLine, WwLogEntry, WwOptions, WwPhase, WwPublic } from "./types.js";

export type Winner = NonNullable<WwPublic["winner"]>;
export type Power = { id: "hunter" | "mayor-successor"; who: string };
export type Line = { key: string; args?: Record<string, string> };

/** Réglages de rythme (ms) : toutes les étapes de nuit durent `step`, quel que soit le rôle appelé. */
export const PACE: Record<Pace, { step: number; day: number; vote: number; mayor: number; power: number }> = {
  fast: { step: 15000, day: 90000, vote: 30000, mayor: 45000, power: 30000 },
  normal: { step: 25000, day: 180000, vote: 45000, mayor: 60000, power: 45000 },
  long: { step: 40000, day: 300000, vote: 60000, mayor: 90000, power: 60000 },
};
export const DEAL_MS = 60000, DAWN_MS = 8000, REVEAL_MS = 8000;
/** Fin anticipée d'une étape de nuit : entre 25 % et 45 % de sa durée (tiré au sort à chaque étape, rôle présent ou non). */
export const EARLY_MIN = 0.25, EARLY_SPAN = 0.2;
/** Quand tous les acteurs d'une étape ont passé leur tour : attente avant « se rendort » ; puis durée de cette annonce avant l'étape suivante. */
export const SKIP_GRACE_MS = 2000, SLEEP_MS = 1800;
export const CHAT_MAX = 80, CHAT_GAP_MS = 1500, CHAT_PER_NIGHT = 60, CHAT_KEEP = 100;
export const QUICK = ["ww.quick.agree", "ww.quick.disagree", "ww.quick.hurry", "ww.quick.silent", "ww.quick.unsure"];

export interface WwNight {
  /** Joueurs ayant agi à l'étape en cours. */
  done: string[];
  /** « Se rendort » annoncé : l'étape ne prend plus d'action et la suivante démarre à l'échéance. */
  closing?: boolean;
  wolfVotes: Record<string, string>;
  victim: string | null;
  /** Attaques de la nuit : les loups peuvent être arrêtés (protection, immunité), les autres non. */
  attacks: { who: string; by: "wolves" | "other" }[];
  saves: string[];
  guard: string | null;
  /** Annonces publiques à l'aube (Voyante Bavarde). */
  announce: Line[];
}
export const freshNight = (): WwNight => ({ done: [], wolfVotes: {}, victim: null, attacks: [], saves: [], guard: null, announce: [] });

export interface WwState {
  /** Options avec composition résolue (ajouts automatiques compris). */
  options: WwOptions;
  players: string[];
  roles: Record<string, RoleId>;
  dead: string[];
  mayor: string | null;
  lovers: [string, string] | null;
  phase: WwPhase;
  day: number;
  /** Étapes de nuit de cette partie, dans l'ordre de NIGHT_STEPS : seulement celles dont un rôle est dans la composition. */
  plan: NightStep[];
  /** Index de l'étape de nuit en cours (NIGHT_STEPS). */
  idx: number;
  /** Compteur de phases : un minuteur périmé (autre `seq`) est ignoré. */
  seq: number;
  startedAt: number;
  /** Fin affichée de la phase (identique pour tous). */
  endsAt: number;
  /** Échéance réelle du minuteur (peut précéder `endsAt` quand une étape de nuit est jouée en avance). Jamais envoyée. */
  due: number;
  /** Plus tôt qu'une étape de nuit puisse finir. */
  minAt: number;
  night: WwNight;
  guardLast: string | null;
  potions: Record<string, { life: boolean; death: boolean }>;
  infos: Record<string, Line[]>;
  ready: string[];
  /** Joueurs hors-ligne (événement serveur « presence ») : jamais attendus, ni à la distribution ni pour agir ou voter. */
  away: string[];
  /** Jamais envoyé : votant → cible (vote du jour ou du Maire). */
  votes: Record<string, string>;
  /** Dernier vote du jour, gardé pour l'affichage public pendant la révélation. */
  lastVotes: Record<string, string>;
  candidates: string[];
  powers: Power[];
  then: "day" | "night";
  chats: { wolves: WwChatLine[]; dead: WwChatLine[] };
  chatId: number;
  chatAt: Record<string, number>;
  chatCount: Record<string, number>;
  /** Pseudonymes anonymes (Petite Fille). */
  alias: Record<string, string>;
  log: WwLogEntry[];
  logId: number;
  narration: WwPublic["narration"];
  winner: Winner | null;
  finished: boolean;
}

export const isAlive = (d: WwState, p: string): boolean => d.players.includes(p) && !d.dead.includes(p);
/** `?.` : une partie sauvegardée avant ce champ n'en a pas. */
export const isAway = (d: WwState, p: string): boolean => !!d.away?.includes(p);
export const aliveIds = (d: WwState): string[] => d.players.filter((p) => !d.dead.includes(p));

/** Valide `data.targets` : `count` joueurs distincts parmi `candidates` (ou aucun si `optional`). null = invalide. */
export function pickTargets(data: unknown, candidates: string[], count: number, optional: boolean): string[] | null {
  const t = (data as { targets?: unknown } | undefined)?.targets;
  if (!Array.isArray(t) || t.some((x) => typeof x !== "string")) return null;
  if (t.length === 0) return optional ? [] : null;
  return t.length === count && new Set(t).size === count && t.every((x: string) => candidates.includes(x)) ? (t as string[]) : null;
}

/** Tous les vivants présents ont voté (au moins un présent : sinon on attend le minuteur). */
export function allPresentVoted(d: WwState): boolean {
  const here = aliveIds(d).filter((p) => !isAway(d, p));
  return here.length > 0 && here.every((p) => d.votes[p] !== undefined);
}
