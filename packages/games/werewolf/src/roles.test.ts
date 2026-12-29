import { describe, expect, it } from "vitest";
import { as, CAST, ctx, dead, fire, host, log, make, night, pv, start, step, toPhase, toStep, tv, vote, wolvesKill } from "./test-utils.js";
import { werewolfGame as g } from "./index.js";
import { cleanChat } from "./core.js";
import type { WwState } from "./state.js";
import type { RoleId } from "./types.js";

// CAST : p0 loup · p1 voyante · p2 sorcière · p3 chasseur · p4 garde · p5 Cupidon · p6 Petite Fille · p7 Chaperon Rouge · p8 villageois
const V6: RoleId[] = ["wolf", "villager", "villager", "villager", "villager", "villager"];
const act = (pid: string, id: string, data: object = {}) => (s: WwState) => as(s, pid, "act", { id, ...data });
const pick = (pid: string, id: string, ...targets: string[]) => act(pid, id, { targets });
const me = (s: WwState, pid: string) => pv(s, pid).me!;

const nz = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

describe("Loup-Garou : Loups", () => {
  const WOLVES: RoleId[] = ["wolf", "wolf", "villager", "villager", "villager", "villager", "villager", "villager"];

  it("vote commun : la cible la plus votée meurt, un loup peut changer d'avis tant que l'étape dure", () => {
    let s = toStep(start(make(WOLVES)), "wolves");
    expect(me(s, "p0").prompt).toEqual({ kind: "pick", id: "wolves", count: 1, candidates: ["p2", "p3", "p4", "p5", "p6", "p7"], optional: false }); // pas de loup parmi les cibles
    s = as(s, "p0", "act", { id: "wolves", targets: ["p2"] });
    s = as(s, "p0", "act", { id: "wolves", targets: ["p3"] });
    s = as(s, "p1", "act", { id: "wolves", targets: ["p3"] });
    expect(night(s).dead).toEqual(["p3"]);
  });

  it("égalité entre loups : tirage parmi les cibles ex æquo ; aucune cible : aucune mort", () => {
    const tie = night(make(WOLVES), { wolves: (s) => as(as(s, "p0", "act", { id: "wolves", targets: ["p2"] }), "p1", "act", { id: "wolves", targets: ["p4"] }) });
    expect(tie.dead).toHaveLength(1);
    expect(["p2", "p4"]).toContain(tie.dead[0]);
    expect(night(make(WOLVES)).dead).toEqual([]);
  });

  it("cibles invalides refusées : un loup, un mort, un villageois qui n'est pas appelé", () => {
    const s = toStep(start(make(WOLVES)), "wolves");
    for (const bad of [{ targets: ["p1"] }, { targets: ["inconnu"] }, { targets: [] }, { targets: ["p2", "p3"] }, {}]) expect(as(s, "p0", "act", { id: "wolves", ...bad })).toBe(s);
    expect(as(s, "p2", "act", { id: "wolves", targets: ["p3"] })).toBe(s);
    expect(as(s, "p0", "act", { id: "seer", targets: ["p3"] })).toBe(s); // mauvaise étape
  });

  it("l'étape ne se joue qu'à son tour", () => {
    const s = start(make(["wolf", "wolf", "seer", "villager", "villager", "villager", "villager", "villager"]));
    expect(step(s)).toBe("seer");
    expect(as(s, "p0", "act", { id: "wolves", targets: ["p2"] })).toBe(s);
  });
});

