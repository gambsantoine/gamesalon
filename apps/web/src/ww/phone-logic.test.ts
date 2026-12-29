import { describe, expect, it } from "vitest";
import type { WwMe, WwView } from "@canape/game-werewolf";
import { buildMock } from "../dev/mock";
import { channelsOf, ev, lastCallDelay, myVote, needsReason, pickReady, reasonOf, reasonOk, screenOf, togglePick } from "./phone-logic";

const view = (sc: string, n = 12, role: "player" | "phonehost" = "player") => {
  globalThis.location = { search: `?n=${n}` } as never;
  return buildMock(sc as never, role, 3, "normal", 1_000_000).view.game!.view as WwView;
};

describe("écran choisi par la vue", () => {
  it("scénarios du moteur", () => {
    const want: Record<string, string> = {
      "ww-deal": "deal", "ww-night-wait": "night", "ww-night-cupid": "pick", "ww-night-seer": "pick", "ww-night-guard": "pick", "ww-night-witch": "potions",
      "ww-night-wolves": "chat", "ww-night-littlegirl": "chat", "ww-dawn": "dawn", "ww-day": "day", "ww-vote": "vote", "ww-hunter": "power", "ww-dead": "dead", "ww-done": "done",
      "ww-chat-lovers": "chat", "ww-vote-mine": "vote", "ww-mayor-run": "mayor",
    };
    for (const [sc, screen] of Object.entries(want)) expect(screenOf(view(sc)), sc).toBe(screen);
  });
  it("le même écran de nuit pour un joueur sans pouvoir, quelle que soit l'étape", () => {
    for (const sc of ["ww-night-wait"]) { const g = view(sc); expect(g.me!.prompt).toBeNull(); expect(screenOf(g)).toBe("night"); }
  });
  it("hôte qui joue : mêmes écrans", () => { expect(screenOf(view("ww-night-seer", 8, "phonehost"))).toBe("pick"); });
  it("mort : le chat des morts s'ouvre, rien d'autre de secret", () => {
    const me = view("ww-dead").me!;
    expect(me.alive).toBe(false); expect(me.info).toEqual([]); expect(channelsOf(me)).toEqual(["dead"]);
  });
  it("sans `me` (télé) : aucun écran de téléphone", () => { expect(screenOf({ phase: "day" } as WwView)).toBe("none"); });
  it("canaux", () => { expect(channelsOf({ chats: { wolves: {}, lovers: {} } } as unknown as WwMe)).toEqual(["wolves", "lovers"]); });
});

describe("cibles, raisons et événements", () => {
  it("1 cible remplace, 2 cibles gardent les deux dernières, retoucher retire", () => {
    expect(togglePick(["a"], "b", 1)).toEqual(["b"]);
    expect(togglePick(["a", "b"], "c", 2)).toEqual(["b", "c"]);
    expect(togglePick(["a", "b"], "a", 2)).toEqual(["b"]);
    expect(pickReady(["a"], 2, false)).toBe(false); expect(pickReady(["a", "b"], 2, false)).toBe(true);
    expect(pickReady([], 1, true)).toBe(true); expect(pickReady([], 1, false)).toBe(false);
  });
  it("raison obligatoire seulement si personne d'autre ne vote déjà pour la cible", () => {
    expect(needsReason({ x: ["me"] }, "x", "me")).toBe(true);
    expect(needsReason({ x: ["me", "p2"] }, "x", "me")).toBe(false);
    expect(needsReason({}, "x", "me")).toBe(true); expect(needsReason(undefined, "x", "me")).toBe(true);
    expect(myVote({ a: ["p1"], b: ["me"] }, "me")).toBe("b"); expect(myVote({}, "me")).toBeNull();
  });
  it("validation de la raison : texte libre nettoyé et borné à 60, sinon raison rapide", () => {
    expect(reasonOf("suspect", "")).toBe("suspect");
    expect(reasonOf("suspect", "  Il   a menti ")).toBe("Il a menti");
    expect(reasonOf(null, "x".repeat(90))).toHaveLength(60);
    expect(reasonOf(null, "  ")).toBeNull();
    expect(reasonOk(true, null)).toBe(false); expect(reasonOk(true, "silent")).toBe(true); expect(reasonOk(false, null)).toBe(true);
  });
  it("événements exacts du moteur", () => {
    expect(ev.ready()).toEqual({ name: "ready" });
    expect(ev.act("cupid", ["a", "b"])).toEqual({ name: "act", data: { id: "cupid", targets: ["a", "b"] } });
    expect(ev.act("witch", ["c"], "death")).toEqual({ name: "act", data: { id: "witch", targets: ["c"], choice: "death" } });
    expect(ev.act("hunter", [])).toEqual({ name: "act", data: { id: "hunter", targets: [] } });
    expect(ev.vote(null)).toEqual({ name: "vote", data: { target: null } });
    expect(ev.vote("a", "silent")).toEqual({ name: "vote", data: { target: "a", reason: "silent" } });
    expect(ev.chat("wolves", "salut")).toEqual({ name: "chat", data: { channel: "wolves", text: "salut" } });
    expect(ev.quick("lovers", "ww.quick.agree")).toEqual({ name: "quick", data: { channel: "lovers", id: "ww.quick.agree" } });
    expect(ev.run()).toEqual({ name: "run" });
  });
});

describe("vibration des 5 dernières secondes", () => {
  it("délai avant le rappel, 0 si déjà dedans, null si fini ou sans minuteur", () => {
    expect(lastCallDelay(20000, 0)).toBe(15000);
    expect(lastCallDelay(3000, 0)).toBe(0);
    expect(lastCallDelay(1000, 2000)).toBeNull();
    expect(lastCallDelay(0, 0)).toBeNull();
  });
});
