import { describe, expect, it } from "vitest";
import { RoomError, type Effect } from "@canape/core";
import { campOf, ROLES, ROLE_LABELS, suggestComposition, validateComposition, werewolfGame as g } from "./index.js";
import { as, CAST, players, clock, ctx, dead, fire, host, log, make, start, step, toPhase, toStep, tv, vote, night, wolvesKill, pv } from "./test-utils.js";
import type { WwState } from "./state.js";
import { NIGHT_STEPS, ROLE_IDS, VARIANT_OF, type NightStep, type RoleId } from "./types.js";

// ── Composition ──────────────────────────────────────────────────────────────
const nz = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

describe("Loup-Garou : composition", () => {
  it("la composition conseillée est valide de 5 à 20 joueurs", () => {
    for (let n = 5; n <= 20; n++) {
      const c = validateComposition(suggestComposition(n), n);
      expect(c.errors, `n=${n}`).toEqual([]);
      expect(c.composition.wolf).toBeGreaterThanOrEqual(1);
    }
  });

  it("erreurs claires : somme, loup, rôle inconnu, rôle pas encore disponible, doublon", () => {
    expect(validateComposition({ wolf: 1, villager: 3 }, 6).errors[0]).toMatch(/4 cartes pour 6 joueurs/);
    expect(validateComposition({ villager: 6 }, 6).errors).toContain("Il faut au moins un loup.");
    expect(validateComposition({ wolf: 1, villager: 4, nope: 1 }, 6).errors[0]).toMatch(/Rôle inconnu/);
    expect(validateComposition({ wolf: 1, "black-wolf": 1, villager: 4 }, 6).errors[0]).toBe("« Loup Noir » n'est pas encore disponible.");
    expect(validateComposition({ wolf: 1, seer: 2, villager: 3 }, 6).errors[0]).toBe("Une seule carte « Voyante » est possible.");
    expect(validateComposition({ wolf: 1, villager: 5.5 }, 6).ok).toBe(false);
  });

  it("une seule variante par rôle de base", () => {
    const c = validateComposition({ wolf: 1, witch: 1, healer: 1, poisoner: 1, villager: 2 }, 6);
    expect(c.errors[0]).toBe("Une seule variante de « Sorcière » à la fois : « Guérisseuse », « Empoisonneuse ».");
    expect(validateComposition({ wolf: 1, healer: 1, seer: 1, "aura-seer": 1, villager: 2 }, 6).ok).toBe(true);
  });

  it("ajouts automatiques : Chaperon Rouge ⇒ Chasseur, Bleu ⇒ +2 Villageois, Rose ⇒ Cupidon", () => {
    const red = validateComposition({ wolf: 1, "red-hood": 1, villager: 4 }, 7);
    expect(red.added).toEqual({ hunter: 1 });
    expect(red.composition.hunter).toBe(1);
    const blue = validateComposition({ wolf: 1, "blue-hood": 1, seer: 1, villager: 1 }, 6);
    expect(blue.ok).toBe(true);
    expect(blue.added).toEqual({ villager: 2 });
    expect(validateComposition({ wolf: 1, "blue-hood": 1, villager: 4 }, 6).errors[0]).toMatch(/dont 2 Simple Villageois ajoutés automatiquement/);
    expect(validateComposition({ wolf: 1, "pink-hood": 1, villager: 4 }, 7).added).toEqual({ cupid: 1 });
    expect(validateComposition({ wolf: 1, "pink-hood": 1, cupid: 1, villager: 3 }, 6).added).toEqual({});
  });

  it("initialState ne fait jamais confiance au client", () => {
    expect(() => g.initialState({ composition: { wolf: 9 } } as never, players(6), ctx())).toThrow(RoomError);
    expect(() => g.initialState({ pace: "turbo" } as never, players(6), ctx())).toThrow(/Rythme/);
    expect(() => g.initialState({ revealDead: "oui" } as never, players(6), ctx())).toThrow(/Réglage invalide/);
    const s = g.initialState(undefined as never, players(8), ctx()); // sans option : composition conseillée, réglages par défaut
    expect(s.options).toMatchObject({ revealDead: true, pace: "normal", voice: "long", music: true });
    expect(Object.values(s.options.composition).reduce((a, b) => a + b, 0)).toBe(8);
  });

  it("registre : chaque rôle disponible est cohérent avec les tables du contrat", () => {
    for (const r of Object.values(ROLES)) {
      expect(r!.camp, r!.id).toBe(campOf(r!.id));
      expect(r!.variantOf, r!.id).toBe(VARIANT_OF[r!.id]);
      if (r!.step) expect(NIGHT_STEPS).toContain(r!.step);
    }
    expect(ROLE_IDS.every((r) => ROLE_LABELS[r])).toBe(true);
  });
});

