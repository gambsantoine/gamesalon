import { describe, expect, it } from "vitest";
import { as, CAST, ctx, fire, make, night, pv, start, toPhase, toStep, tv } from "./test-utils.js";
import { werewolfGame as g } from "./index.js";
import type { WwState } from "./state.js";
import type { RoleId, WwView } from "./types.js";

// CAST : p0 loup · p1 voyante · p2 sorcière · p3 chasseur · p4 garde · p5 Cupidon · p6 Petite Fille · p7 Chaperon Rouge · p8 villageois
const ids = CAST.map((_, i) => `p${i}`);
const keys = (v: unknown): string[] => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)]) : []);
const SECRET_KEYS = ["me", "roles", "wolfVotes", "night", "potions", "infos", "lovers", "chats", "alias", "attacks", "saves", "wolfTargets", "prompt", "wake"];

describe("Loup-Garou : anti-fuite des vues", () => {
  it("télé, hôte sans carte et spectateur : vue publique, aucun champ secret, aucun rôle de vivant", () => {
    let s = toStep(start(make(CAST)), "wolves");
    s = as(s, "p0", "act", { id: "wolves", targets: ["p8"] });
    for (const v of [g.view(s, "display"), g.view(s, "host", "inconnu"), g.view(s, "host"), g.view(s, "player")] as WwView[]) {
      expect(keys(v).filter((k) => SECRET_KEYS.includes(k))).toEqual([]);
      expect(v.seats.every((x) => x.role === undefined)).toBe(true);
      expect(v.step).toBe("wolves"); // l'étape est publique : elle ne dit pas si quelqu'un l'a
    }
  });

  it("la composition publique ne dit jamais qui porte quoi", () => {
    const v = tv(start(make(CAST)));
    expect(v.composition.wolf).toBe(1);
    expect(v.seats.map((x) => Object.keys(x).sort())).toEqual(ids.map(() => ["alive", "mayor", "playerId"]));
  });

  it("rôle des morts : dévoilé par défaut, caché si l'hôte le décide (liste des rôles restants comprise)", () => {
    const died = (opts: Record<string, unknown>) => night(make(CAST, opts), { wolves: (s) => as(s, "p0", "act", { id: "wolves", targets: ["p8"] }) });
    let v = tv(died({}));
    expect(v.seats[8]).toMatchObject({ alive: false, role: "villager" });
    expect(v.remaining.villager).toBe(0);
    v = tv(died({ revealDead: false }));
    expect(v.seats[8]).toEqual({ playerId: "p8", alive: false, mayor: false });
    expect(v.remaining).toEqual(v.composition);
    expect(JSON.stringify(v.log)).not.toContain("villager");
    // fin de partie : tout est dévoilé
    const done = tv(g.reduce(died({ revealDead: false }), { from: "host", name: "end" }, ctx()).state);
    expect(done.finalRoles).toMatchObject({ p0: "wolf", p8: "villager" });
    expect(done.seats.every((x) => x.role)).toBe(true);
  });

  it("chaque joueur ne reçoit que sa propre carte, et seuls les loups connaissent les loups", () => {
    const s = toStep(start(make(CAST)), "wolves");
    for (const [i, role] of CAST.entries()) {
      const me = pv(s, `p${i}`).me!;
      expect(me.role).toBe(role);
      expect(me.marks.wolves).toEqual(role === "wolf" ? ["p0"] : []);
      expect(me.marks.infected).toEqual([]);
      expect(me.info).toEqual([]);
    }
  });

  it("une seule invite et une seule vibration par étape, pour le seul joueur appelé", () => {
    let s = start(make(CAST));
    const calls: Record<string, RoleId> = { cupid: "cupid", guard: "guard", seer: "seer", wolves: "wolf", witch: "witch" };
    for (const [st, role] of Object.entries(calls)) {
      s = toStep(s, st as never);
      const called = ids.filter((p) => pv(s, p).me!.prompt !== null);
      expect(called.map((p) => CAST[Number(p.slice(1))]), st).toEqual([role]);
      expect(ids.filter((p) => pv(s, p).me!.wake !== null)).toEqual(called);
      expect(pv(s, called[0]!).me!.wake).toBe(`1:${st}`);
      s = fire(s);
    }
  });

  it("à une étape sans appelé, tous les téléphones sont identiques (même vue neutre)", () => {
    const s = toStep({ ...start(make(CAST)), dead: ["p5"] }, "cupid"); // Cupidon mort : étape sans acteur
    const shape = ids.map((p) => { const m = pv(s, p).me!; return JSON.stringify({ prompt: m.prompt, wake: m.wake, chats: Object.keys(m.chats) }); });
    for (const i of [2, 3, 4, 6, 7, 8]) expect(shape[i]).toBe(shape[1]); // Petite Fille comprise : rien avant l'étape des loups
    expect(JSON.parse(shape[0]!)).toMatchObject({ prompt: null, wake: null }); // le loup n'a que son chat en plus
  });

  it("vote du jour : public (votants sous chaque cible) mais rien de secret ne s'y ajoute", () => {
    let s = toPhase(night(make(CAST)), "vote");
    s = as(as(s, "p1", "vote", { target: "p0", reason: "suspect" }), "p2", "vote", { target: "p0" });
    expect(tv(s).votes).toEqual({ p0: ["p1", "p2"] });
    expect(tv(s).progress).toEqual({ done: 2, total: 9 });
    expect(pv(s, "p3").votes).toEqual({ p0: ["p1", "p2"] }); // tout le monde voit la même chose
    expect(pv(s, "p1").me!.iVoted).toBe(true);
    expect(pv(s, "p1").me!.prompt).toMatchObject({ kind: "vote", revote: true }); // il peut encore changer
    expect(pv(s, "p3").me!.prompt).toMatchObject({ kind: "vote" });
    const shown = JSON.stringify(tv(s));
    for (const secret of ["potions", "wolfVotes", "lovers"]) expect(shown.replace(/"composition":\{[^}]*\}/, "").replace(/"remaining":\{[^}]*\}/, "")).not.toContain(`"${secret}`);
    expect(keys(tv(s)).filter((k) => SECRET_KEYS.includes(k))).toEqual([]);
  });

  it("le vote nocturne des loups reste secret ; l'élection du Maire aussi", () => {
    let s = toStep(start(make(CAST)), "wolves");
    s = as(s, "p0", "act", { id: "wolves", targets: ["p8"] });
    expect(tv(s).votes).toBeUndefined();
    expect(JSON.stringify(pv(s, "p1"))).not.toContain("wolfTargets");
    const m = toPhase(night(toPhase(night(make(CAST)), "night")), "mayor");
    const voted = as(as(m, "p1", "run"), "p2", "vote", { target: "p1" });
    expect(tv(voted).votes).toBeUndefined();
  });

  it("un mort ne voit rien de secret sur les vivants : ni infos, ni indicatifs, ni action", () => {
    let s = toStep(start(make(CAST)), "cupid");
    s = as(s, "p5", "act", { id: "cupid", targets: ["p0", "p1"] });
    s = as(toStep(s, "seer"), "p1", "act", { id: "seer", targets: ["p2"] });
    for (const p of ["p0", "p1"]) {
      const dead: WwState = { ...s, dead: [p] };
      const me = pv(dead, p).me!;
      expect(me).toMatchObject({ alive: false, prompt: null, wake: null, info: [] });
      expect(me.marks.lovers).toEqual([]);
      expect(me.chats.dead).toMatchObject({ canWrite: true });
    }
    // le loup mort garde ses compagnons et le chat des loups (règle Wolfy), jamais la Voyante
    const wolfDead = pv({ ...s, dead: ["p0"] }, "p0").me!;
    expect(wolfDead.marks.wolves).toEqual(["p0"]);
    expect(wolfDead.chats.wolves).toBeDefined();
    expect(pv({ ...s, dead: ["p1"] }, "p1").me!.chats.wolves).toBeUndefined();
  });

  it("le journal ne contient jamais d'action secrète ; la fin de partie dévoile les rôles", () => {
    let s = night(make(CAST), {
      cupid: (x) => as(x, "p5", "act", { id: "cupid", targets: ["p3", "p8"] }),
      guard: (x) => as(x, "p4", "act", { id: "guard", targets: ["p8"] }),
      seer: (x) => as(x, "p1", "act", { id: "seer", targets: ["p0"] }),
      wolves: (x) => as(x, "p0", "act", { id: "wolves", targets: ["p6"] }),
      witch: (x) => as(x, "p2", "act", { id: "witch", choice: "death", targets: ["p7"] }),
    });
    const text = JSON.stringify(tv(s).log) + JSON.stringify(tv(s).narration);
    for (const bad of ["guard", "seer", "cupid", "witch", "potion", "p5", "p4", "p1", "p2", "p0"]) expect(text, bad).not.toContain(bad);
    expect(tv(s).log.map((l) => l.key)).toEqual(["ww.log.night", "ww.log.dawn", "ww.log.death", "ww.log.death"]);
    s = g.reduce(s, { from: "host", name: "end" }, ctx()).state;
    expect(tv(s).finalRoles!.p4).toBe("guard");
  });

  it("l'état survit à une sérialisation (reprise du serveur)", () => {
    let s = night(make(CAST), { cupid: (x) => as(x, "p5", "act", { id: "cupid", targets: ["p3", "p8"] }) });
    s = JSON.parse(JSON.stringify(s)) as WwState;
    expect(g.resume!(s, ctx())).toHaveLength(1);
    expect(fire(s).seq).toBe(s.seq + 1);
    expect(tv(s)).toEqual(tv(JSON.parse(JSON.stringify(s))));
  });

  it("à 5 joueurs aussi, toutes les étapes de nuit durent le même temps, rôle présent ou non", () => {
    for (const cast of [["wolf", "seer", "villager", "villager", "villager"], ["wolf", "villager", "villager", "villager", "villager"]] as RoleId[][]) {
      let s = start(make(cast));
      const shown = new Set<number>();
      while (s.phase === "night") { shown.add(s.endsAt - s.startedAt); s = fire(s); }
      expect([...shown]).toEqual([25000]);
    }
  });
});