describe("Loup-Garou : Voyante et variantes", () => {
  it("voit le rôle exact d'un joueur, une seule fois par nuit", () => {
    let s = toStep(start(make(CAST)), "seer");
    expect(me(s, "p1").wake).toBe("1:seer");
    expect(me(s, "p1").prompt).toMatchObject({ kind: "pick", id: "seer", count: 1, optional: false });
    s = as(s, "p1", "act", { id: "seer", targets: ["p0"] });
    expect(me(s, "p1").info).toEqual([{ key: "ww.info.seer", args: { player: "p0", role: "wolf" } }]);
    expect(me(s, "p1").prompt).toBeNull();
    expect(as(s, "p1", "act", { id: "seer", targets: ["p2"] })).toBe(s);
    expect(as(toStep(start(make(CAST)), "seer"), "p1", "act", { id: "seer", targets: ["p1"] }).night.done).toEqual([]); // pas soi-même
  });

  it("Voyante Bavarde : le rôle vu est annoncé à tous à l'aube, sans dire qui", () => {
    const s = night(make(["wolf", "chatty-seer", "villager", "villager", "villager", "villager"]), { seer: pick("p1", "seer", "p0") });
    expect(log(s, "ww.log.chattySeer")[0]!.args).toEqual({ role: "wolf" });
    expect(JSON.stringify(tv(s).log)).not.toContain("p0");
  });

  it("Voyante d'Aura : aura obscure = rôle qui peut tuer", () => {
    const aura = (target: string, cast: RoleId[] = ["wolf", "aura-seer", "witch", "hunter", "villager", "seer"]) =>
      me(night(make(cast), { seer: pick("p1", "seer", target) }), "p1").info[0]!.args!.aura;
    expect(aura("p0")).toBe("dark");
    expect(aura("p2")).toBe("dark"); // sorcière
    expect(aura("p3")).toBe("dark"); // chasseur
    expect(aura("p4")).toBe("light");
    expect(aura("p5")).toBe("light");
  });
});

describe("Loup-Garou : Sorcière et variantes", () => {
  it("voit la victime des loups ; la potion de vie la sauve ; elle est ensuite épuisée", () => {
    let s = toStep(start(make(CAST)), "wolves");
    s = wolvesKill("p8")(s);
    s = toStep(fire(s), "witch");
    expect(me(s, "p2").prompt).toEqual({ kind: "potions", victim: "p8", life: true, death: true, single: null });
    expect(me(s, "p5").prompt).toBeNull(); // personne d'autre ne voit la victime
    s = as(s, "p2", "act", { id: "witch", choice: "life" });
    s = night(s);
    expect(dead(s)).toEqual([]);
    expect(s.potions.p2).toEqual({ life: false, death: true });
  });

  it("une seule potion par nuit ; la mort outrepasse la protection du Garde et du Chaperon", () => {
    let s = toStep(start(make(CAST)), "witch");
    s = as(s, "p2", "act", { id: "witch", choice: "death", targets: ["p7"] });
    expect(as(s, "p2", "act", { id: "witch", choice: "life" })).toBe(s); // déjà jouée
    s = night({ ...s, night: { ...s.night, saves: [...s.night.saves, "p7"] } }); // protégé aussi
    expect(dead(s)).toEqual(["p7"]);
    expect(log(s, "ww.log.death")[0]!.args!.cause).toBe("poison");
  });

  it("refus : vie sans victime, mort sur soi ou sur un mort, potion déjà utilisée", () => {
    let s = toStep(start(make(CAST)), "witch");
    expect(me(s, "p2").prompt).toMatchObject({ life: false }); // pas de victime : rien à sauver
    for (const bad of [{ choice: "life" }, { choice: "death", targets: ["p2"] }, { choice: "death", targets: ["p8", "p1"] }, { choice: "death" }, { choice: "x" }]) expect(as(s, "p2", "act", { id: "witch", ...bad })).toBe(s);
    s = night(as(s, "p2", "act", { id: "witch", choice: "death", targets: ["p8"] }));
    expect(s.potions.p2!.death).toBe(false);
    s = toStep(toPhase(s, "night"), "witch");
    expect(me(s, "p2").prompt).toMatchObject({ death: false });
    expect(as(s, "p2", "act", { id: "witch", choice: "death", targets: ["p1"] })).toBe(s);
  });

  it("Guérisseuse : potion de vie seule ; Empoisonneuse : potion de mort seule", () => {
    const cast = (r: RoleId): RoleId[] => ["wolf", r, "villager", "villager", "villager", "villager"];
    let s = wolvesKill("p2")(toStep(start(make(cast("healer"))), "wolves"));
    s = toStep(fire(s), "witch");
    expect(me(s, "p1").prompt).toEqual({ kind: "potions", victim: "p2", life: true, death: false, single: "life" });
    expect(as(s, "p1", "act", { id: "witch", choice: "death", targets: ["p3"] })).toBe(s);
    expect(dead(night(as(s, "p1", "act", { id: "witch", choice: "life" })))).toEqual([]);
    s = toStep(start(make(cast("poisoner"))), "witch");
    expect(me(s, "p1").prompt).toMatchObject({ life: false, death: true, single: "death" });
    expect(dead(night(as(s, "p1", "act", { id: "witch", choice: "death", targets: ["p3"] })))).toEqual(["p3"]);
  });

  it("sans potion, l'étape se joue comme une étape vide (rien à demander)", () => {
    let s = toStep(start(make(CAST)), "witch");
    s = { ...s, potions: { p2: { life: false, death: false } } };
    expect(me(s, "p2").prompt).toBeNull();
  });
});