// ── Déroulé général ──────────────────────────────────────────────────────────
describe("Loup-Garou : déroulé", () => {
  it("module : écran partagé obligatoire, 5 à 20 joueurs, l'hôte joue", () => {
    expect([g.id, g.hostPlays, g.requiresDisplay, g.minPlayers, g.maxPlayers]).toEqual(["werewolf", true, true, 5, 20]);
  });

  it("distribution : chacun reçoit une carte de la composition ; la partie commence quand tous ont vu la leur, par la nuit", () => {
    let s = g.initialState({ composition: { wolf: 2, seer: 1, villager: 3 } } as never, players(6), ctx());
    expect(Object.values(s.roles).sort()).toEqual(["seer", "villager", "villager", "villager", "wolf", "wolf"]);
    expect(s.phase).toBe("deal");
    expect(tv(s).progress).toEqual({ done: 0, total: 6 });
    s = as(s, "p0", "ready");
    expect(as(s, "p0", "ready")).toBe(s); // une seule fois
    expect(pv(s, "p0").me!.prompt).toBeNull();
    expect(pv(s, "p1").me!.prompt).toEqual({ kind: "ready" });
    s = start(s);
    expect(s.phase).toBe("night");
    expect(tv(s)).toMatchObject({ phase: "night", day: 1, step: "seer", nightPlan: ["seer", "wolves"] });
  });

  it("la nuit ne suit que les rôles sélectionnés, dans l'ordre de NIGHT_STEPS (Cupidon la première nuit seulement)", () => {
    let s = start(make(CAST));
    expect(tv(s).nightPlan).toEqual(["cupid", "guard", "seer", "wolves", "witch"]);
    const seen: (string | null)[] = [];
    while (s.phase === "night") { if (step(s) !== seen.at(-1)) seen.push(step(s)); s = fire(s); }
    expect(seen).toEqual(["cupid", "guard", "seer", "wolves", "witch"]);
    expect(s.phase).toBe("dawn");
    expect(log(s, "ww.log.noDeath")).toHaveLength(1); // aucune action : personne ne meurt
    s = toPhase(s, "day");
    s = toPhase(s, "night");
    const second: (string | null)[] = [];
    while (s.phase === "night") { if (step(s) !== second.at(-1)) second.push(step(s)); s = fire(s); }
    expect(second).toEqual(["guard", "seer", "wolves", "witch"]);
  });

  it("sans Voyante ni Sorcière, ces étapes n'existent pas (ni attente ni narration) ; seuls les loups sont toujours là", () => {
    const small = make(["wolf", "villager", "villager", "villager", "villager"]);
    expect(tv(small).nightPlan).toEqual(["wolves"]);
    let s = start(small);
    const narrated: string[] = [];
    while (s.phase === "night") { narrated.push(s.narration!.key); s = fire(s); }
    expect(narrated).toEqual(["ww.say.wake.wolves", "ww.say.sleep.wolves"]); // réveil puis « se rendort »
    narrated.length = 1;
    expect(narrated).toEqual(["ww.say.wake.wolves"]);
    const long = start(make(CAST));
    const total = (x: WwState) => { let t = 0; while (x.phase === "night") { t += x.endsAt - x.startedAt; x = fire(x); } return t; };
    expect(total(small.phase === "deal" ? start(small) : small)).toBeLessThan(total(long));
  });

  it("un rôle dont tous les détenteurs sont morts n'a pas de tour (rôles révélés à la mort) ; sans révélation, il garde son étape", () => {
    const run = (x: WwState) => { const seen: (string | null)[] = []; while (x.phase === "night") { if (step(x) !== seen.at(-1)) seen.push(step(x)); x = fire(x); } return seen; };
    expect(run(start({ ...make(CAST), dead: ["p1", "p4"] }))).toEqual(["cupid", "wolves", "witch"]); // Voyante et Garde morts
    expect(run(start({ ...make(CAST, { revealDead: false }), dead: ["p1", "p4"] }))).toEqual(["cupid", "guard", "seer", "wolves", "witch"]);
  });

  it("passer son tour : 2 s après le dernier, « se rendort » puis l'étape suivante", () => {
    let s = toStep(start(make(CAST)), "seer");
    s = as(s, "p1", "skip");
    expect(s.night.done).toEqual(["p1"]);
    expect(s.due).toBe(Math.max(s.minAt, clock() + 2000)); // jamais avant minAt (sinon « se rendort » trahit un rôle vivant)
    expect(s.due).toBeGreaterThanOrEqual(s.minAt);
    expect(step(s)).toBe("seer");
    s = fire(s);
    expect(s.narration!.key).toBe("ww.say.sleep.seer");
    expect(as(s, "p1", "act", { id: "seer", targets: ["p0"] })).toBe(s); // plus d'action une fois endormie
    s = fire(s);
    expect(step(s)).toBe("wolves");
    expect(as(s, "p2", "skip")).toBe(s); // pas son étape
  });

  it("partie complète : nuit, aube, vote, jusqu'à la victoire du village", () => {
    let s = night(make(["wolf", "villager", "villager", "villager", "villager", "villager"]), { wolves: wolvesKill("p3") });
    expect(s.phase).toBe("dawn");
    expect(dead(s)).toEqual(["p3"]);
    expect(log(s, "ww.log.death")[0]!.args).toEqual({ player: "p3", cause: "wolves", role: "villager" });
    s = toPhase(s, "day");
    s = host(s, "skip"); // la discussion passe au vote
    expect(s.phase).toBe("vote");
    s = vote(s, ["p1", "p2", "p4", "p5"], "p0");
    expect(s.phase).toBe("vote"); // p0 n'a pas encore voté
    s = as(s, "p0", "vote", { target: "p1", reason: "suspect" });
    expect(s.phase).toBe("reveal"); // tous les vivants ont voté : le scrutin se ferme
    expect(as(s, "p1", "vote", { target: "p2", reason: "suspect" })).toBe(s); // vote tardif refusé
    expect(dead(s)).toEqual(["p3", "p0"]);
    s = toPhase(s, "done");
    expect(tv(s).winner).toEqual({ camp: "village", players: ["p1", "p2", "p3", "p4", "p5"] });
    expect(g.isFinished(s)).toBe(true);
    expect(nz(g.scores!(s))).toEqual({ p1: 150, p2: 150, p3: 100, p4: 150, p5: 150 }); // +100 camp, +50 survivant
    expect(tv(s).finalRoles!.p0).toBe("wolf");
  });

  it("les loups gagnent quand il ne reste que des loups", () => {
    let s = night(make(["wolf", "wolf", "villager", "villager", "villager", "villager"]), { wolves: (x) => as(as(x, "p0", "act", { id: "wolves", targets: ["p2"] }), "p1", "act", { id: "wolves", targets: ["p2"] }) });
    expect(dead(s)).toEqual(["p2"]);
    s = { ...s, dead: ["p2", "p3", "p4", "p5"] }; // les autres villageois sont tombés
    s = toPhase(s, "done");
    expect(tv(s).winner).toEqual({ camp: "wolves", players: ["p0", "p1"] });
    expect(nz(g.scores!(s))).toEqual({ p0: 150, p1: 150 });
  });

  it("joueur absent : sans aucune action la nuit passe, personne ne meurt, le vote sans voix n'exécute personne", () => {
    let s = night(make(CAST));
    expect(dead(s)).toEqual([]);
    s = toPhase(s, "vote");
    s = toPhase(s, "reveal");
    expect(dead(s)).toEqual([]);
    expect(log(s, "ww.log.voteNone")).toHaveLength(1);
  });

  it("l'hôte peut passer une phase ou terminer la partie", () => {
    let s = host(make(CAST), "skip");
    expect(s.phase).toBe("night");
    s = host(s, "end");
    expect(s.phase).toBe("done");
    expect(g.scores!(s)).toEqual({});
    expect(host(s, "skip")).toBe(s);
  });
});

