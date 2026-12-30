import { describe, expect, it } from "vitest";
import type { WwLogEntry } from "@canape/game-werewolf";
import { ambienceOf, foldVoters, headTitle, leaders, narrationText, nightDeaths, ovalPos, seatSize, snapOfWw, statusLine, wwCues } from "./tv-logic";
import { enqueue, pickVoice } from "./voice";

const log = (...e: Partial<WwLogEntry>[]): WwLogEntry[] => e.map((x, i) => ({ id: i, key: "ww.log.info", kind: "info", ...x }));

describe("télé Loup-Garou : logique pure", () => {
  it("ovalPos : premier siège en haut, sens horaire, tous distincts", () => {
    expect(ovalPos(0, 8).y).toBeCloseTo(-1);
    expect(ovalPos(2, 8).x).toBeCloseTo(1, 1);
    expect(ovalPos(4, 8).y).toBeCloseTo(1, 1);
    // espacement régulier le long de l'ovale : l'écart vertical entre voisins des côtés n'est pas écrasé
    const gap = (i: number) => Math.hypot(1.8 * (ovalPos(i + 1, 20).x - ovalPos(i, 20).x), ovalPos(i + 1, 20).y - ovalPos(i, 20).y);
    expect(Math.max(...Array.from({ length: 19 }, (_, i) => gap(i))) / Math.min(...Array.from({ length: 19 }, (_, i) => gap(i)))).toBeLessThan(1.1);
    for (const n of [6, 12, 20]) expect(new Set(Array.from({ length: n }, (_, i) => ovalPos(i, n).x.toFixed(3) + ovalPos(i, n).y.toFixed(3))).size).toBe(n);
    expect(seatSize(6)).toBe("lg"); expect(seatSize(12)).toBe("md"); expect(seatSize(20)).toBe("xs"); expect(seatSize(24)).toBe("xxs");
  });
  it("foldVoters : 4 jusqu'à 12 joueurs, 3 au-delà, puis +N", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    expect(foldVoters(ids, 12)).toEqual({ shown: ["a", "b", "c", "d"], more: 2 });
    expect(foldVoters(ids, 20)).toEqual({ shown: ["a", "b", "c"], more: 3 });
    expect(foldVoters(["a"], 20)).toEqual({ shown: ["a"], more: 0 });
  });
  it("leaders : le plus voté (égalité : tous), personne sans vote", () => {
    expect(leaders(undefined)).toEqual([]);
    expect(leaders({ a: ["x", "y"], b: ["z"] })).toEqual(["a"]);
    expect(leaders({ a: ["x"], b: ["z"] }).sort()).toEqual(["a", "b"]);
  });
  it("nightDeaths : seulement les morts depuis la dernière aube, rôle seulement s'il est donné", () => {
    const l = log({ kind: "death", args: { player: "old", role: "wolf" } }, { key: "ww.log.dawn", kind: "phase" }, { kind: "death", args: { player: "p1", role: "seer" } }, { kind: "death", args: { player: "p2" } });
    expect(nightDeaths(l)).toEqual([{ id: "p1", role: "seer" }, { id: "p2" }]);
    expect(nightDeaths(log({ key: "ww.log.dawn", kind: "phase" }))).toEqual([]);
  });
  it("sons : effets sur changement seulement, jamais au premier rendu", () => {
    const a = snapOfWw({ phase: "night", step: "seer", log: [] });
    expect(wwCues(null, a)).toEqual([]);
    expect(wwCues(a, { ...a, step: "wolves" })).toEqual(["howl"]);
    expect(wwCues(a, { ...a, phase: "dawn", deaths: 2 })).toEqual(["dawn", "death"]);
    expect(wwCues(a, { ...a, votes: 1 })).toEqual(["vote"]);
    expect(wwCues(a, a)).toEqual([]);
    expect(ambienceOf("night")).toBe("night"); expect(ambienceOf("vote")).toBe("day");
  });
  it("textes : phrase du narrateur, titre, barre d'état (la nuit : étape publique ou « La nuit… »)", () => {
    const base = { phase: "night", day: 2, step: null, seats: [{ playerId: "p1", alive: true, mayor: false }, { playerId: "p2", alive: false, mayor: false }], progress: null, narration: { n: 3, key: "ww.say.dawn" } } as never;
    expect(narrationText(base, (i) => i)).toBe("Le jour se lève sur le village.");
    expect(headTitle({ phase: "vote", day: 3 })).toBe("Jour 3 · Vote");
    expect(statusLine(base, (i) => i)).toBe("La nuit…");
    expect(statusLine({ ...(base as object), step: "seer" } as never, (i) => i)).toBe("La Voyante se réveille…");
    expect(statusLine({ ...(base as object), phase: "vote", progress: { done: 5, total: 8 }, votes: { p1: ["a", "b", "c"] } } as never, (i) => i.toUpperCase())).toBe("Vote en cours · 5/8 ont voté · P1 en tête (3 voix)");
  });
  it("voix : française, grave si possible ; file bornée", () => {
    const vs = [{ name: "Zira", lang: "en-US" }, { name: "Amélie", lang: "fr-CA" }, { name: "Thomas", lang: "fr-FR" }, { name: "Julie", lang: "fr-FR" }];
    expect(pickVoice(vs)?.name).toBe("Thomas");
    expect(pickVoice([{ name: "Julie", lang: "fr_FR" }, { name: "X", lang: "fr-CA" }])?.name).toBe("Julie");
    expect(pickVoice([{ name: "Zira", lang: "en-US" }])).toBeNull();
    expect(enqueue(["a", "b", "c"], "d")).toEqual(["b", "c", "d"]);
  });
});
