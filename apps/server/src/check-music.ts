import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { THEMES, clipWindow } from "@canape/game-blindtest";
import { resolveYoutube } from "./devyt.js";

/**
 * Audit des morceaux du blind test, un par un : la vidéo YouTube existe-t-elle, quel est son titre réel (à comparer à la
 * réponse attendue), sa durée, et l'extrait (début + durée) tient-il dedans ? Écrit un rapport Markdown à relire.
 *   corepack pnpm --filter @canape/server music:check [id-thème …]     # rapport : data/music-check.md
 */
const only = new Set(process.argv.slice(2));
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const words = (s: string) => norm(s).split(" ").filter((w) => w.length > 2);

const jobs = THEMES.filter((t) => only.size === 0 || only.has(t.id)).flatMap((t) => t.tracks.map((tr, i) => ({ t, tr, i })));
const rows: string[] = [];
let bad = 0, warn = 0;
let next = 0;
const worker = async () => {
  for (let k = next++; k < jobs.length; k = next++) {
    const { t, tr, i } = jobs[k]!;
    const w = clipWindow(tr);
    const answer = tr.choices[tr.correct[0]!]!.text;
    const q = tr.question ?? (tr.ask === "title" ? "Quel est ce morceau ?" : "Qui interprète ce morceau ?");
    let status = "OK", yt = "", dur = "";
    if (tr.source.type !== "youtube") status = `source ${tr.source.type} (non vérifiée ici)`;
    else {
      try {
        const s = await resolveYoutube(tr.source.id);
        yt = s.title; dur = s.duration ? `${s.duration}s` : "?";
        const hay = norm(yt);
        const known = words(`${tr.title} ${tr.artist}`);
        if (s.duration && w.end > s.duration) { status = "ERREUR : l'extrait dépasse la durée"; bad++; }
        else if (known.length && !known.some((x) => hay.includes(x))) { status = "À VÉRIFIER : titre YouTube sans rapport"; warn++; }
      } catch (e) { status = `ERREUR : ${(e as Error).message.split("\n")[0]}`; bad++; }
    }
    console.log(`[${k + 1}/${jobs.length}] ${t.id} #${i + 1} ${status}`);
    rows[k] = `| ${t.name} | ${i + 1} | ${q} | **${answer}** (${tr.title} — ${tr.artist}) | ${yt.replace(/\|/g, "/")} | ${dur} | ${w.start}–${w.end}s | ${status} |`;
  }
};
await Promise.all([worker(), worker(), worker()]);
const out = `# Audit des morceaux\n\n${bad} erreur(s), ${warn} à vérifier, ${jobs.length} morceaux.\n\n| Thème | # | Question | Réponse attendue | Titre YouTube | Durée | Extrait | État |\n|---|---|---|---|---|---|---|---|\n${rows.join("\n")}\n`;
const file = process.env.CHECK_OUT ?? "data/music-check.md";
mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, out);
console.log(`Rapport : ${file} — ${bad} erreur(s), ${warn} à vérifier.`);
process.exit(bad ? 1 : 0);
