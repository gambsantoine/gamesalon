import { join } from "node:path";
import { YoutubeLibrary } from "./ytlibrary.js";
import { prefetchMusic } from "./prefetch.js";

/**
 * Remplit la bibliothèque musicale à l'avance : télécharge (une fois) tous les morceaux YouTube des thèmes, ou ceux des thèmes
 * donnés en argument. Évite l'attente du premier morceau d'une partie. (Le serveur le fait seul avec SALON_PREFETCH=1.)
 *   corepack pnpm --filter @canape/server music:fill            # tous les thèmes
 *   corepack pnpm --filter @canape/server music:fill disney films   # seulement ces thèmes (id)
 */
const musicDir = process.env.MUSIC_DIR ?? join(process.env.DATA_DIR ?? "data", "music");
const lib = new YoutubeLibrary({ musicDir, binDir: join(musicDir, "..", "bin"), mode: "download" });
console.log(`Bibliothèque : ${musicDir}`);
const r = await prefetchMusic(lib, process.argv.slice(2));
process.exit(r.failed > 0 ? 1 : 0);
