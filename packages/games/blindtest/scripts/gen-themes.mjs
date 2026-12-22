// Assemble content/themes/*.json en src/themes.generated.ts (serveur) et src/themes.meta.generated.ts (navigateur : sans réponses).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "content", "themes");
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
const themes = files.map((f) => {
  const t = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const id = f.replace(/\.json$/, "");
  if (t.id !== id) throw new Error(`${f} : "id" doit valoir "${id}"`);
  return t;
});
const head = "// Fichier généré par scripts/gen-themes.mjs : ne pas modifier à la main.\n";
writeFileSync(join(root, "src", "themes.generated.ts"),
  `${head}import type { BlindTheme } from "./types.js";\n\nexport const GENERATED_THEMES: BlindTheme[] = ${JSON.stringify(themes, null, 2)};\n`);
const meta = themes.map(({ id, name, emoji, hue, category, tracks }) => ({ id, name, emoji, hue, ...(category ? { category } : {}), count: tracks.length }));
writeFileSync(join(root, "src", "themes.meta.generated.ts"),
  `${head}\nexport const THEME_META: { id: string; name: string; emoji: string; hue: number; category?: string; count: number }[] = ${JSON.stringify(meta, null, 2)};\n`);
console.log(`${themes.length} thème(s) généré(s) : ${files.join(", ") || "(aucun)"}`);
