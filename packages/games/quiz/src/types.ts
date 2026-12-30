/** Formes des choix, dans l'ordre : le choix n°i porte la forme n°i (2 à 6 choix). */
export const SHAPES = ["triangle", "losange", "rond", "carre", "etoile", "hexagone"] as const;
export type Shape = (typeof SHAPES)[number];

/** Nombres de choix autorisés pour une question à choix. */
export const CHOICE_COUNTS = [2, 3, 4, 6] as const;
export const CHOICE_TEXT_MAX = 30;
export const QUESTION_TEXT_MAX = 100;

/** Un choix : un texte court (30 caractères au plus), une image, ou les deux. */
export interface Choice {
  text?: string;
  image?: string;
}

/**
 * Question à 2, 3, 4 ou 6 choix (2 choix = vrai/faux ou toute paire).
 * Réponse unique : un clic. Réponse multiple (`multiple`) : cases à cocher puis « Valider ».
 * `correct` = indices des bons choix (un seul si réponse unique).
 */
export interface Question {
  id: string;
  /** Toujours présent. */
  text: string;
  /** Image optionnelle, affichée sous le texte. */
  image?: string;
  choices: Choice[];
  correct: number[];
  multiple?: boolean;
  /** Explication de la bonne réponse (ou des bonnes réponses), affichée aux résultats de la question seulement. */
  explication?: string;
  /** Chrono de cette question, en secondes (5 à 30) ; à défaut, le réglage de la partie. */
  seconds?: number;
}

export interface Theme {
  id: string;
  name: string;
  emoji: string;
  /** Teinte HSL de la pastille du thème. */
  hue: number;
  /** Catégorie d'affichage dans le sélecteur de thèmes (optionnelle). */
  category?: string;
  questions: Question[];
}

export const EXPLICATION_MAX = 220;

/** Retourne la liste des problèmes d'une question (vide si elle est valide). */
export function validateQuestion(q: Question): string[] {
  const errs: string[] = [];
  if (!q.id) errs.push("id manquant");
  if (!q.text?.trim()) errs.push("le texte de la question est obligatoire");
  else if (q.text.length > QUESTION_TEXT_MAX) errs.push(`texte de question > ${QUESTION_TEXT_MAX} caractères`);
  if (!(CHOICE_COUNTS as readonly number[]).includes(q.choices?.length)) errs.push("2, 3, 4 ou 6 choix");
  q.choices?.forEach((c, i) => {
    if (!c.text && !c.image) errs.push(`choix ${i + 1} vide`);
    if (c.text && c.text.length > CHOICE_TEXT_MAX) errs.push(`choix ${i + 1} > ${CHOICE_TEXT_MAX} caractères`);
  });
  if (q.explication !== undefined && !(q.explication.trim() && q.explication.length <= EXPLICATION_MAX)) errs.push(`explication : 1 à ${EXPLICATION_MAX} caractères`);
  if (q.seconds !== undefined && (!Number.isInteger(q.seconds) || q.seconds < 5 || q.seconds > 30)) errs.push("chrono : 5 à 30 secondes");
  const n = q.choices?.length ?? 0;
  if (!q.correct?.length || q.correct.some((c) => !Number.isInteger(c) || c < 0 || c >= n) || new Set(q.correct).size !== q.correct.length)
    errs.push("indices de bonnes réponses invalides");
  else if (!q.multiple && q.correct.length !== 1) errs.push("réponse unique : un seul bon choix");
  else if (q.multiple && q.correct.length >= n) errs.push("réponse multiple : au moins un mauvais choix");
  return errs;
}