describe("Loup-Garou : Garde", () => {
  it("protège la cible des loups, y compris lui-même", () => {
    expect(dead(night(make(CAST), { guard: pick("p4", "guard", "p8"), wolves: wolvesKill("p8") }))).toEqual([]);
    expect(dead(night(make(CAST), { guard: pick("p4", "guard", "p4"), wolves: wolvesKill("p4") }))).toEqual([]);
    expect(dead(night(make(CAST), { guard: pick("p4", "guard", "p1"), wolves: wolvesKill("p8") }))).toEqual(["p8"]); // mauvaise cible
  });

  it("jamais deux nuits de suite la même personne ; passer libère la restriction", () => {
    let s = night(make(CAST), { guard: pick("p4", "guard", "p8") });
    s = toStep(toPhase(s, "night"), "guard");
    expect((me(s, "p4").prompt as { candidates: string[] }).candidates).not.toContain("p8");
    expect(as(s, "p4", "act", { id: "guard", targets: ["p8"] })).toBe(s);
    s = night(as(s, "p4", "act", { id: "guard", targets: [] })); // passe
    expect(s.guardLast).toBeNull();
    expect((me(toStep(toPhase(s, "night"), "guard"), "p4").prompt as { candidates: string[] }).candidates).toContain("p8");
  });
});

