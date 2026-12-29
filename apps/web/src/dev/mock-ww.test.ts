import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROLE_IDS, type WwView } from "@canape/game-werewolf";
import { WW_SCENARIOS } from "./mock-ww";
import { buildMock } from "./mock";
import { ROLE_META } from "../ww/roles";
import { ww } from "../ww/text";

describe("Loup-Garou : scénarios /dev joués par le vrai moteur", () => {
  it("chaque scénario × taille × rôle donne une vue, et chaque clé produite a un texte", () => {
    for (const n of [6, 12, 20]) for (const sc of WW_SCENARIOS) for (const role of ["tv", "host", "player"] as const) {
      globalThis.location = { search: `?n=${n}` } as never;
      const { view } = buildMock(sc.id, role, 3, "max", 1_000_000);
      const g = view.game!.view as WwView;
      expect(view.players).toHaveLength(n);
      expect(!!g.me).toBe(role === "player");
      const keys = [...g.log.map((l) => l.key), g.narration?.key, ...(g.me?.info ?? []).map((i) => i.key), ...Object.values(g.me?.chats ?? {}).flatMap((c) => c.quick)];
      for (const k of keys) if (k) expect(ww(k), `${sc.id} ${k}`).not.toBe(k);
    }
  });
  it("30 portraits présents et textes de rôles", () => {
    for (const id of ROLE_IDS) {
      expect(existsSync(new URL(`../../public${ROLE_META[id].icon}`, import.meta.url)), id).toBe(true);
      expect(ROLE_META[id].desc.length).toBeGreaterThan(10);
    }
  });
  it("ww() : interpolation et clé inconnue", () => {
    expect(ww("ww.log.vote", { voter: "p1", target: "p2", reasonKey: "ww.reason.suspect" }, (i) => i.toUpperCase())).toBe("P1 vote contre P2 : « Il est suspect ».");
    expect(ww("ww.inconnu")).toBe("ww.inconnu");
  });
});
