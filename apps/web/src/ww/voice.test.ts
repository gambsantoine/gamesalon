import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHORT_SAY, TEXTS } from "./text";
import { voiceFile, voiceFileName } from "./voice";

describe("voix du narrateur", () => {
  it("nom de fichier : clé sans préfixe, points → tirets", () => {
    expect(voiceFileName("ww.say.wake.seer")).toBe("wake-seer");
    expect(voiceFileName("ww.say.deal")).toBe("deal");
    expect(voiceFileName("ww.say.end.tricky-dwarf")).toBe("end-tricky-dwarf");
  });
  it("sans fichier : null (repli sur la synthèse)", () => {
    expect(voiceFile("ww.say.inexistant")).toBeNull();
    expect(voiceFile(undefined)).toBeNull();
  });
  it("la liste du guide couvre chaque phrase du narrateur", () => {
    const doc = readFileSync(new URL("../../../../docs/voix-narrateur.md", import.meta.url), "utf8");
    for (const k of Object.keys(TEXTS).filter((k) => k.startsWith("ww.say."))) { expect(SHORT_SAY[voiceFileName(k)], k).toBeTruthy(); expect(doc).toContain(`\`short-${voiceFileName(k)}.mp3\``); }
    for (const k of Object.keys(TEXTS).filter((k) => k.startsWith("ww.say."))) expect(doc).toContain(`\`${voiceFileName(k)}.mp3\``);
  });
});

import { sfxUrl } from "../sound";
describe("sons en fichiers", () => {
  it("sans fichier : null (repli sur la synthèse)", () => { expect(sfxUrl("inexistant")).toBeNull(); });
});
