import { describe, expect, it } from "vitest";
import { eveningPoints } from "./evening.js";

const all = () => true;
const pts = (r: ReturnType<typeof eveningPoints>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.points]));

describe("points de soirée", () => {
  it("classement : 1er = 10, dernier = 1, indépendant de l'échelle", () => {
    expect(pts(eveningPoints({ a: 9000, b: 500, c: 10 }, all))).toEqual({ a: 10, b: 6, c: 1 });
    expect(pts(eveningPoints({ a: 100, b: 50, c: 0 }, all))).toEqual({ a: 10, b: 6, c: 1 });
  });
  it("un 1er sur 3 vaut un 1er sur 12 ; seul = 10", () => {
    const raw = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`p${i}`, 100 - i]));
    const r = eveningPoints(raw, all);
    expect([r.p0!.points, r.p11!.points]).toEqual([10, 1]);
    expect(eveningPoints({ a: 5 }, all).a!.points).toBe(10);
  });
  it("ex aequo : moyenne des rangs, tous gagnants du rang 1", () => {
    const r = eveningPoints({ a: 10, b: 10, c: 1 }, all);
    expect(pts(r)).toEqual({ a: 8, b: 8, c: 1 });
    expect(r.a!.win && r.b!.win && !r.c!.win).toBe(true);
  });
  it("tous à 0 : personne ne marque", () => {
    expect(eveningPoints({ a: 0, b: 0 }, all)).toEqual({});
  });
  it("exclus ou absents : ni rang ni point", () => {
    const r = eveningPoints({ a: 9, b: 5, c: 1 }, (id) => id !== "a");
    expect(pts(r)).toEqual({ b: 10, c: 1 });
  });
  it("camps : gagnant 10, autre 2, +2 si le camp pèse au plus un tiers", () => {
    const raw = { a: 100, b: 100, c: 100, d: 0, e: 0, f: 0 };
    expect(pts(eveningPoints(raw, all, ["a", "b", "c"]))).toEqual({ a: 10, b: 10, c: 10, d: 2, e: 2, f: 2 });
    expect(pts(eveningPoints(raw, all, ["a", "b"]))).toEqual({ a: 12, b: 12, c: 2, d: 2, e: 2, f: 2 });
  });
  it("camps : aucun gagnant présent = rien", () => {
    expect(eveningPoints({ a: 0, b: 0 }, all, [])).toEqual({});
    expect(eveningPoints({ a: 0, b: 0 }, (id) => id === "b", ["a"])).toEqual({});
  });
});
