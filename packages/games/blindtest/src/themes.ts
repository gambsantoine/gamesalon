import type { BlindTheme } from "./types.js";
import { GENERATED_THEMES } from "./themes.generated.js";

/** Thèmes du blind test : uniquement les fichiers JSON de `content/themes` (voir content/README.md). */
export const THEMES: BlindTheme[] = GENERATED_THEMES;
