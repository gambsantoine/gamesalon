import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateQuestion, type Theme } from "./index.js";
import { GENERATED_THEMES } from "./themes.generated.js";
import { toTheme } from "../scripts/format.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(join(root, "content", "themes")).filter((f) => f.endsWith(".json"));
const publicDir = join(root, "..", "..", "..", "apps", "web", "public");

describe("thèmes JSON (content/themes)", () => {
  it("themes.generated.ts est à jour (relancer `gen:themes` sinon)", () => {
    const fromDisk = files.sort().map((f) => toTheme(JSON.parse(readFileSync(join(root, "content", "themes", f), "utf8"))));
    expect(GENERATED_THEMES).toEqual(fromDisk);
  });
  for (const f of files) {
    const t: Theme = toTheme(JSON.parse(readFileSync(join(root, "content", "themes", f), "utf8")));
    describe(f, () => {
      it("identifiant, nom, emoji, teinte", () => {
        expect(t.id).toBe(f.replace(/\.json$/, ""));
        expect(t.id).toMatch(/^[a-z0-9-]+$/);
        expect(t.name.length).toBeGreaterThan(1);
        expect(t.emoji.length).toBeGreaterThan(0);
        expect(t.hue).toBeGreaterThanOrEqual(0);
        expect(t.hue).toBeLessThanOrEqual(360);
      });
      it("au moins 40 questions, identifiants uniques, toutes valides", () => {
        expect(t.questions.length).toBeGreaterThanOrEqual(40);
        expect(new Set(t.questions.map((q) => q.id)).size).toBe(t.questions.length);
        for (const q of t.questions) expect(validateQuestion(q), `${t.id}/${q.id}`).toEqual([]);
        for (const q of t.questions) expect(q.seconds, `${t.id}/${q.id} : seconds requis`).toBeGreaterThanOrEqual(5);
      });
      it("alternance : images, réponses multiples, tailles de choix variées", () => {
        const n = t.questions.length;
        const withImage = t.questions.filter((q) => q.image || q.choices.some((c) => c.image)).length;
        const multiple = t.questions.filter((q) => q.multiple).length;
        expect(withImage / n).toBeLessThanOrEqual(0.3); // images réelles seulement, 25 % au plus
        expect(multiple / n).toBeGreaterThanOrEqual(0.15);
        expect(multiple / n).toBeLessThanOrEqual(0.4);
        expect(new Set(t.questions.map((q) => q.choices.length)).size).toBeGreaterThanOrEqual(3);
      });
      it("les images référencées existent dans apps/web/public", () => {
        for (const q of t.questions) for (const src of [q.image, ...q.choices.map((c) => c.image)]) {
          if (src && src.startsWith("/")) expect(existsSync(join(publicDir, src)), `${t.id}/${q.id} : ${src}`).toBe(true);
          if (src && src.startsWith("/quiz/")) expect(src, `${t.id}/${q.id} : image réelle (jpg/png/webp), pas de SVG généré`).toMatch(/\.(jpe?g|png|webp)$/i);
        }
      });
    });
  }
});
