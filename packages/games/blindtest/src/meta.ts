/**
 * Liste légère des thèmes (nom, emoji, nombre de morceaux), à importer côté navigateur :
 * ne contient NI titres, NI artistes, NI sources audio, NI bonnes réponses.
 */
import { THEME_META } from "./themes.meta.generated.js";

export interface BlindThemeMeta { id: string; name: string; emoji: string; hue: number; category?: string; count: number }
/** Thèmes perso (content/perso, ignorés par git) : fichier JSON écrit par `gen:themes`, absent = aucun. */
const PERSO = Object.values(import.meta.glob("./themes.meta.perso.generated.json", { eager: true, import: "default" })).flat() as BlindThemeMeta[];
export const BLIND_THEMES: BlindThemeMeta[] = [...THEME_META, ...PERSO];
