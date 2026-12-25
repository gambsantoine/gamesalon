import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateTrack, type BlindTheme } from "./index.js";
import { GENERATED_THEMES } from "./themes.generated.js";
import { BLIND_THEMES } from "./meta.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(join(root, "content", "themes")).filter((f) => f.endsWith(".json")).sort();

describe("thèmes JSON du blind test (content/themes)", () => {
  it("au moins 2 thèmes ; themes.generated.ts est à jour (relancer `gen:themes` sinon)", () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
    const fromDisk = files.map((f) => JSON.parse(readFileSync(join(root, "content", "themes", f), "utf8")) as BlindTheme);
    expect(GENERATED_THEMES.slice(0, fromDisk.length)).toEqual(fromDisk);
    // Thèmes du format simple (content/library) : un thème par entrée « theme », après ceux du format complet.
    const lib = readdirSync(join(root, "content", "library")).filter((f) => f.endsWith(".json"))
      .flatMap((f) => (JSON.parse(readFileSync(join(root, "content", "library", f), "utf8")) as { themes: { theme: string }[] }).themes);
    expect(GENERATED_THEMES.length).toBe(fromDisk.length + lib.length);
    expect(GENERATED_THEMES.slice(fromDisk.length).map((t) => t.name)).toEqual(lib.map((t) => t.theme));
  });
  it("la liste légère du navigateur est à jour et ne contient aucune réponse", () => {
    expect(BLIND_THEMES.map((m) => [m.id, m.count])).toEqual(GENERATED_THEMES.map((t) => [t.id, t.tracks.length]));
    const json = JSON.stringify(BLIND_THEMES);
    for (const t of GENERATED_THEMES) for (const tr of t.tracks) {
      expect(json.includes(tr.title), tr.id).toBe(false);
      expect(json.includes("itunes")).toBe(false);
    }
  });
  for (const t of GENERATED_THEMES) {
    const f = `${t.id}.json`;
    const fromLibrary = !files.includes(f);
    describe(fromLibrary ? `${t.id} (content/library)` : f, () => {
      it("identifiant, nom, emoji, teinte", () => {
        expect(t.id).toMatch(/^[a-z0-9-]+$/);
        expect(t.name.length).toBeGreaterThan(1);
        expect(t.emoji.length).toBeGreaterThan(0);
        expect(t.hue).toBeGreaterThanOrEqual(0);
        expect(t.hue).toBeLessThanOrEqual(360);
      });
      it("au moins 40 morceaux, identifiants uniques, tous valides", () => {
        expect(t.tracks.length).toBeGreaterThanOrEqual(40);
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
      it("variété : titres et artistes, bonne réponse à toutes les positions, durées variées", () => {
        if (!fromLibrary) expect(t.tracks.filter((x) => x.ask === "title").length).toBeGreaterThan(5);
        expect(t.tracks.filter((x) => x.ask === "artist").length).toBeGreaterThan(5);
        expect(new Set(t.tracks.map((x) => x.correct[0])).size).toBe(4);
        if (!fromLibrary) expect(new Set(t.tracks.map((x) => x.seconds)).size).toBeGreaterThanOrEqual(3);
      });
    });
  }
});
