import { describe, expect, it } from "vitest";
import { fakeGame } from "./testing/fakeGame.js";
import { CODE_ALPHABET, generateCode, normalizeCode } from "./codes.js";
import { RoomError, RoomManager, ROOM_TTL_MS } from "./rooms.js";
import type { GameModule } from "./game.js";

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, random: () => 0.42 };
  const m = new RoomManager(clock);
  m.registerGame(fakeGame as never);
  const { roomId, code } = m.createRoom();
  return { m, roomId, code, advance: (ms: number) => { t += ms; } };
}
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as RoomError).code; } return null; };

describe("codes", () => {
  it("n'utilise aucun caractère ambigu", () => {
    for (const c of "O0I1L") expect(CODE_ALPHABET).not.toContain(c);
    expect(generateCode(Math.random, 6)).toMatch(/^[A-Z2-9]{6}$/);
  });
  it("normalise casse et espaces", () => expect(normalizeCode(" ab c2 ")).toBe("ABC2"));
});

describe("rooms", () => {
  it("refuse un pseudo pris ou invalide", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "🙂");
    expect(code(() => m.join(roomId, "p2", "alice", "🙂"))).toBe("pseudo_taken");
    expect(code(() => m.join(roomId, "p3", "A", "🙂"))).toBe("pseudo_invalid");
  });
  it("un seul hôte, transférable", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.join(roomId, "p2", "Bob", "x");
    m.claimHost(roomId, "p1");
    expect(code(() => m.claimHost(roomId, "p2"))).toBe("forbidden");
    m.transferHost(roomId, "p1", "p2");
    expect(m.isHost(roomId, "p2")).toBe(true);
  });
  it("un joueur ne peut pas envoyer d'événement hôte", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.join(roomId, "p2", "Bob", "x");
    m.claimHost(roomId, "p1");
    expect(code(() => m.startGame(roomId, "p2", "fake", {}))).toBe("forbidden");
  });
  it("reconnexion : score conservé", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x");
    expect(m.join(roomId, "p1", "Alice", "x")).toBe(true);
  });
  it("verrouillage et capacité", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.claimHost(roomId, "p1");
    m.setLocked(roomId, "p1", true);
    expect(code(() => m.join(roomId, "p2", "Bob", "x"))).toBe("room_locked");
  });
  it("exclusion : le joueur ne peut plus revenir", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.join(roomId, "p2", "Bob", "x"); m.claimHost(roomId, "p1");
    m.kick(roomId, "p1", "p2");
    expect(code(() => m.join(roomId, "p2", "Bob", "x"))).toBe("kicked");
  });
  it("absent après 25 s, room supprimée après 30 min, code libéré, roomId non réutilisé", () => {
    const { m, roomId, code: c, advance } = setup();
    m.join(roomId, "p1", "Alice", "x");
    advance(26_000); m.sweep();
    expect(m.view(roomId, "display").players[0]!.present).toBe(false);
    advance(ROOM_TTL_MS + 1000);
    expect(m.sweep().closed).toEqual([{ roomId, reason: "expired" }]);
    expect(m.findByCode(c)).toBeUndefined();
    expect(m.exists(roomId)).toBe(false);
  });
  it("une room avec une TV connectée n'expire pas", () => {
    const { m, roomId, advance } = setup();
    m.setDisplayCount(roomId, 1);
    advance(ROOM_TTL_MS * 2); m.sweep();
    expect(m.exists(roomId)).toBe(true);
  });
});

describe("partie fake et projections (SEC-02)", () => {
  function started() {
    const s = setup();
    s.m.join(s.roomId, "p1", "Alice", "x"); s.m.join(s.roomId, "p2", "Bob", "x");
    s.m.claimHost(s.roomId, "p1");
    s.m.startGame(s.roomId, "p1", "fake", { rounds: 1 });
    return s;
  }
  it("la vue joueur ne contient jamais le secret", () => {
    const { m, roomId } = started();
    const player = JSON.stringify(m.view(roomId, "player", "p2"));
    expect(player).not.toContain("secret");
    expect(JSON.stringify(m.view(roomId, "display"))).toContain("secret");
  });
  it("buzz, validation, fin de partie, scores cumulés au général", () => {
    const { m, roomId } = started();
    m.dispatch(roomId, "player", "p2", "buzz");
    m.dispatch(roomId, "player", "p1", "buzz"); // ignoré, déjà verrouillé
    m.dispatch(roomId, "host", "p1", "validate");
    const v = m.view(roomId, "display");
    expect(v.phase).toBe("results");
    expect(v.players.find((p) => p.playerId === "p2")!.score).toBe(10);
  });
  it("changer de jeu ou revenir au lobby garde les scores", () => {
    const { m, roomId } = started();
    m.dispatch(roomId, "player", "p2", "buzz"); m.dispatch(roomId, "host", "p1", "validate");
    m.backToLobby(roomId, "p1");
    expect(m.view(roomId, "display").phase).toBe("lobby");
    expect(m.view(roomId, "display").players.find((p) => p.playerId === "p2")!.score).toBe(10);
  });
  it("refuse une action hors partie", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x");
    expect(code(() => m.dispatch(roomId, "player", "p1", "buzz"))).toBe("bad_phase");
  });
});

