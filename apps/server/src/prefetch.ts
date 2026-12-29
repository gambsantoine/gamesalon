import { THEMES } from "@canape/game-blindtest";
import type { YoutubeLibrary } from "./ytlibrary.js";

export interface PrefetchResult { downloaded: number; present: number; failed: number }

/**
 * Télécharge à l'avance les morceaux YouTube des thèmes (un thème après l'autre, 2 téléchargements en parallèle).
 * Ne retélécharge jamais un morceau déjà présent. Utilisé par `music:fill` (à la main) et par le serveur (`SALON_PREFETCH=1`).
 */
export async function prefetchMusic(lib: YoutubeLibrary, only: string[] = [], log: (m: string) => void = console.log): Promise<PrefetchResult> {
  const res: PrefetchResult = { downloaded: 0, present: 0, failed: 0 };
  const themes = THEMES.filter((t) => only.length === 0 || only.includes(t.id));
  const seen = new Set<string>();
  for (const th of themes) {
    const ids = [...new Set(th.tracks.flatMap((x) => (x.source.type === "youtube" && !seen.has(x.source.id) ? [x.source.id] : [])))];
    ids.forEach((id) => seen.add(id));
    let next = 0, done = 0;
    const worker = async () => {
      for (let i = next++; i < ids.length; i = next++) {
        const id = ids[i]!;
        try {
          const had = await lib.find(id);
          if (!had) await lib.ensure(id);
          if (had) res.present++; else res.downloaded++;
        } catch (e) { res.failed++; log(`[${th.name}] ÉCHEC ${id} : ${(e as Error).message.split("\n")[0]}`); }
        done++;
      }
    };
    await Promise.all([worker(), worker()]);
    log(`[${th.name}] ${done}/${ids.length} morceau(x) vérifié(s)`);
  }
  log(`Préchargement terminé : ${res.downloaded} téléchargé(s), ${res.present} déjà présent(s), ${res.failed} échec(s).`);
  return res;
}
