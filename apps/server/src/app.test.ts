import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { fakeGame } from "../../../packages/core/src/testing/fakeGame.js";
import { quizGame } from "@canape/game-quiz";
import type { GameModule } from "@canape/core";
import { createApp, devToolsEnabled } from "./app.js";

type Msg = Record<string, any>;
class Client {
  ws: WebSocket; msgs: Msg[] = [];
  constructor(url: string) { this.ws = new WebSocket(url); this.ws.on("message", (d) => this.msgs.push(JSON.parse(d.toString()))); }
  open() { return new Promise<void>((r) => this.ws.on("open", () => r())); }
  send(m: Msg) { this.ws.send(JSON.stringify(m)); }
  async until(pred: (m: Msg) => boolean) {
    for (let i = 0; i < 100; i++) { const f = [...this.msgs].reverse().find(pred); if (f) return f; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error("timeout: " + JSON.stringify(this.msgs.slice(-3)));
  }
  lastView() { return [...this.msgs].reverse().find((m) => m.t === "view")?.view; }
}

let app: ReturnType<typeof createApp>;
afterEach(() => app.close());

async function boot() {
  app = createApp({ games: [fakeGame as unknown as GameModule] });
  const port = await app.listen(0);
  const url = `ws://127.0.0.1:${port}/ws`;
  const mk = async () => { const c = new Client(url); await c.open(); return c; };
  /** TV affiche un code d'association, le créateur se lie : la room naît (ENTRY-11). */
  const pairedRoom = async (tvId: string, hostId: string, pseudo = "Alice") => {
    const tv = await mk();
    tv.send({ t: "display", deviceId: tvId, secret: "s" });
    const pairing = await tv.until((m) => m.t === "pairing");
    const host = await mk();
    host.send({ t: "link", code: pairing.code, pseudo, avatar: "av:1", deviceId: hostId, secret: "sh" });
    const view = (await tv.until((m) => m.t === "view")).view;
    return { tv, host, view, pairing };
  };
  return { mk, pairedRoom };
}

describe("association TV et parcours complet", () => {
  it("la TV affiche un code à 6 chiffres, le créateur se lie et devient hôte", async () => {
    const { pairedRoom } = await boot();
    const { host, view, pairing } = await pairedRoom("tv0000000000000000", "dev-alice-000000000");
    expect(pairing.code).toMatch(/^\d{6}$/);
    expect(view.code).toMatch(/^[A-Z2-9]{5}$/); // code de room en lettres, distinct du code d'association
    expect(view.mode).toBe("salon");
    expect((await host.until((m) => m.t === "view")).view.you.role).toBe("host");
  });

  it("joue une partie, projections par rôle", async () => {
    const { mk, pairedRoom } = await boot();
    const { tv, host: a, view } = await pairedRoom("tv1000000000000000", "dev-alice-000000000");
    const b = await mk();
    b.send({ t: "join", code: view.code.toLowerCase(), pseudo: "Bob", avatar: "av:2", deviceId: "dev-bob-00000000000", secret: "sb" });
    await b.until((m) => m.t === "welcome");
    a.send({ t: "host.start", game: "fake", options: { rounds: 1 } });
    await b.until((m) => m.t === "view" && m.view.game);
    expect(JSON.stringify(b.lastView())).not.toContain("secret");
    expect(JSON.stringify(tv.lastView())).toContain("secret");
    b.send({ t: "play.act", name: "buzz" });
    await a.until((m) => m.t === "view" && m.view.game?.view.buzzed);
    b.send({ t: "host.cmd", name: "validate" });
    await b.until((m) => m.t === "error" && m.code === "forbidden");
    a.send({ t: "host.cmd", name: "validate" });
    const end = await tv.until((m) => m.t === "view" && m.view.phase === "results");
    expect(end.view.players.find((p: Msg) => p.pseudo === "Bob").score).toBe(10);
  });

  it("un code d'association ne sert qu'une fois et un code inconnu est refusé", async () => {
    const { mk, pairedRoom } = await boot();
    const { pairing } = await pairedRoom("tv2000000000000000", "dev-alice-000000000");
    const c = await mk();
    c.send({ t: "link", code: pairing.code, pseudo: "Carl", avatar: "x", deviceId: "dev-carl-00000000000", secret: "sc" });
    expect((await c.until((m) => m.t === "error")).code).toBe("room_not_found");
  });

  it("la TV retrouve sa room après rafraîchissement, secret erroné refusé", async () => {
    const { mk, pairedRoom } = await boot();
    const { view } = await pairedRoom("tv3000000000000000", "dev-alice-000000000");
    const t2 = await mk();
    t2.send({ t: "display", deviceId: "tv3000000000000000", secret: "s" });
    expect((await t2.until((m) => m.t === "view")).view.roomId).toBe(view.roomId);
    const t3 = await mk();
    t3.send({ t: "display", deviceId: "tv3000000000000000", secret: "faux" });
    expect((await t3.until((m) => m.t === "error")).code).toBe("forbidden");
  });

  it("« nouvelle room » : la TV redemande un code d'association", async () => {
    const { mk, pairedRoom } = await boot();
    await pairedRoom("tv4000000000000000", "dev-alice-000000000");
    const t2 = await mk();
    t2.send({ t: "display", deviceId: "tv4000000000000000", secret: "s", forceNew: true });
    expect((await t2.until((m) => m.t === "pairing")).code).toMatch(/^\d{6}$/);
  });

  it("reprise d'une partie par l'appareil, sans le code", async () => {
    const { mk, pairedRoom } = await boot();
    const { view } = await pairedRoom("tv5000000000000000", "dev-alice-000000000");
    const a2 = await mk();
    a2.send({ t: "resume", deviceId: "dev-alice-000000000", secret: "sh" });
    const v = (await a2.until((m) => m.t === "view")).view;
    expect(v.roomId).toBe(view.roomId);
    const intrus = await mk();
    intrus.send({ t: "resume", deviceId: "dev-alice-000000000", secret: "faux" });
    expect((await intrus.until((m) => m.t === "error")).code).toBe("forbidden");
  });

  it("« oublier cet appareil » quitte la room et révoque l'identité", async () => {
    const { mk, pairedRoom } = await boot();
    const { tv, view } = await pairedRoom("tv6000000000000000", "dev-alice-000000000");
    const b = await mk();
    b.send({ t: "join", code: view.code, pseudo: "Bob", avatar: "x", deviceId: "dev-bob-00000000000", secret: "sb" });
    await tv.until((m) => m.t === "view" && m.view.players.length === 2);
    tv.msgs.length = 0; // on n'attend que les vues postérieures au départ de Bob
    b.send({ t: "forget", deviceId: "dev-bob-00000000000", secret: "sb" });
    await tv.until((m) => m.t === "view" && m.view.players.length === 1);
    expect(app.devices.get("dev-bob-00000000000")).toBeUndefined();
    const c = await mk();
    c.send({ t: "forget", deviceId: "dev-alice-000000000", secret: "faux" });
    expect((await c.until((m) => m.t === "error")).code).toBe("forbidden");
  });

  it("l'hôte choisit le jeu : visible de tous avant le lancement", async () => {
    const { mk, pairedRoom } = await boot();
    const { tv, host, view } = await pairedRoom("tv7000000000000000", "dev-alice-000000000");
    const b = await mk();
    b.send({ t: "join", code: view.code, pseudo: "Bob", avatar: "x", deviceId: "dev-bob-00000000000", secret: "sb" });
    await b.until((m) => m.t === "welcome");
    b.send({ t: "host.select", game: "fake" });
    await b.until((m) => m.t === "error" && m.code === "forbidden");
    host.send({ t: "host.select", game: "fake" });
    await tv.until((m) => m.t === "view" && m.view.selectedGame === "fake");
    await b.until((m) => m.t === "view" && m.view.selectedGame === "fake");
  });

  it("les réactions emoji atteignent l'écran ; un emoji hors liste est rejeté", async () => {
    const { mk, pairedRoom } = await boot();
    const { tv, view } = await pairedRoom("tv8000000000000000", "dev-alice-000000000");
    const b = await mk();
    b.send({ t: "join", code: view.code, pseudo: "Bob", avatar: "x", deviceId: "dev-bob-00000000000", secret: "sb" });
    await b.until((m) => m.t === "welcome");
    b.send({ t: "emoji", emoji: "🔥" });
    const e = await tv.until((m) => m.t === "emoji");
    expect(e.emoji).toBe("🔥");
    expect(e.playerId).toMatch(/^[0-9a-f]{16}$/); // empreinte de l'identifiant d'appareil entier, pas un préfixe
    b.send({ t: "emoji", emoji: "<script>" });
    expect((await b.until((m) => m.t === "error")).code).toBe("bad_message");
    // anti-spam : au-delà de la rafale, les réactions sont ignorées
    tv.msgs.length = 0;
    for (let i = 0; i < 10; i++) b.send({ t: "emoji", emoji: "👏" });
    await new Promise((r) => setTimeout(r, 200));
    expect(tv.msgs.filter((m) => m.t === "emoji").length).toBeLessThan(10);
  });

  it("mode host : l'animateur crée la room, n'est pas listé parmi les joueurs", async () => {
    const { mk } = await boot();
    const h = await mk();
    h.send({ t: "create", mode: "host", pseudo: "Anim", avatar: "x", deviceId: "dev-anim-0000000000", secret: "sa" });
    const v = (await h.until((m) => m.t === "view")).view;
    expect(v.mode).toBe("host");
    expect(v.you.role).toBe("host");
    expect(v.players).toEqual([]);
    const p = await mk();
    p.send({ t: "join", code: v.code, pseudo: "Bob", avatar: "x", deviceId: "dev-bob-00000000000", secret: "sb" });
    expect((await h.until((m) => m.t === "view" && m.view.players.length === 1)).view.players[0].pseudo).toBe("Bob");
  });

  it("un joueur crée une room à distance et en devient l'hôte", async () => {
    const { mk } = await boot();
    const a = await mk();
    a.send({ t: "create", pseudo: "Alice", avatar: "av:1", deviceId: "dev-alice-000000000", secret: "sa" });
    const v = (await a.until((m) => m.t === "view")).view;
    expect(v.mode).toBe("distance");
    expect(v.you.role).toBe("host");
    const b = await mk();
    b.send({ t: "join", code: v.code, pseudo: "Bob", avatar: "av:2", deviceId: "dev-bob-00000000000", secret: "sb" });
    expect((await b.until((m) => m.t === "view")).view.hostId).toBe(v.hostId);
  });

  it("message invalide ignoré puis connexion coupée au-delà du seuil", async () => {
    const { mk } = await boot();
    const c = await mk();
    const closed = new Promise<number>((r) => c.ws.on("close", (code) => r(code)));
    for (let i = 0; i < 12; i++) c.ws.send("pas du json");
    expect(await closed).toBe(1008);
  });
});

describe("actualisation (F5) et redémarrage du serveur", () => {
  it("F5 de chaque appareil : la room, la partie et le rôle sont retrouvés", async () => {
    const { mk, pairedRoom } = await boot();
    const { tv, host, view } = await pairedRoom("tv9000000000000000", "dev-alice-000000000");
    const b = await mk();
    b.send({ t: "join", code: view.code, pseudo: "Bob", avatar: "x", deviceId: "dev-bob-00000000000", secret: "sb" });
    await b.until((m) => m.t === "welcome");
    host.send({ t: "host.start", game: "fake", options: { rounds: 2 } });
    await b.until((m) => m.t === "view" && m.view.phase === "playing");
    b.send({ t: "play.act", name: "buzz" });
    await host.until((m) => m.t === "view" && m.view.game?.view.buzzed);

    // F5 : les anciennes connexions tombent, de nouvelles reprennent avec l'identité de l'appareil.
    tv.ws.terminate(); host.ws.terminate(); b.ws.terminate();
    const tv2 = await mk(); tv2.send({ t: "display", deviceId: "tv9000000000000000", secret: "s" });
    const host2 = await mk(); host2.send({ t: "resume", deviceId: "dev-alice-000000000", secret: "sh" });
    const b2 = await mk(); b2.send({ t: "resume", deviceId: "dev-bob-00000000000", secret: "sb" });
    const hv = (await host2.until((m) => m.t === "view")).view;
    expect(hv.roomId).toBe(view.roomId);
    expect(hv.you.role).toBe("host");
    expect(hv.phase).toBe("playing");
    expect(hv.game.view.buzzed).toBeTruthy(); // l'état de la partie est intact
    expect((await b2.until((m) => m.t === "view")).view.you.role).toBe("player");
    expect((await tv2.until((m) => m.t === "view")).view.roomId).toBe(view.roomId);
  });

  it("F5 de l'animateur en mode host", async () => {
    const { mk } = await boot();
    const h = await mk();
    h.send({ t: "create", mode: "host", pseudo: "Anim", avatar: "x", deviceId: "dev-anim-0000000000", secret: "sa" });
    const v = (await h.until((m) => m.t === "view")).view;
    h.ws.terminate();
    const h2 = await mk();
    h2.send({ t: "resume", deviceId: "dev-anim-0000000000", secret: "sa" });
    const v2 = (await h2.until((m) => m.t === "view")).view;
    expect(v2.roomId).toBe(v.roomId);
    expect(v2.you.role).toBe("host");
    expect(v2.players).toEqual([]);
  });

  it("redémarrage du serveur : la room est restaurée depuis la base et chacun la reprend", async () => {
    const dbPath = join(mkdtempSync(join(tmpdir(), "salon-")), "salon.sqlite");
    const start = async () => {
      app = createApp({ dbPath, games: [fakeGame as unknown as GameModule] });
      const port = await app.listen(0);
      return async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    };
    let mk = await start();
    const a = await mk();
    a.send({ t: "create", pseudo: "Alice", avatar: "av:1", deviceId: "dev-alice-000000000", secret: "sa" });
    const before = (await a.until((m) => m.t === "view")).view;
    const b = await mk();
    b.send({ t: "join", code: before.code, pseudo: "Bob", avatar: "av:2", deviceId: "dev-bob-00000000000", secret: "sb" });
    await b.until((m) => m.t === "welcome");
    a.send({ t: "host.select", game: "fake" });
    await a.until((m) => m.t === "view" && m.view.selectedGame === "fake");
    await app.close();

    mk = await start(); // « docker restart » : mémoire vide, même base
    const a2 = await mk();
    a2.send({ t: "resume", deviceId: "dev-alice-000000000", secret: "sa" });
    const after = (await a2.until((m) => m.t === "view")).view;
    expect(after.roomId).toBe(before.roomId);
    expect(after.code).toBe(before.code);
    expect(after.you.role).toBe("host");
    expect(after.selectedGame).toBe("fake");
    expect(after.players.map((p: Msg) => p.pseudo).sort()).toEqual(["Alice", "Bob"]);
  });
});

describe("hôte injoignable", () => {
  async function bootClock() {
    let t = 5_000_000;
    app = createApp({ games: [fakeGame as unknown as GameModule], sweepMs: 20, clock: { now: () => t, random: Math.random } });
    const port = await app.listen(0);
    const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    return { mk, advance: (ms: number) => { t += ms; } };
  }

  it("mode host : l'hôte disparaît 45 s, tout le monde est déconnecté avec un message clair", async () => {
    const { mk, advance } = await bootClock();
    const h = await mk();
    h.send({ t: "create", mode: "host", pseudo: "Anim", avatar: "x", deviceId: "dev-anim-0000000000", secret: "sa" });
    const v = (await h.until((m) => m.t === "view")).view;
    const p = await mk();
    p.send({ t: "join", code: v.code, pseudo: "Bob", avatar: "x", deviceId: "dev-bob-00000000000", secret: "sb" });
    await p.until((m) => m.t === "welcome");
    h.ws.terminate(); // l'hôte ne répond plus
    advance(46_000);
    const err = await p.until((m) => m.t === "error" && m.code === "room_closed");
    expect(err.message).toContain("hôte");
    expect(app.devices.get("dev-bob-00000000000")!.roomId).toBeNull(); // appareil détaché
    expect(app.rooms.exists(v.roomId)).toBe(false);
    const late = await mk(); // le code est libéré : on ne peut plus rejoindre
    late.send({ t: "join", code: v.code, pseudo: "Zoe", avatar: "x", deviceId: "dev-zoe-00000000000", secret: "sz" });
    expect((await late.until((m) => m.t === "error")).code).toBe("room_not_found");
  });

  it("la TV est déconnectée de la room et redemande un code d'association", async () => {
    const { mk, advance } = await bootClock();
    const tv = await mk();
    tv.send({ t: "display", deviceId: "tvA000000000000000", secret: "s" });
    const pairing = await tv.until((m) => m.t === "pairing");
    const host = await mk();
    host.send({ t: "link", code: pairing.code, pseudo: "Alice", avatar: "x", deviceId: "dev-alice-000000000", secret: "sh" });
    await tv.until((m) => m.t === "view");
    tv.msgs.length = 0;
    host.ws.terminate();
    advance(46_000); // salon : l'hôte est un téléphone, 45 s de grâce
    await tv.until((m) => m.t === "error" && m.code === "room_closed");
    expect((await tv.until((m) => m.t === "pairing")).code).toMatch(/^\d{6}$/);
  });

  it("l'hôte qui quitte volontairement ferme la room pour tous", async () => {
    const { mk } = await bootClock();
    const h = await mk();
    h.send({ t: "create", pseudo: "Alice", avatar: "x", deviceId: "dev-alice-000000000", secret: "sa" });
    const v = (await h.until((m) => m.t === "view")).view;
    const p = await mk();
    p.send({ t: "join", code: v.code, pseudo: "Bob", avatar: "x", deviceId: "dev-bob-00000000000", secret: "sb" });
    await p.until((m) => m.t === "welcome");
    h.send({ t: "leave" });
    await p.until((m) => m.t === "error" && m.code === "room_closed");
  });
});

describe("quiz en ligne", () => {
  it("lancement avec minuteur, réponses des joueurs, bonnes réponses cachées puis révélées avec les votes", async () => {
    app = createApp({ games: [fakeGame as unknown as GameModule, quizGame as unknown as GameModule] });
    const port = await app.listen(0);
    const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    const host = await mk();
    host.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-alice-000000000", secret: "sa" });
    const v = (await host.until((m) => m.t === "view")).view;
    expect(v.games).toContain("quiz");
    const bob = await mk();
    bob.send({ t: "join", code: v.code, pseudo: "Bob", avatar: "panda", deviceId: "dev-bob-00000000000", secret: "sb" });
    await bob.until((m) => m.t === "welcome");
    host.send({ t: "host.start", game: "quiz", options: { themeId: "sciences", count: 2, seconds: 30 } });
    const started = await bob.until((m) => m.t === "view" && m.view.game?.id === "quiz");
    expect(started.view.game.view.phase).toBe("intro"); // 5 s de lecture : question seule, pas d'options
    expect(started.view.game.view.question.choices).toEqual([]);
    host.send({ t: "host.cmd", name: "skip" }); // l'hôte passe la lecture : options et chrono
    const open = await bob.until((m) => m.t === "view" && m.view.game?.view.phase === "question");
    const g = open.view.game.view;
    expect(g.question.correct).toBeUndefined(); // pas de fuite avant la révélation
    expect(g.seconds).toBeGreaterThanOrEqual(5); // le temps vient de la question (JSON), pas d'un réglage
    // Bob répond ; l'hôte (joueur lui aussi en mode distance) répond : fin anticipée.
    const n = g.question.choices.length;
    bob.send({ t: "play.act", name: "answer", data: { choices: [0] } });
    host.send({ t: "play.act", name: "answer", data: { choices: [n - 1] } });
    const rev = await bob.until((m) => m.t === "view" && m.view.game?.view.phase === "reveal");
    const rv = rev.view.game.view;
    expect(rv.question.correct.length).toBeGreaterThan(0);
    expect(rv.counts.reduce((a: number, b: number) => a + b, 0)).toBeGreaterThanOrEqual(2);
    // Seul l'hôte peut passer à la suite.
    bob.send({ t: "host.cmd", name: "next" });
    await bob.until((m) => m.t === "error");
    host.send({ t: "host.cmd", name: "next" });
    await bob.until((m) => m.t === "view" && m.view.game?.view.phase === "summary"); // puis 3 s de récapitulatif avant la question 2
  });

  it("choix en cours chez l'hôte visible des autres ; passer le récapitulatif enchaîne sur la question suivante", async () => {
    app = createApp({ games: [fakeGame as unknown as GameModule, quizGame as unknown as GameModule] });
    const port = await app.listen(0);
    const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    const host = await mk();
    host.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-alice-000000001", secret: "sa" });
    const v = (await host.until((m) => m.t === "view")).view;
    const bob = await mk();
    bob.send({ t: "join", code: v.code, pseudo: "Bob", avatar: "panda", deviceId: "dev-bob-00000000001", secret: "sb" });
    await bob.until((m) => m.t === "welcome");
    // Seul l'hôte peut ouvrir l'assistant ; les autres voient l'étape et le thème survolé.
    bob.send({ t: "host.choosing", step: "game" });
    await bob.until((m) => m.t === "error");
    host.send({ t: "host.choosing", step: "theme", theme: "sciences" });
    const seen = await bob.until((m) => m.t === "view" && m.view.choosing?.step === "theme");
    expect(seen.view.choosing.theme).toBe("sciences");
    // Lancement : le choix en cours disparaît.
    host.send({ t: "host.start", game: "quiz", options: { themeId: "sciences" } });
    const started = await bob.until((m) => m.t === "view" && m.view.game?.id === "quiz");
    expect(started.view.choosing).toBeNull();
    host.send({ t: "host.cmd", name: "skip" }); // fin de la lecture
    await bob.until((m) => m.t === "view" && m.view.game?.view.phase === "question");
    host.send({ t: "host.cmd", name: "skip" }); // révélation
    await bob.until((m) => m.t === "view" && m.view.game?.view.phase === "reveal");
    host.send({ t: "host.cmd", name: "skip" }); // « passer les résultats » : question suivante tout de suite
    const next = await bob.until((m) => m.t === "view" && m.view.game?.view.index === 1);
    expect(next.view.game.view.phase).toBe("intro");
  });
});

describe("durcissement (relecture de code)", () => {
  it("deux appareils au même préfixe d'identifiant ne partagent pas le même joueur", async () => {
    app = createApp({ games: [fakeGame as unknown as GameModule] });
    const port = await app.listen(0);
    const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    const host = await mk();
    host.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-alice-0000000000001", secret: "sa" });
    const v = (await host.until((m) => m.t === "view")).view;
    const spy = await mk();
    // Même préfixe de 16 caractères que l'hôte, autre secret : ce doit être un NOUVEAU joueur, pas l'hôte.
    spy.send({ t: "join", code: v.code, pseudo: "Mallory", avatar: "panda", deviceId: "dev-alice-0000000000002", secret: "sx" });
    const w = await spy.until((m) => m.t === "welcome");
    expect(w.playerId).not.toBe(v.hostId);
    const view = (await spy.until((m) => m.t === "view" && m.view.players.length === 2)).view;
    expect(view.you.role).toBe("player");
  });
  it("un join qui échoue ne fait pas quitter l'ancienne room", async () => {
    app = createApp({ games: [fakeGame as unknown as GameModule] });
    const port = await app.listen(0);
    const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    const a = await mk();
    a.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-alice-0000000000011", secret: "sa" });
    const va = (await a.until((m) => m.t === "view")).view;
    const b = await mk();
    b.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-zoe-000000000000011", secret: "sz" });
    const vb = (await b.until((m) => m.t === "view")).view;
    const c = await mk();
    c.send({ t: "join", code: va.code, pseudo: "Bob", avatar: "panda", deviceId: "dev-bob-0000000000000011", secret: "sb" });
    await c.until((m) => m.t === "welcome");
    // Bob tente de rejoindre la room de Zoé avec un pseudo déjà pris par... (Alice est le pseudo de l'hôte de B) → échec.
    c.send({ t: "join", code: vb.code, pseudo: "Alice", avatar: "panda", deviceId: "dev-bob-0000000000000011", secret: "sb" });
    await c.until((m) => m.t === "error");
    // Bob est toujours dans la room d'Alice.
    expect(app.rooms.hasPlayer(va.roomId, (await c.until((m) => m.t === "welcome")).playerId)).toBe(true);
  });
  it("un hôte qui quitte son ancienne room en créant une autre la ferme pour tous", async () => {
    app = createApp({ games: [fakeGame as unknown as GameModule] });
    const port = await app.listen(0);
    const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    const a = await mk();
    a.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-alice-0000000000021", secret: "sa" });
    const va = (await a.until((m) => m.t === "view")).view;
    const b = await mk();
    b.send({ t: "join", code: va.code, pseudo: "Bob", avatar: "panda", deviceId: "dev-bob-0000000000000021", secret: "sb" });
    await b.until((m) => m.t === "welcome");
    const a2 = await mk();
    a2.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-alice-0000000000021", secret: "sa" });
    const closed = await b.until((m) => m.t === "error" && m.code === "room_closed");
    expect(closed.code).toBe("room_closed");
    expect(app.rooms.exists(va.roomId)).toBe(false);
  });
  it("les options du client ne peuvent pas fournir de banque de questions", async () => {
    app = createApp({ games: [fakeGame as unknown as GameModule, quizGame as unknown as GameModule] });
    const port = await app.listen(0);
    const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
    const host = await mk();
    host.send({ t: "create", mode: "distance", pseudo: "Alice", avatar: "renard", deviceId: "dev-alice-0000000000031", secret: "sa" });
    await host.until((m) => m.t === "view");
    const evil = [{ id: "x", name: "x", emoji: "x", hue: 1, questions: [{ id: "q", text: "Piégée ?", choices: [{ text: "a" }, { text: "b" }], correct: [0], seconds: 10 }] }];
    host.send({ t: "host.start", game: "quiz", options: { themes: evil, count: "x" } });
    const g = (await host.until((m) => m.t === "view" && m.view.game?.id === "quiz")).view.game.view;
    expect(g.question.text).not.toBe("Piégée ?");
    expect(g.total).toBeGreaterThan(1);
  });
});


describe("/api/dev/audio (outil de test, désactivé par défaut)", () => {
  const call = async (env: string | undefined, path: string) => {
    const old = process.env.SALON_DEV_TOOLS;
    if (env === undefined) delete process.env.SALON_DEV_TOOLS; else process.env.SALON_DEV_TOOLS = env;
    try {
      app = createApp({ games: [fakeGame as unknown as GameModule] });
      const port = await app.listen(0);
      return await fetch(`http://127.0.0.1:${port}${path}`);
    } finally { if (old === undefined) delete process.env.SALON_DEV_TOOLS; else process.env.SALON_DEV_TOOLS = old; }
  };
  it("absent par défaut", async () => { expect((await call(undefined, "/api/dev/audio?url=https://exemple.com/a.mp3")).status).toBe(404); });
  it("actif : source manquante = 400, adresse locale refusée", async () => {
    expect((await call("1", "/api/dev/audio")).status).toBe(400);
    await app.close();
    expect((await call("1", "/api/dev/audio?url=" + encodeURIComponent("http://127.0.0.1/a.mp3"))).status).toBe(502);
  });
});

describe("outils de test /dev", () => {
  it("actifs seulement avec SALON_DEV_TOOLS=1 et jamais en production", () => {
    expect(devToolsEnabled({})).toBe(false);
    expect(devToolsEnabled({ SALON_DEV_TOOLS: "1" })).toBe(true);
    expect(devToolsEnabled({ SALON_DEV_TOOLS: "1", NODE_ENV: "development" })).toBe(true);
    expect(devToolsEnabled({ SALON_DEV_TOOLS: "1", NODE_ENV: "production" })).toBe(false);
    expect(devToolsEnabled({ SALON_DEV_TOOLS: "true" })).toBe(false);
  });
});

describe("dev.bots (outil de test)", () => {
  it("ajoute exactement n bots à chaque demande, sans remplir la room", async () => {
    const old = process.env.SALON_DEV_TOOLS;
    process.env.SALON_DEV_TOOLS = "1";
    try {
      const { pairedRoom } = await boot();
      const { tv, host } = await pairedRoom("tv2000000000000000", "dev-alice-000000001");
      host.send({ t: "dev.bots", n: 2 });
      await tv.until((m) => m.t === "view" && m.view.players.length === 3);
      host.send({ t: "dev.bots", n: 1 });
      const v = (await tv.until((m) => m.t === "view" && m.view.players.length === 4)).view;
      expect(new Set(v.players.map((p: { pseudo: string }) => p.pseudo)).size).toBe(4); // pseudos distincts
      await new Promise((r) => setTimeout(r, 100));
      expect(tv.lastView().players.length).toBe(4);
    } finally { if (old === undefined) delete process.env.SALON_DEV_TOOLS; else process.env.SALON_DEV_TOOLS = old; }
  });
});