describe("Loup-Garou : Cupidon et amoureux", () => {
  const link = pick("p5", "cupid", "p3", "p8");

  it("lie deux joueurs la première nuit ; eux et Cupidon le savent, personne d'autre", () => {
    const s = night(make(CAST), { cupid: link });
    expect(s.lovers).toEqual(["p3", "p8"]);
    expect(me(s, "p3").marks.lovers).toEqual(["p3", "p8"]);
    expect(me(s, "p5").marks.lovers).toEqual(["p3", "p8"]);
    expect(me(s, "p3").info).toEqual([{ key: "ww.info.lover", args: { player: "p8" } }]);
    for (const p of ["p0", "p1", "p2", "p4", "p6", "p7"]) expect(me(s, p).marks.lovers).toEqual([]);
    expect(as(toStep(start(make(CAST)), "cupid"), "p5", "act", { id: "cupid", targets: ["p3"] }).lovers).toBeNull(); // il en faut deux
    expect(as(toStep(start(make(CAST)), "cupid"), "p5", "act", { id: "cupid", targets: ["p3", "p3"] }).lovers).toBeNull();
  });

  it("Cupidon peut se choisir lui-même", () => {
    expect(night(make(CAST), { cupid: pick("p5", "cupid", "p5", "p8") }).lovers).toEqual(["p5", "p8"]);
  });

  it("chaîne : une victime des loups entraîne son amoureux, le Chasseur tire, sa cible meurt aussi", () => {
    let s = night(make(CAST), { cupid: link, wolves: wolvesKill("p8") });
    expect(dead(s)).toEqual(["p8", "p3"]); // p8 par les loups, p3 de chagrin
    expect(log(s, "ww.log.lovers")[0]!.args).toEqual({ a: "p8", b: "p3" });
    s = toPhase(s, "power");
    expect(me(s, "p3").prompt).toMatchObject({ kind: "power", id: "hunter" });
    expect(me(s, "p3").wake).toBe(`${s.seq}:power`);
    s = as(s, "p3", "act", { id: "hunter", targets: ["p2"] });
    expect(dead(s)).toEqual(["p8", "p3", "p2"]);
    expect(s.phase).toBe("day");
  });

  it("la Sorcière peut sauver la victime : plus de chaîne", () => {
    let s = toStep(start(make(CAST)), "cupid");
    s = link(s);
    s = toStep(wolvesKill("p8")(toStep(s, "wolves")), "witch");
    expect(dead(night(as(s, "p2", "act", { id: "witch", choice: "life" })))).toEqual([]);
  });

  it("amoureux de camps opposés : seuls survivants = victoire à deux ; du même camp : victoire du camp", () => {
    let s = night(make(CAST), { cupid: pick("p5", "cupid", "p0", "p8") });
    s = toPhase({ ...s, dead: ["p1", "p2", "p3", "p4", "p5", "p6", "p7"] }, "done");
    expect(tv(s).winner).toEqual({ camp: "lovers", players: ["p0", "p8"] });
    expect(nz(g.scores!(s))).toEqual({ p0: 150, p8: 150 });
    let t = night(make(CAST), { cupid: pick("p5", "cupid", "p1", "p8") });
    t = toPhase({ ...t, dead: ["p0", "p2", "p3", "p4", "p5", "p6", "p7"] }, "done");
    expect(tv(t).winner!.camp).toBe("village");
  });

  it("chat des amoureux : eux seuls, la nuit", () => {
    let s = night(make(CAST), { cupid: link });
    s = toPhase(s, "night");
    expect(me(s, "p3").chats.lovers).toMatchObject({ canWrite: true });
    expect(me(s, "p0").chats.lovers).toBeUndefined();
    expect(me(s, "p5").chats.lovers).toBeUndefined(); // Cupidon connaît le couple mais n'y écrit pas
    s = as(s, "p3", "chat", { channel: "lovers", text: "mon cœur" });
    expect(me(s, "p8").chats.lovers!.lines.map((l) => [l.from, l.text])).toEqual([["p3", "mon cœur"]]);
    expect(JSON.stringify(pv(s, "p0"))).not.toContain("mon cœur");
    expect(as(s, "p0", "chat", { channel: "lovers", text: "intrus" })).toBe(s);
  });
});

