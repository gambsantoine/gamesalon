export type Role = "display" | "host" | "player";

export interface Player {
  playerId: string;
  pseudo: string;
  avatar: string;
}

export type Effect =
  | { type: "timer"; id: string; endsAt: number }
  | { type: "cancelTimer"; id: string }
  | { type: "sound"; name: string }
  | { type: "record"; key: string; value: unknown };

export interface Ctx {
  now: number;
  /** Source d'aléa injectable pour les tests. */
  random: () => number;
}

export interface GameEvent {
  /** "host" ou "player" ou "timer" (déclenché par le noyau). */
  from: "host" | "player" | "timer";
  playerId?: string;
  name: string;
  data?: unknown;
}

/** Un jeu : logique pure, aucune connaissance du réseau ni de la base. */
export interface GameModule<Config = unknown, State = unknown> {
  id: string;
  /** L'hôte joue aussi en mode « host » (jeux de groupe) ; sinon il n'y est qu'animateur. */
  hostPlays?: boolean;
  /** Jeu qui exige un écran partagé (télé ou PC de l'hôte) : refusé et masqué en mode « distance ». */
  requiresDisplay?: boolean;
  /** Effectif accepté (joueurs, hôte compris s'il joue). Au-delà ou en dessous, le lancement est refusé. */
  minPlayers?: number;
  maxPlayers?: number;
  initialState(config: Config, players: Player[], ctx: Ctx): State;
  /** Effets à exécuter dès le lancement (ex. minuteur de la première question). */
  start?(state: State, ctx: Ctx): Effect[];
  /** Minuteurs à réarmer quand le serveur redémarre au milieu d'une partie. */
  resume?(state: State, ctx: Ctx): Effect[];
  reduce(state: State, event: GameEvent, ctx: Ctx): { state: State; effects: Effect[] };
  /** Projection par rôle : ce que ce rôle a le droit de voir. */
  view(state: State, role: Role, playerId?: string): unknown;
  isFinished(state: State): boolean;
  /** Points bruts de la partie (classement du jeu) ; une entrée par joueur de la partie, 0 compris. */
  scores?(state: State): Record<string, number>;
  /** Jeux de camps : joueurs gagnants (les autres perdent). Sans lui, le classement des `scores` décide. */
  winners?(state: State): string[];
}

/** Les joueurs présents ont-ils tous fini ? Les absents ne retardent pas la clôture anticipée ; si personne n'est présent, on attend le minuteur. */
export function presentDone(players: string[], away: string[] | undefined, done: (p: string) => boolean): boolean {
  const here = away?.length ? players.filter((p) => !away.includes(p)) : players;
  return here.length > 0 && here.every(done);
}
/** Liste des absents d'un événement de présence (`{ away: string[] }`), envoyé par le serveur aux jeux en cours. */
export const awayOf = (data: unknown): string[] => {
  const a = (data as { away?: unknown } | undefined)?.away;
  return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : [];
};
