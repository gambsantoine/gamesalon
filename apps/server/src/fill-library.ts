import { join } from "node:path";
import { THEMES } from "@salon/game-blindtest";
import { YoutubeLibrary } from "./ytlibrary.js";

/**
 * Remplit la bibliothèque musicale à l'avance : télécharge (une fois) tous les morceaux YouTube des thèmes, ou ceux des thèmes
 * donnés en argument. Évite l'attente du premier morceau d'une partie.
 *   corepack pnpm --filter @salon/server music:fill            # tous les thèmes
 *   corepack pnpm --filter @salon/server music:fill disney films   # seulement ces thèmes (id)
 */
const musicDir = process.env.MUSIC_DIR ?? join(process.env.DATA_DIR ?? "data", "music");
const lib = new YoutubeLibrary({ musicDir, binDir: join(musicDir, "..", "bin"), mode: "download" });
const only = new Set(process.argv.slice(2));
const ids = [...new Set(THEMES.filter((t) => only.size === 0 || only.has(t.id)).flatMap((t) => t.tracks.flatMap((x) => (x.source.type === "youtube" ? [x.source.id] : []))))];

console.log(`Bibliothèque : ${musicDir} — ${ids.length} morceau(x) YouTube à vérifier`);
let ok = 0, have = 0, failed = 0;
let next = 0;
const worker = async () => {
  for (let i = next++; i < ids.length; i = next++) {
    const id = ids[i]!;
    try {
      const had = await lib.find(id);
      await lib.ensure(id);
      if (had) have++; else ok++;
      if (!had) console.log(`[${i + 1}/${ids.length}] téléchargé ${id}`);
    } catch (e) { failed++; console.warn(`[${i + 1}/${ids.length}] ÉCHEC ${id} : ${(e as Error).message}`); }
  }
};
await Promise.all([worker(), worker()]);
console.log(`Terminé : ${ok} téléchargé(s), ${have} déjà présent(s), ${failed} échec(s).`);
process.exit(failed > 0 ? 1 : 0);