describe("Loup-Garou : Chasseur", () => {
  it("tué par les loups : tire à l'aube (après l'annonce) sur qui il veut", () => {
    let s = night(make(CAST), { wolves: wolvesKill("p3") });
    expect(s.phase).toBe("dawn");
    expect(dead(s)).toEqual(["p3"]);
    s = toPhase(s, "power");
    expect(tv(s).step).toBeNull();
    expect(as(s, "p0", "act", { id: "hunter", targets: ["p1"] })).toBe(s); // pas lui
    expect(as(s, "p3", "act", { id: "hunter", targets: ["p3"] })).toBe(s); // pas sur un mort
    s = as(s, "p3", "act", { id: "hunter", targets: ["p0"] });
    expect(dead(s)).toEqual(["p3", "p0"]);
    expect(toPhase(s, "done")).toBeTruthy();
    expect(tv(toPhase(s, "done")).winner!.camp).toBe("village");
  });

  it("sans réponse à temps, il ne tire sur personne ; tué par le vote, il tire aussi", () => {
    let s = toPhase(night(make(CAST), { wolves: wolvesKill("p3") }), "power");
    s = fire(s);
    expect(dead(s)).toEqual(["p3"]);
    expect(s.phase).toBe("day");
    s = toPhase(night(make(CAST)), "vote");
    s = vote(s, ["p0", "p1", "p2", "p4", "p5", "p6", "p7", "p8"], "p3");
    s = as(s, "p3", "vote", { target: "p0", reason: "suspect" });
    expect(s.phase).toBe("reveal");
    s = toPhase(s, "power");
    expect(s.powers).toEqual([{ id: "hunter", who: "p3" }]);
  });

  it("sans aucun survivant à viser, le pouvoir est ignoré", () => {
    const s = toPhase({ ...night(make(CAST)), dead: ["p0", "p1", "p2", "p4", "p5", "p6", "p7", "p8", "p3"], powers: [{ id: "hunter", who: "p3" }] }, "done");
    expect(tv(s).winner).toBeUndefined();
  });
});

describe("Loup-Garou : Chaperons", () => {
  it("Chaperon Rouge : immunisé contre les loups tant que le Chasseur vit", () => {
    expect(dead(night(make(CAST), { wolves: wolvesKill("p7") }))).toEqual([]);
    const s = night({ ...make(CAST), dead: ["p3"] }, { wolves: wolvesKill("p7") });
    expect(dead(s)).toEqual(["p3", "p7"]);
  });

  it("Chaperon Bleu : protégé tant qu'un Simple Villageois vit (+2 Villageois automatiques)", () => {
    const cast: RoleId[] = ["wolf", "blue-hood", "seer", "villager", "villager", "villager", "villager", "villager"];
    const opts = { composition: { wolf: 1, "blue-hood": 1, seer: 1, villager: 3 } };
    expect(dead(night(make(cast, opts), { wolves: wolvesKill("p1") }))).toEqual([]);
    expect(dead(night({ ...make(cast, opts), dead: ["p3", "p4", "p5", "p6", "p7"] }, { wolves: wolvesKill("p1") }))).toEqual(["p3", "p4", "p5", "p6", "p7", "p1"]);
  });

  it("Chaperon Rose : protégé tant que les deux amoureux vivent (+ Cupidon automatique)", () => {
    const cast: RoleId[] = ["wolf", "pink-hood", "cupid", "villager", "villager", "villager", "villager"];
    const opts = { composition: { wolf: 1, "pink-hood": 1, villager: 4 } };
    expect(dead(night(make(cast, opts), { cupid: pick("p2", "cupid", "p3", "p4"), wolves: wolvesKill("p1") }))).toEqual([]);
    expect(dead(night({ ...make(cast, opts), lovers: ["p3", "p4"], dead: ["p4"] }, { wolves: wolvesKill("p1") }))).toContain("p1");
  });
});

