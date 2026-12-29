import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateTrack } from "./index.js";
import { GENERATED_THEMES } from "./themes.generated.js";
import { THEMES } from "./themes.js";
import { BLIND_THEMES } from "./meta.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "content", "library");
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();

describe("thèmes JSON du blind test (content/library)", () => {
  it("au moins 2 thèmes ; themes.generated.ts est à jour (relancer `gen:themes` sinon)", () => {
    const fromDisk = files.flatMap((f) => (JSON.parse(readFileSync(join(dir, f), "utf8")) as { themes: { theme: string }[] }).themes);
    expect(fromDisk.length).toBeGreaterThanOrEqual(2);
    expect(GENERATED_THEMES.map((t) => t.name)).toEqual(fromDisk.map((t) => t.theme));
  });
  it("la liste légère du navigateur est à jour et ne contient aucune réponse", () => {
    expect(BLIND_THEMES.map((m) => [m.id, m.count])).toEqual(THEMES.map((t) => [t.id, t.tracks.length]));
    const json = JSON.stringify(BLIND_THEMES);
    for (const t of THEMES) for (const tr of t.tracks) {
      expect(json.includes(tr.title), tr.id).toBe(false);
      expect(json.includes("itunes")).toBe(false);
    }
  });
  for (const t of GENERATED_THEMES) { // tes thèmes perso (content/perso) ne sont pas soumis à ces exigences de qualité
    describe(t.id, () => {
      it("identifiant, nom, emoji, teinte", () => {
        expect(t.id).toMatch(/^[a-z0-9-]+$/);
        expect(t.name.length).toBeGreaterThan(1);
        expect(t.emoji.length).toBeGreaterThan(0);
        expect(t.hue).toBeGreaterThanOrEqual(0);
        expect(t.hue).toBeLessThanOrEqual(360);
      });
      it("au moins 30 morceaux, identifiants uniques, tous valides", () => {
        expect(t.tracks.length).toBeGreaterThanOrEqual(30);
        expect(new Set(t.tracks.map((x) => x.id)).size).toBe(t.tracks.length);
        for (const x of t.tracks) expect(validateTrack(x), `${t.id}/${x.id}`).toEqual([]);
      });
      it("sources : jamais deux fois le même morceau YouTube dans un thème", () => {
        const ids = t.tracks.flatMap((x) => (x.source.type === "youtube" ? [x.source.id] : []));
        expect(new Set(ids).size).toBe(ids.length);
      });
      it("requêtes iTunes précises et uniques (titre + artiste)", () => {
        const queries = t.tracks.flatMap((x) => (x.source.type === "itunes" ? [x.source.query] : []));
        expect(new Set(queries).size).toBe(queries.length);
        for (const x of t.tracks) if (x.source.type === "itunes") expect(x.source.query.split(/\s+/).length, x.id).toBeGreaterThanOrEqual(2);
      });
      it("variété : 2e information demandée, bonne réponse à toutes les positions", () => {
        expect(t.tracks.filter((x) => x.ask === "artist").length).toBeGreaterThan(5);
        expect(new Set(t.tracks.map((x) => x.correct[0])).size).toBe(4);
        
      });
    });
  }
});