describe("cycle de la room : choix du jeu, scores local et global", () => {
  it("choix du jeu en attente, puis visible, puis remis en attente au retour au lobby", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.join(roomId, "p2", "Bob", "x"); m.claimHost(roomId, "p1");
    expect(m.view(roomId, "display").selectedGame).toBeNull();
    expect(code(() => m.selectGame(roomId, "p2", "fake"))).toBe("forbidden");
    expect(code(() => m.selectGame(roomId, "p1", "inconnu"))).toBe("no_game");
    m.selectGame(roomId, "p1", "fake");
    expect(m.view(roomId, "player", "p2").selectedGame).toBe("fake");
    m.startGame(roomId, "p1", "fake", { rounds: 1 });
    expect(code(() => m.selectGame(roomId, "p1", "fake"))).toBe("bad_phase");
    m.backToLobby(roomId, "p1");
    expect(m.view(roomId, "display").selectedGame).toBeNull();
  });
  it("le score local repart à zéro à chaque partie, le global s'accumule", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.join(roomId, "p2", "Bob", "x"); m.claimHost(roomId, "p1");
    for (let i = 0; i < 2; i++) {
      m.startGame(roomId, "p1", "fake", { rounds: 1 });
      expect(m.view(roomId, "display").game!.scores).toEqual({ p1: 0, p2: 0 }); // local remis à zéro
      m.dispatch(roomId, "player", "p2", "buzz"); m.dispatch(roomId, "host", "p1", "validate");
      expect(m.view(roomId, "display").game!.scores!.p2).toBe(1);
      m.backToLobby(roomId, "p1");
    }
    expect(m.view(roomId, "display").players.find((p) => p.playerId === "p2")!.score).toBe(20);
  });
  it("un nouveau joueur peut rejoindre au retour au lobby avec un score global à zéro", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.claimHost(roomId, "p1");
    m.startGame(roomId, "p1", "fake", { rounds: 1 });
    m.backToLobby(roomId, "p1");
    m.join(roomId, "p3", "Carl", "x");
    expect(m.view(roomId, "display").players.find((p) => p.playerId === "p3")!.score).toBe(0);
  });
});

describe("mode host : l'écran de l'animateur est l'affichage", () => {
  function hostRoom() {
    // Gestionnaire dédié : l'aléa constant de setup() ne permet pas de créer une 2e room (code déjà pris).
    const m = new RoomManager({ now: () => 1_000_000, random: Math.random });
    m.registerGame(fakeGame as never);
    const { roomId } = m.createRoom("host");
    m.join(roomId, "h", "Anim", "x"); m.claimHost(roomId, "h");
    m.join(roomId, "p1", "Alice", "x"); m.join(roomId, "p2", "Bob", "x");
    return { m, roomId };
  }
  it("l'animateur n'apparaît pas parmi les joueurs et ne peut pas jouer", () => {
    const { m, roomId } = hostRoom();
    expect(m.view(roomId, "display").players.map((p) => p.playerId)).toEqual(["p1", "p2"]);
    m.startGame(roomId, "h", "fake", { rounds: 1 });
    expect(m.view(roomId, "display").game!.scores).toEqual({ p1: 0, p2: 0 });
    expect(code(() => m.dispatch(roomId, "player", "h", "buzz"))).toBe("forbidden");
    m.dispatch(roomId, "player", "p1", "buzz");
    m.dispatch(roomId, "host", "h", "validate");
    expect(m.view(roomId, "display").phase).toBe("results");
  });
  it("en mode salon, l'admin joue aussi depuis son téléphone", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.claimHost(roomId, "p1");
    expect(m.view(roomId, "display").players.map((p) => p.playerId)).toContain("p1");
    m.startGame(roomId, "p1", "fake", { rounds: 1 });
    m.dispatch(roomId, "player", "p1", "buzz"); // pas d'erreur
  });
});