// ── Minuteurs et reprise ─────────────────────────────────────────────────────
describe("Loup-Garou : minuteurs", () => {
  const timer = (e: Effect[]) => e.find((x) => x.type === "timer") as Extract<Effect, { type: "timer" }> | undefined;

  it("start et resume réarment le minuteur courant ; un minuteur périmé est ignoré", () => {
    const s = make(CAST);
    expect(g.start!(s, ctx())).toEqual([{ type: "timer", id: `s${s.seq}`, endsAt: s.due }]);
    expect(g.resume!(s, ctx())).toEqual(g.start!(s, ctx()));
    const next = fire(s);
    expect(next.seq).toBe(s.seq + 1);
    expect(g.reduce(next, { from: "timer", name: `s${s.seq}` }, ctx()).state).toBe(next);
    const r = g.reduce(s, { from: "timer", name: `s${s.seq}` }, ctx());
    expect(r.effects[0]).toEqual({ type: "cancelTimer", id: `s${s.seq}` });
    expect(timer(r.effects)!.id).toBe(`s${next.seq}`);
  });

  it("un événement invalide ne change rien (même objet) et ne touche pas aux minuteurs", () => {
    const s = start(make(CAST));
    for (const ev of [{ name: "vote", data: { target: "p1" } }, { name: "run" }, { name: "inconnu" }, { name: "act", data: { id: "wolves", targets: ["p1"] } }]) expect(as(s, "p0", ev.name, ev.data)).toBe(s);
    expect(as(s, "inconnu", "ready")).toBe(s);
  });
});

