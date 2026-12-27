import type { MiniGame } from "../minigame.js";
import { subTheTitle } from "./sub-the-title.js";

/**
 * Les jeux de la partie, dans l'ordre : 3 jeux puis la finale. Chaque jeu se déroule 4 manches.
 * Jeux définis : Sub the Title. Il en manque 2, plus la finale.
 */
export const MINI_GAMES: MiniGame[] = [subTheTitle];
/** La finale (dernier jeu de la partie), ou null tant qu'elle n'est pas définie. */
export const FINALE: { game: MiniGame | null } = { game: null };

/** Les jeux d'une partie, dans l'ordre de jeu. */
export const sequence = (): MiniGame[] => [...MINI_GAMES, ...(FINALE.game ? [FINALE.game] : [])];
export const gameById = (id: string): MiniGame | undefined => sequence().find((g) => g.id === id);
