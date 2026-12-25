import { describe, expect, it } from "vitest";
import { timerColor, timerState } from "./Timer";

describe("minuteur partagé", () => {
  it("fraction et secondes restantes, jamais négatives, bornées à 1", () => {
    expect(timerState(20_000, 20_000, 0)).toEqual({ left: 20_000, frac: 1, secs: 20 });
    expect(timerState(20_000, 20_000, 10_500)).toEqual({ left: 9_500, frac: 0.475, secs: 10 });
    expect(timerState(20_000, 20_000, 25_000)).toEqual({ left: 0, frac: 0, secs: 0 });
    expect(timerState(40_000, 20_000, 0).frac).toBe(1);
    expect(timerState(5_000, 0, 0).frac).toBe(0);
  });
  it("couleur : lime, orange sous 50 %, rose sous 5 s ; violet clair pour les phases passives", () => {
    expect(timerColor("active", 0.9, 18_000)).toBe("#C6FF3D");
    expect(timerColor("active", 0.4, 8_000)).toBe("#FFB43D");
    expect(timerColor("active", 0.2, 4_000)).toBe("#FF5C9D");
    expect(timerColor("active", 0.1, 5_000)).toBe("#FF5C9D");
    expect(timerColor("passive", 0.1, 1_000)).toBe("#C4BCEE");
  });
});
