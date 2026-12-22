/**
 * Liste légère des thèmes (nom, emoji, nombre de morceaux), à importer côté navigateur :
 * ne contient NI titres, NI artistes, NI sources audio, NI bonnes réponses.
 */
import { THEME_META } from "./themes.meta.generated.js";

export interface BlindThemeMeta { id: string; name: string; emoji: string; hue: number; category?: string; count: number }
export const BLIND_THEMES: BlindThemeMeta[] = THEME_META;