// ── Anti-fuite : la durée des étapes ─────────────────────────────────────────
describe("Loup-Garou : anti-fuite (durée des étapes)", () => {
  /** Durée réelle de chaque étape de la nuit 1 (ms entre son début et le début de la suivante). */
  function stepTimes(s0: WwState, plays: Partial<Record<NightStep, (s: WwState) => WwState>> = {}) {
    let s = start(s0);
    const out: Record<string, { shown: number; real: number }> = {};
    while (s.phase === "night") {
      const st = step(s)!, began = s.startedAt;
      const play = plays[st];
      if (play) s = play(s);
      const shown = s.endsAt - began;
      s = fire(s);
      out[st] = { shown, real: clock() - began };
    }
    return out;
  }

  it("la durée affichée est la même pour toutes les étapes, rôle présent, mort ou absent", () => {
    const withAll = stepTimes(make(CAST));
    const without = stepTimes(make(["wolf", "villager", "villager", "villager", "villager", "villager"]));
    const deadHolders = stepTimes({ ...make(CAST, { revealDead: false }), dead: ["p1", "p2", "p4", "p5"] }); // rôles sélectionnés mais morts
    const shown = new Set([...Object.values(withAll), ...Object.values(without), ...Object.values(deadHolders)].map((x) => x.shown));
    expect([...shown]).toEqual([25000]);
    expect(Object.keys(withAll)).toEqual(["cupid", "guard", "seer", "wolves", "witch"]);
  });

  it("une étape jouée en avance dure aussi longtemps qu'une étape sans acteur (délai minimal aléatoire commun)", () => {
    const quick = stepTimes(make(CAST), {
      guard: (s) => as(s, "p4", "act", { id: "guard", targets: ["p1"] }),
      seer: (s) => as(s, "p1", "act", { id: "seer", targets: ["p0"] }),
    });
    const empty = stepTimes({ ...make(CAST, { revealDead: false }), dead: ["p1", "p4"] }); // Voyante et Garde morts : mêmes étapes, sans acteur
    expect(quick.guard!.real).toBe(empty.guard!.real);
    expect(quick.seer!.real).toBe(empty.seer!.real);
    expect(quick.guard!.real).toBeLessThan(25000); // en avance, mais jamais avant le délai minimal
    expect(quick.guard!.real).toBeGreaterThanOrEqual(25000 * 0.25);
  });

  it("une étape ne se termine pas avant le délai minimal même si tout le monde a joué", () => {
    let s = toStep(start(make(CAST)), "seer");
    s = as(s, "p1", "act", { id: "seer", targets: ["p0"] });
    expect(s.phase).toBe("night");
    expect(step(s)).toBe("seer");
    expect(s.due).toBe(s.minAt);
    expect(s.endsAt - s.startedAt).toBe(25000); // la télé ne voit pas la différence
  });

  it("le rythme règle la durée des étapes", () => {
    for (const [pace, ms] of [["fast", 15000], ["normal", 25000], ["long", 40000]] as const) {
      const s = start(make(CAST, { pace }));
      expect(s.endsAt - s.startedAt).toBe(ms);
    }
  });
});