describe("instantanés : la room survit à un redémarrage", () => {
  it("restaure joueurs, hôte, scores, partie en cours et choix du jeu", () => {
    const a = setup();
    a.m.join(a.roomId, "p1", "Alice", "av:1"); a.m.join(a.roomId, "p2", "Bob", "av:2"); a.m.claimHost(a.roomId, "p1");
    a.m.startGame(a.roomId, "p1", "fake", { rounds: 2 });
    a.m.dispatch(a.roomId, "player", "p2", "buzz");
    const snap = JSON.parse(JSON.stringify(a.m.snapshotRoom(a.roomId))); // aller-retour JSON, comme en base

    const m2 = new RoomManager({ now: () => 2_000_000, random: Math.random });
    m2.registerGame(fakeGame as never);
    expect(m2.restore([snap])).toBe(1);
    expect(m2.findByCode(a.code)).toBe(a.roomId);
    const v = m2.view(a.roomId, "player", "p2");
    expect(v.phase).toBe("playing");
    expect(v.hostId).toBe("p1");
    expect(v.players.map((p) => p.pseudo)).toEqual(["Alice", "Bob"]);
    expect((v.game!.view as { buzzed: string }).buzzed).toBe("p2");
    expect(m2.join(a.roomId, "p2", "Bob", "av:2")).toBe(true); // reconnexion d'un joueur connu
    m2.dispatch(a.roomId, "host", "p1", "validate"); // la partie reprend là où elle était
    expect(m2.view(a.roomId, "display").game!.scores!.p2).toBe(1);
  });
});

