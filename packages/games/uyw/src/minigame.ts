/**
 * Contrat d'un mini-jeu de « Use Your Words ».
 *
 * Le moteur (index.ts) ne connaît aucun jeu en particulier : il déroule toujours le même cycle pour chacun,
 *   intro (arrivée sur le jeu) → [ présentation de la question → action des joueurs → présentation des réponses → vote → résultats ] × manches
 * puis passe au jeu suivant. Pour ajouter un jeu : créer un fichier dans `games/`, l'inscrire dans `games/index.ts`.
 */

/** L'énoncé d'une manche, public pour tout le monde dès la phase « présentation ». */
export interface Prompt {
  /** La question, la phrase à compléter, la légende à écrire… */
  text: string;
  /** Début et fin du sous-titre autour de la zone à remplir (jeux de sous-titre) : la réponse s'insère entre les deux. */
  before?: string;
  after?: string;
  /** Média éventuel (chemin servi par le site) : image fixe, ou courte séquence vidéo SANS le son ni les paroles. */
  image?: string;
  video?: string;
  /** « Leurres de la maison » : fausses réponses mêlées aux vraies ; voter pour l'une d'elles fait perdre des points. */
  decoys?: string[];
}

export interface MiniGame {
  /** Identifiant stable (minuscules, tirets). */
  id: string;
  name: string;
  emoji: string;
  /** Courte vidéo avec une voix qui explique le jeu, lue à l'arrivée sur le jeu (chemin servi par le site). */
  introVideo?: string;
  /** Durée de l'intro en secondes (9 par défaut) ; l'hôte peut passer. */
  introSeconds?: number;
  /** Une phrase d'accroche affichée à l'arrivée sur le jeu. */
  tagline: string;
  /** Les règles, une ligne chacune, affichées pendant l'intro du jeu. */
  rules: string[];
  /** Nombre de manches (4 par défaut). */
  rounds?: number;
  /** Longueur maximale d'une réponse, en caractères. */
  maxAnswer: number;
  /** Durée de la phase d'écriture (60 s par défaut) et du vote (30 s par défaut). */
  actionSeconds?: number;
  voteSeconds?: number;
  /** Points par vote reçu (100) ; points perdus quand on vote pour un leurre (100). */
  votePoints?: number;
  decoyPenalty?: number;
  /** Tire l'énoncé d'une manche. `used` = énoncés déjà posés à ce jeu dans la partie (à éviter). */
  pickPrompt(random: () => number, used: string[]): Prompt;
}

/** Tire un élément d'une liste en évitant ceux déjà posés (recommence si tout a été posé). */
export function pickFresh<T extends string | { text: string }>(pool: readonly T[], used: string[], random: () => number): T {
  const key = (x: T) => (typeof x === "string" ? x : x.text);
  const fresh = pool.filter((x) => !used.includes(key(x)));
  const from = fresh.length > 0 ? fresh : pool;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))]!;
}
