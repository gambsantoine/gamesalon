// Assemble content/themes/*.json en src/themes.generated.ts (importé par src/themes.ts).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { toTheme } from "./format.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "content", "themes");
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
const themes = files.map((f) => {
  const t = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const id = f.replace(/\.json$/, "");
  if (t.id !== id) throw new Error(`${f} : "id" doit valoir "${id}"`);
  return toTheme(t);
});
const out = `// Fichier généré par scripts/gen-themes.mjs : ne pas modifier à la main.\nimport type { Theme } from "./types.js";\n\nexport const GENERATED_THEMES: Theme[] = ${JSON.stringify(themes, null, 2)};\n`;
writeFileSync(join(root, "src", "themes.generated.ts"), out);
console.log(`${themes.length} thème(s) généré(s) : ${files.join(", ") || "(aucun)"}`);