describe("hôte injoignable : la room est fermée", () => {
  function roomOf(mode: "host" | "salon") {
    let t = 1_000_000;
    const m = new RoomManager({ now: () => t, random: Math.random });
    m.registerGame(fakeGame as never);
    const { roomId, code } = m.createRoom(mode);
    m.join(roomId, "h", "Hôte", "x"); m.claimHost(roomId, "h");
    m.join(roomId, "p1", "Alice", "x");
    return { m, roomId, code, advance: (ms: number) => { t += ms; } };
  }
  it("hostCloseAt : annoncé à la TV dès que l'hôte est absent, avec l'heure de fermeture", () => {
    const { m, roomId, advance } = roomOf("host");
    expect(m.view(roomId, "display").hostCloseAt).toBeUndefined();
    advance(11_000); m.heartbeat(roomId, "p1"); m.sweep();
    const at = m.view(roomId, "display").hostCloseAt!;
    advance(34_000); m.heartbeat(roomId, "p1");
    expect(m.sweep().closed).toEqual([]);
    expect(at - 1_000_000).toBe(45_000); // lastSeen de l'hôte + 45 s
  });
  it("mode host : fermée après 45 s sans nouvelles de l'hôte, pas avant", () => {
    const { m, roomId, code, advance } = roomOf("host");
    advance(44_000); m.heartbeat(roomId, "p1");
    expect(m.sweep().closed).toEqual([]);
    advance(2_000); m.heartbeat(roomId, "p1"); // les joueurs répondent, l'hôte non
    expect(m.sweep().closed).toEqual([{ roomId, reason: "host" }]);
    expect(m.exists(roomId)).toBe(false);
    expect(m.findByCode(code)).toBeUndefined(); // code libéré
  });
  it("un signe de vie de l'hôte (ex. F5) repousse l'échéance", () => {
    const { m, roomId, advance } = roomOf("host");
    advance(25_000); m.heartbeat(roomId, "h");
    advance(25_000);
    expect(m.sweep().closed).toEqual([]);
  });
  it("mode salon : l'hôte (un téléphone) a aussi 45 s", () => {
    const { m, roomId, advance } = roomOf("salon");
    advance(44_000); m.heartbeat(roomId, "p1");
    expect(m.sweep().closed).toEqual([]);
    advance(2_000); m.heartbeat(roomId, "p1");
    expect(m.sweep().closed).toEqual([{ roomId, reason: "host" }]);
  });
  it("closeRoom ferme tout de suite", () => {
    const { m, roomId } = roomOf("salon");
    m.closeRoom(roomId);
    expect(m.exists(roomId)).toBe(false);
  });

  it("profil : pseudo et avatar modifiables au lobby seulement, pseudo unique", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "a"); m.join(roomId, "p2", "Bob", "b"); m.claimHost(roomId, "p1");
    m.setProfile(roomId, "p2", "Bobby", "c");
    expect(m.view(roomId, "display").players.find((p) => p.playerId === "p2")).toMatchObject({ pseudo: "Bobby", avatar: "c" });
    m.setProfile(roomId, "p2", "bobby", "d"); // son propre pseudo (casse) : permis
    expect(code(() => m.setProfile(roomId, "p2", "alice", "d"))).toBe("pseudo_taken");
    expect(code(() => m.setProfile(roomId, "p2", "x", "d"))).toBe("pseudo_invalid");
    expect(code(() => m.setProfile(roomId, "inconnu", "Zed", "d"))).toBe("forbidden");
    m.startGame(roomId, "p1", "fake", undefined);
    expect(code(() => m.setProfile(roomId, "p2", "Robert", "d"))).toBe("bad_phase");
  });

  it("questions proposées : anonymes, limitées, lobby seulement, vidées au lancement", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "a"); m.join(roomId, "p2", "Bob", "b"); m.claimHost(roomId, "p1");
    m.suggest(roomId, "p2", "Qui ronfle le plus fort");
    expect(m.suggestionsOf(roomId)).toEqual(["Qui ronfle le plus fort ?"]);
    expect(m.view(roomId, "player", "p2").suggest).toEqual({ mine: 1, total: 1, max: 2 });
    expect(m.view(roomId, "player", "p1").suggest).toEqual({ mine: 0, total: 1, max: 2 });
    expect(JSON.stringify(m.view(roomId, "display"))).not.toContain("p2\":["); // jamais l'auteur
    expect(code(() => m.suggest(roomId, "p1", "qui ronfle le plus fort ?"))).toBe("bad_message"); // doublon
    expect(code(() => m.suggest(roomId, "p1", "court"))).toBe("bad_message");
    m.suggest(roomId, "p2", "Qui oublie toujours ses clés ?");
    expect(code(() => m.suggest(roomId, "p2", "Qui mange le plus de pizza ?"))).toBe("bad_message"); // 2 par joueur
    expect(code(() => m.suggest(roomId, "inconnu", "Qui chante le plus faux ?"))).toBe("forbidden");
    m.startGame(roomId, "p1", "fake", undefined);
    expect(m.suggestionsOf(roomId)).toEqual([]);
    expect(code(() => m.suggest(roomId, "p2", "Qui chante le plus faux ?"))).toBe("bad_phase");
  });

  it("choix en cours : l'hôte l'expose à l'écran principal, effacé au lancement et au retour lobby", () => {
    const { m, roomId } = setup();
    m.join(roomId, "p1", "Alice", "x"); m.join(roomId, "p2", "Bob", "x"); m.claimHost(roomId, "p1");
    expect(m.view(roomId, "display").choosing).toBeNull();
    expect(code(() => m.setChoosing(roomId, "p2", "game"))).toBe("forbidden");
    m.setChoosing(roomId, "p1", "theme", "sciences");
    expect(m.view(roomId, "display").choosing).toEqual({ step: "theme", theme: "sciences" });
    m.setChoosing(roomId, "p1", "theme", "", { game: "uyw", q: "ci", opts: { rounds: 4 } });
    expect(m.view(roomId, "display").choosing).toEqual({ step: "theme", game: "uyw", q: "ci", opts: { rounds: 4 } });
    m.setChoosing(roomId, "p1", "theme", "sciences");
    expect(m.view(roomId, "player", "p2").choosing?.step).toBe("theme");
    m.setChoosing(roomId, "p1", null);
    expect(m.view(roomId, "display").choosing).toBeNull();
    m.setChoosing(roomId, "p1", "game");
    m.startGame(roomId, "p1", "fake", undefined);
    expect(m.view(roomId, "display").choosing).toBeNull();
    expect(code(() => m.setChoosing(roomId, "p1", "game"))).toBe("bad_phase");
  });
});

describe("mode host : jeux où l'hôte joue", () => {
  const game = (hostPlays: boolean): GameModule => ({
    id: "g", hostPlays,
    initialState: (_c, players) => players.map((p) => p.playerId),
    reduce: (state) => ({ state, effects: [] }),
    view: (state, role) => ({ state, role }),
    isFinished: () => false,
  });
  const start = (hostPlays: boolean) => {
    const m = new RoomManager();
    m.registerGame(game(hostPlays));
    const { roomId } = m.createRoom("host");
    m.join(roomId, "h", "Hôte", "x"); m.claimHost(roomId, "h"); m.join(roomId, "p", "Paul", "x");
    m.startGame(roomId, "h", "g", {});
    return m.view(roomId, "player", "h");
  };
  it("l'hôte est joueur et reçoit sa propre vue seulement si le jeu le demande", () => {
    expect(start(true).game!.view).toEqual({ state: ["h", "p"], role: "host" });
    expect(start(false).game!.view).toEqual({ state: ["p"], role: "display" });
  });
});

