import { existsSync, readFileSync } from "node:fs";
import type { BlindTheme } from "./types.js";
import { GENERATED_THEMES } from "./themes.generated.js";

/** Thèmes personnels (content/perso, ignorés par git) : JSON écrit par `gen:themes`, absent = aucun. */
const persoFile = new URL("./themes.perso.generated.json", import.meta.url);
const PERSO: BlindTheme[] = existsSync(persoFile) ? (JSON.parse(readFileSync(persoFile, "utf8")) as BlindTheme[]) : [];

/** Thèmes du blind test : `content/library` (versionné) puis `content/perso` (à toi, voir content/README.md). */
export const THEMES: BlindTheme[] = [...GENERATED_THEMES, ...PERSO];