describe("Loup-Garou : Maire", () => {
  /** Nuit 1 sans mort, jour 1 sans exécution, nuit 2 sans mort : l'élection commence. */
  const election = (cast: RoleId[] = CAST) => toPhase(night(toPhase(night(make(cast)), "night")), "mayor");
  const all = ["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];

  it("élu au début du jour 2 : candidatures puis voix ; le plus voté devient Maire", () => {
    let s = election();
    expect(tv(s)).toMatchObject({ phase: "mayor", day: 2, candidates: [] });
    expect(me(s, "p1").prompt).toEqual({ kind: "mayor", candidates: [], running: false });
    s = as(as(s, "p1", "run"), "p2", "run");
    expect(as(s, "p1", "run")).toBe(s);
    expect(tv(s).candidates).toEqual(["p1", "p2"]);
    expect(as(s, "p3", "vote", { target: "p4", reason: "suspect" })).toBe(s); // pas candidat
    s = vote(s, all.slice(0, 5), "p2");
    s = vote(s, all.slice(5), "p1");
    expect(s.phase).toBe("day"); // tous ont voté : l'élection se ferme
    expect(s.mayor).toBe("p2");
    expect(tv(s).seats.find((x) => x.mayor)!.playerId).toBe("p2");
    expect(log(s, "ww.log.mayor")[0]!.args).toEqual({ player: "p2" });
  });

  it("personne ne se présente : pas de Maire", () => {
    const s = toPhase(election(), "day");
    expect(s.mayor).toBeNull();
    expect(log(s, "ww.log.noMayor")).toHaveLength(1);
  });

  it("égalité au vote : le Maire tranche (sa voix compte comme les autres) ; sinon tirage entre ex æquo", () => {
    const tied = (mayorVote: string) => {
      let s: WwState = { ...toPhase(night(make(CAST)), "vote"), mayor: "p1" };
      s = vote(s, ["p0", "p2", "p3", "p4"], "p6"); // 4 voix pour p6
      s = vote(s, ["p5", "p8", "p6"], "p7"); // 3 voix pour p7
      s = as(s, "p7", "vote", { target: "p0", reason: "suspect" });
      return as(s, "p1", "vote", { target: mayorVote, reason: "suspect" });
    };
    expect(dead(tied("p7"))).toEqual(["p7"]); // 4-4, le Maire a voté p7 : il tranche
    const noMayorVote = tied("p0"); // pas d'égalité : p6 a 4 voix contre 3
    expect(dead(noMayorVote)).toEqual(["p6"]);
    let s: WwState = { ...toPhase(night(make(CAST)), "vote"), mayor: "p1" };
    s = vote(s, ["p0", "p2", "p3"], "p6");
    s = vote(s, ["p4", "p5", "p8"], "p7");
    s = as(as(s, "p6", "vote", { target: "p0", reason: "suspect" }), "p7", "vote", { target: "p0", reason: "suspect" });
    s = as(s, "p1", "vote", { target: "p2", reason: "suspect" }); // 3-3-2 : le Maire n'a pas voté pour un ex æquo
    expect(["p6", "p7"]).toContain(dead(s)[0]);
    expect(dead(s)).toHaveLength(1);
  });

  it("sans Maire, une égalité n'exécute personne", () => {
    let s = toPhase(night(make(V6)), "vote");
    s = vote(s, ["p0", "p2", "p3"], "p1");
    s = vote(s, ["p1", "p4", "p5"], "p2");
    expect(s.phase).toBe("reveal");
    expect(dead(s)).toEqual([]);
    expect(log(s, "ww.log.voteTie")).toHaveLength(1);
    expect(toPhase(s, "night").phase).toBe("night");
  });

  it("à sa mort le Maire désigne son successeur ; sans réponse, plus de Maire", () => {
    const mayorDies = () => toPhase(night({ ...make(CAST), mayor: "p8", day: 2 }, { wolves: wolvesKill("p8") }), "power");
    let s = mayorDies();
    expect(s.mayor).toBeNull();
    expect(me(s, "p8").prompt).toMatchObject({ kind: "power", id: "mayor-successor" });
    s = as(s, "p8", "act", { id: "mayor-successor", targets: ["p1"] });
    expect(s.mayor).toBe("p1");
    expect(fire(mayorDies()).mayor).toBeNull();
  });
});

describe("Loup-Garou : chat des loups", () => {
  const wolvesStep = () => toStep(start(make(["wolf", "wolf", "little-girl", "villager", "villager", "villager", "villager", "villager"])), "wolves");
  const say = (s: WwState, pid: string, text: string) => as(s, pid, "chat", { channel: "wolves", text });

  it("nettoyage : espaces, caractères de contrôle, 80 caractères", () => {
    expect(cleanChat("  salut \n\t  les   loups\u0007 ")).toBe("salut les loups");
    expect(cleanChat("x".repeat(200))!.length).toBe(80);
    expect(cleanChat("   ")).toBeNull();
    expect(cleanChat(42)).toBeNull();
  });

  it("les loups écrivent à leur étape ; lecture anonymisée pour la Petite Fille ; absent pour les autres", () => {
    let s = wolvesStep();
    expect(me(s, "p0").chats.wolves).toMatchObject({ canWrite: true });
    s = say(s, "p0", "On prend p3 ?");
    s = as(s, "p1", "quick", { channel: "wolves", id: "ww.quick.agree" });
    expect(s.chats.wolves.map((l) => [l.from, l.text])).toEqual([["p0", "On prend p3 ?"], ["p1", "ww.quick.agree"]]); // même 1,5 s plus tard n'est pas requis : autre joueur
    expect(me(s, "p1").chats.wolves!.lines).toHaveLength(2);
    const girl = me(s, "p2").chats.wolves!;
    expect(girl.canWrite).toBe(false);
    expect(girl.lines.map((l) => l.text)).toEqual(["On prend p3 ?", "ww.quick.agree"]);
    expect(girl.lines.every((l) => /^anon\d+$/.test(l.from))).toBe(true);
    expect(girl.lines[0]!.from).not.toBe(girl.lines[1]!.from);
    expect(say(s, "p2", "coucou")).toBe(s); // la Petite Fille n'écrit pas
    for (const p of ["p3", "p4", "p7"]) { expect(me(s, p).chats.wolves).toBeUndefined(); expect(JSON.stringify(pv(s, p))).not.toContain("prend"); }
    expect(JSON.stringify(tv(s))).not.toContain("prend");
    expect(me(s, "p0").wolfTargets).toEqual({});
  });

  it("anti-spam : 1 message / 1,5 s, 60 par nuit, messages rapides connus seulement", () => {
    let s = wolvesStep();
    s = say(s, "p0", "un");
    expect(say(s, "p0", "deux")).toBe(s); // trop tôt
    expect(as(s, "p0", "quick", { channel: "wolves", id: "pas-un-message" })).toBe(s);
    expect(say(s, "p0", "   ")).toBe(s);
    expect(as(s, "p0", "chat", { channel: "autre", text: "x" })).toBe(s);
    let n = 0;
    for (let i = 0; i < 80; i++) {
      const t = { ...s, chatAt: {} }; // l'horloge avance de plus de 1,5 s entre deux messages
      const next = say(t, "p0", `m${i}`);
      if (next !== t) n++;
      s = next === t ? s : next;
    }
    expect(n + 1).toBe(60);
    expect(s.chats.wolves.length).toBeLessThanOrEqual(100);
  });

  it("pas d'écriture hors de l'étape des loups ; le chat est vidé à chaque nuit ; les loups morts lisent encore", () => {
    let s = toStep(start(make(["wolf", "wolf", "seer", "villager", "villager", "villager", "villager", "villager"])), "seer");
    expect(say(s, "p0", "trop tôt")).toBe(s);
    expect(me(s, "p0").chats.wolves).toMatchObject({ canWrite: false });
    s = say(toStep(s, "wolves"), "p0", "hello");
    const d = { ...s, dead: ["p1"] };
    expect(me(d, "p1").chats.wolves!.lines).toHaveLength(1);
    expect(me(d, "p1").chats.wolves!.canWrite).toBe(false);
    s = night(s);
    s = toPhase(s, "night");
    expect(s.chats.wolves).toEqual([]);
  });

  it("marques de cible : chaque loup voit la cible des autres", () => {
    let s = wolvesStep();
    s = as(s, "p0", "act", { id: "wolves", targets: ["p5"] });
    expect(me(s, "p1").wolfTargets).toEqual({ p0: "p5" });
    expect(me(s, "p5").wolfTargets).toBeUndefined();
  });
});

describe("Loup-Garou : chat des morts", () => {
  it("les morts écrivent entre eux, les vivants ne lisent rien", () => {
    let s = { ...night(make(CAST)), dead: ["p8", "p6"] };
    s = as(s, "p8", "chat", { channel: "dead", text: "bouh" });
    expect(me(s, "p6").chats.dead!.lines.map((l) => l.text)).toEqual(["bouh"]);
    expect(me(s, "p0").chats.dead).toBeUndefined();
    expect(as(s, "p0", "chat", { channel: "dead", text: "vivant" })).toBe(s);
    expect(JSON.stringify(tv(s))).not.toContain("bouh");
  });
});

describe("Loup-Garou : vote du jour public et raisonné", () => {
  const open = () => toPhase(night(make(CAST)), "vote");
  const v = (s: WwState, pid: string, data: object) => as(s, pid, "vote", data);

  it("la première voix contre quelqu'un exige une raison ; les suivantes non", () => {
    const s = open();
    expect(v(s, "p1", { target: "p0" })).toBe(s);
    expect(v(s, "p1", { target: "p0", reason: "   " })).toBe(s);
    expect(v(s, "p1", { target: "p0", reason: "pas-une-raison-rapide" }).votes).toEqual({ p1: "p0" }); // texte libre accepté
    const a = v(s, "p1", { target: "p0", reason: "silent" });
    const b = v(a, "p2", { target: "p0" });
    expect(tv(b).votes).toEqual({ p0: ["p1", "p2"] });
    expect(v(b, "p2", { target: "p0" })).toBe(b); // même cible : rien à changer
    expect(v(s, "p0", { target: "p0", reason: "silent" })).toBe(s); // pas soi-même
  });

  it("le journal annonce chaque vote avec sa raison (clé rapide ou texte nettoyé de 60 caractères)", () => {
    let s = v(open(), "p1", { target: "p0", reason: "silent" });
    s = v(s, "p2", { target: "p3", reason: `  il   a   menti ${"x".repeat(100)}` });
    const [a, b] = log(s, "ww.log.vote");
    expect(a!.args).toEqual({ voter: "p1", target: "p0", reasonKey: "ww.reason.silent" });
    expect(b!.args!.reason).toHaveLength(60);
    expect(b!.args!.reason!.startsWith("il a menti")).toBe(true);
    expect(a!.kind).toBe("vote");
  });

  it("changement et retrait : annoncés, la raison redevient obligatoire pour une cible sans voix", () => {
    let s = v(open(), "p1", { target: "p0", reason: "flip" });
    expect(v(s, "p1", { target: "p2" })).toBe(s); // p2 n'a aucune voix : raison obligatoire
    s = v(s, "p1", { target: "p2", reason: "accused" });
    expect(tv(s).votes).toEqual({ p2: ["p1"] });
    expect(log(s, "ww.log.voteChange")[0]!.args).toEqual({ voter: "p1", target: "p2", from: "p0", reasonKey: "ww.reason.accused" });
    s = v(s, "p1", { target: null });
    expect(tv(s).votes).toEqual({});
    expect(log(s, "ww.log.voteWithdraw")[0]!.args).toEqual({ voter: "p1", target: "p2" });
    expect(v(s, "p1", { target: null })).toBe(s); // rien à retirer
    expect(tv(s).progress).toEqual({ done: 0, total: 9 });
  });

  it("les votants restent visibles pendant la révélation, puis disparaissent", () => {
    let s = v(open(), "p1", { target: "p8", reason: "feeling" });
    s = fire(s);
    expect(s.phase).toBe("reveal");
    expect(tv(s).votes).toEqual({ p8: ["p1"] });
    expect(toPhase(s, "night").phase).toBe("night");
    expect(tv(toPhase(s, "night")).votes).toBeUndefined();
  });

  it("l'élection du Maire ne demande pas de raison", () => {
    const s = as(toPhase(night(toPhase(night(make(CAST)), "night")), "mayor"), "p1", "run");
    expect(as(s, "p2", "vote", { target: "p1" }).votes).toEqual({ p2: "p1" });
  });
});