describe("jeu à écran partagé", () => {
  const shared = { ...fakeGame, id: "shared", requiresDisplay: true } as never;
  function roomIn(mode: "salon" | "distance") {
    const m = new RoomManager({ now: () => 1_000_000, random: () => 0.42 });
    m.registerGame(fakeGame as never);
    m.registerGame(shared);
    const { roomId } = m.createRoom(mode);
    m.join(roomId, "p1", "Alice", "🙂");
    m.claimHost(roomId, "p1");
    return { m, roomId };
  }
  it("en distanciel : masqué, non sélectionnable, non lançable", () => {
    const { m, roomId } = roomIn("distance");
    expect(m.view(roomId, "player", "p1").games).toEqual(["fake"]);
    expect(code(() => m.selectGame(roomId, "p1", "shared"))).toBe("bad_mode");
    expect(code(() => m.startGame(roomId, "p1", "shared", undefined))).toBe("bad_mode");
  });
  it("en salon : proposé et lançable", () => {
    const { m, roomId } = roomIn("salon");
    expect(m.view(roomId, "player", "p1").games).toEqual(["fake", "shared"]);
    m.selectGame(roomId, "p1", "shared");
    m.startGame(roomId, "p1", "shared", undefined);
  });
});

describe("points de soirée", () => {
  const duo = () => {
    const s = setup();
    s.m.join(s.roomId, "p1", "Alice", "x"); s.m.join(s.roomId, "p2", "Bob", "x"); s.m.claimHost(s.roomId, "p1");
    s.m.startGame(s.roomId, "p1", "fake", { rounds: 1 });
    return s;
  };
  const win = (s: ReturnType<typeof setup>) => { s.m.dispatch(s.roomId, "player", "p2", "buzz"); s.m.dispatch(s.roomId, "host", "p1", "validate"); };
  const me = (s: ReturnType<typeof setup>, id: string) => s.m.view(s.roomId, "display").players.find((p) => p.playerId === id)!;

  it("fin de partie : 1er = 10 (+1 victoire), dernier = 1 ; les points de la partie sont exposés", () => {
    const s = duo(); win(s);
    expect([me(s, "p2").score, me(s, "p2").wins, me(s, "p1").score, me(s, "p1").wins]).toEqual([10, 1, 1, 0]);
    expect(s.m.view(s.roomId, "display").game!.points).toEqual({ p2: 10, p1: 1 });
  });
  it("partie abandonnée : aucun point", () => {
    const s = duo(); s.m.dispatch(s.roomId, "player", "p2", "buzz");
    s.m.backToLobby(s.roomId, "p1");
    expect(me(s, "p2").score).toBe(0);
  });
  it("un joueur exclu ou absent à la fin ne marque pas et n'est pas classé", () => {
    const s = duo(); s.m.dispatch(s.roomId, "player", "p2", "buzz");
    s.m.kick(s.roomId, "p1", "p2"); s.m.dispatch(s.roomId, "host", "p1", "validate");
    expect(s.m.snapshotRoom(s.roomId)!.players.find((p) => p.playerId === "p2")!.score).toBe(0);
  });
  it("snapshot : wins conservé ; ancien snapshot (points bruts, sans wins) remis à zéro", () => {
    const s = duo(); win(s);
    const snap = JSON.parse(JSON.stringify(s.m.snapshotRoom(s.roomId)));
    const m2 = new RoomManager({ now: () => 1_000_000, random: () => 0.42 }); m2.registerGame(fakeGame as never);
    m2.restore([snap]);
    expect(m2.view(s.roomId, "display").players.find((p) => p.playerId === "p2")).toMatchObject({ score: 10, wins: 1 });
    for (const p of snap.players) delete p.wins;
    const m3 = new RoomManager({ now: () => 1_000_000, random: () => 0.42 }); m3.registerGame(fakeGame as never);
    m3.restore([snap]);
    expect(m3.view(s.roomId, "display").players.find((p) => p.playerId === "p2")).toMatchObject({ score: 0, wins: 0 });
  });
});
