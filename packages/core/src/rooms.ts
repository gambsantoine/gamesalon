import { eveningPoints, type EveningGain } from "./evening.js";
import type { Ctx, Effect, GameEvent, GameModule, Player, Role } from "./game.js";
import { generateCode, normalizeCode, randomId } from "./codes.js";
import type { ChoosingState, ErrorCode, PlayerInfo, RoomMode, RoomPhase, RoomView } from "./protocol.js";
import { PSEUDO_MAX, PSEUDO_MIN, SUGGEST_MAX_EACH, SUGGEST_MAX_LEN, SUGGEST_MAX_TOTAL, SUGGEST_MIN_LEN } from "./protocol.js";

export const ROOM_TTL_MS = 30 * 60 * 1000;
/** Un joueur sans signe de vie depuis ce délai est marqué « absent » (le serveur ping toutes les 3 s). */
export const ABSENT_AFTER_MS = 10 * 1000;
/** Hôte injoignable : la room est fermée après 45 s sans nouvelles (écran de l'hôte ou téléphone). */
export const HOST_GRACE_HOST_MODE_MS = 45 * 1000;
export const HOST_GRACE_MS = 45 * 1000;
export const DEFAULT_CAPACITY = 24;

/** Etat d'une room sérialisable (JSON) : base de la reprise après redémarrage du serveur (OPS-01). */
export interface RoomSnapshot {
  roomId: string; code: string; mode: RoomMode; phase: RoomPhase; locked: boolean; capacity: number;
  hostId: string | null; selectedGame: string | null;
  players: { playerId: string; pseudo: string; avatar: string; score: number; wins?: number; kicked: boolean }[];
  game?: { id: string; state: unknown };
}

export class RoomError extends Error {
  constructor(public code: ErrorCode, message: string) {
    super(message);
  }
}

interface PlayerRec extends Player {
  score: number;
  wins: number;
  present: boolean;
  lastSeen: number;
  kicked: boolean;
}

interface Room {
  roomId: string;
  code: string;
  mode: RoomMode;
  phase: RoomPhase;
  locked: boolean;
  capacity: number;
  hostId: string | null;
  selectedGame: string | null;
  /** Éphémère (non persisté) : étape du choix en cours chez l'hôte. */
  choosing: ChoosingState | null;
  players: Map<string, PlayerRec>;
  /** Éphémère : questions proposées au lobby, par joueur (l'auteur n'est jamais diffusé). */
  suggestions: Map<string, string[]>;
  game?: { module: GameModule; state: unknown };
  /** Points de soirée de la dernière partie terminée (affichage des résultats ; non persisté). */
  gains?: Record<string, number>;
  /** Dernière fois qu'au moins une connexion était active. */
  lastConnected: number;
  displays: number;
}

export interface Clock {
  now(): number;
  random(): number;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private byCode = new Map<string, string>();
  /** roomId déjà utilisés : jamais réattribués. */
  private usedRoomIds = new Set<string>();
  private games = new Map<string, GameModule>();

  constructor(private clock: Clock = { now: () => Date.now(), random: Math.random }) {}

  registerGame(game: GameModule): void {
    this.games.set(game.id, game);
  }

  private ctx(): Ctx {
    return { now: this.clock.now(), random: this.clock.random };
  }

  /** En mode « host », l'écran de l'admin est l'affichage : l'admin n'est pas un joueur, sauf si le jeu en cours le fait jouer. */
  private hostPlays(room: Room, module = room.game?.module): boolean {
    return room.mode !== "host" || module?.hostPlays === true;
  }

  private isPlayer(room: Room, p: PlayerRec, module?: GameModule): boolean {
    return !p.kicked && (this.hostPlays(room, module) || p.playerId !== room.hostId);
  }

  private get(roomId: string): Room {
    const room = this.rooms.get(roomId);
    if (!room || room.phase === "closed") throw new RoomError("room_not_found", "Room introuvable");
    return room;
  }

  createRoom(mode: RoomMode = "salon"): { roomId: string; code: string } {
    let roomId = randomId(16);
    while (this.usedRoomIds.has(roomId)) roomId = randomId(16);
    this.usedRoomIds.add(roomId);
    let code = generateCode(this.clock.random);
    while (this.byCode.has(code)) code = generateCode(this.clock.random);
    this.rooms.set(roomId, {
      roomId, code, mode, phase: "lobby", locked: false, capacity: DEFAULT_CAPACITY,
      hostId: null, selectedGame: null, choosing: null, players: new Map(), suggestions: new Map(), lastConnected: this.clock.now(), displays: 0,
    });
    this.byCode.set(code, roomId);
    return { roomId, code };
  }

  findByCode(input: string): string | undefined {
    const id = this.byCode.get(normalizeCode(input));
    return id && this.rooms.get(id)?.phase !== "closed" ? id : undefined;
  }

  exists(roomId: string): boolean {
    const r = this.rooms.get(roomId);
    return !!r && r.phase !== "closed";
  }

  /** Ajoute ou rattache un joueur. Retourne true si c'est une reconnexion. */
  join(roomId: string, playerId: string, pseudo: string, avatar: string): boolean {
    const room = this.get(roomId);
    const existing = room.players.get(playerId);
    if (existing) {
      if (existing.kicked) throw new RoomError("kicked", "Tu as été exclu de cette room");
      existing.present = true;
      existing.lastSeen = this.clock.now();
      this.touch(room);
      return true;
    }
    const clean = pseudo.trim();
    if (clean.length < PSEUDO_MIN || clean.length > PSEUDO_MAX)
      throw new RoomError("pseudo_invalid", `Pseudo de ${PSEUDO_MIN} à ${PSEUDO_MAX} caractères`);
    for (const p of room.players.values())
      if (p.pseudo.toLowerCase() === clean.toLowerCase()) throw new RoomError("pseudo_taken", "Pseudo déjà pris");
    if (room.locked) throw new RoomError("room_locked", "Room verrouillée");
    if (room.players.size >= room.capacity) throw new RoomError("room_full", "Room pleine");
    room.players.set(playerId, {
      playerId, pseudo: clean, avatar, score: 0, wins: 0, present: true, lastSeen: this.clock.now(), kicked: false,
    });
    this.touch(room);
    return false;
  }

  /** Change le pseudo et l'avatar d'un joueur : seulement tant que la partie n'est pas lancée (lobby). */
  setProfile(roomId: string, playerId: string, pseudo: string, avatar: string): void {
    const room = this.get(roomId);
    const p = room.players.get(playerId);
    if (!p || p.kicked) throw new RoomError("forbidden", "Réservé aux joueurs");
    if (room.phase !== "lobby") throw new RoomError("bad_phase", "Le profil se change dans le lobby");
    const clean = pseudo.trim();
    if (clean.length < PSEUDO_MIN || clean.length > PSEUDO_MAX)
      throw new RoomError("pseudo_invalid", `Pseudo de ${PSEUDO_MIN} à ${PSEUDO_MAX} caractères`);
    for (const o of room.players.values())
      if (o !== p && o.pseudo.toLowerCase() === clean.toLowerCase()) throw new RoomError("pseudo_taken", "Pseudo déjà pris");
    p.pseudo = clean;
    p.avatar = avatar;
    this.touch(room);
  }

  /** Un joueur propose une question pour la prochaine partie (lobby seulement, anonyme). */
  suggest(roomId: string, playerId: string, text: string): void {
    const room = this.get(roomId);
    const p = room.players.get(playerId);
    if (!p || p.kicked) throw new RoomError("forbidden", "Réservé aux joueurs");
    if (room.phase !== "lobby") throw new RoomError("bad_phase", "Les questions se proposent dans le lobby");
    let t = text.replace(/\s+/g, " ").trim();
    if (t.length < SUGGEST_MIN_LEN || t.length > SUGGEST_MAX_LEN) throw new RoomError("bad_message", `Question de ${SUGGEST_MIN_LEN} à ${SUGGEST_MAX_LEN} caractères`);
    if (!/[?？]$/.test(t)) t = `${t.replace(/[.!…]+$/, "")} ?`;
    const all = [...room.suggestions.values()].flat();
    const mine = room.suggestions.get(playerId) ?? [];
    if (mine.length >= SUGGEST_MAX_EACH) throw new RoomError("bad_message", `${SUGGEST_MAX_EACH} questions maximum par joueur`);
    if (all.length >= SUGGEST_MAX_TOTAL) throw new RoomError("bad_message", "Assez de questions pour cette soirée");
    if (all.some((q) => q.toLowerCase() === t.toLowerCase())) throw new RoomError("bad_message", "Cette question existe déjà");
    room.suggestions.set(playerId, [...mine, t]);
    this.touch(room);
  }

  /** Les questions proposées (sans auteur), à passer au jeu au lancement. */
  suggestionsOf(roomId: string): string[] {
    return [...(this.rooms.get(roomId)?.suggestions.values() ?? [])].flat();
  }

  hasPlayer(roomId: string, playerId: string): boolean {
    return this.rooms.get(roomId)?.players.has(playerId) ?? false;
  }

  isHost(roomId: string, playerId?: string): boolean {
    return !!playerId && this.rooms.get(roomId)?.hostId === playerId;
  }

  setDisplayCount(roomId: string, n: number): void {
    const room = this.rooms.get(roomId);
    if (room) { room.displays = n; this.touch(room); }
  }

  /** Premier demandeur d'une room sans hôte. */
  claimHost(roomId: string, playerId: string): void {
    const room = this.get(roomId);
    if (!room.players.has(playerId)) throw new RoomError("forbidden", "Inconnu dans la room");
    if (room.hostId && room.hostId !== playerId) throw new RoomError("forbidden", "Il y a déjà un hôte");
    room.hostId = playerId;
  }

  transferHost(roomId: string, by: string, to: string): void {
    const room = this.get(roomId);
    this.requireHost(room, by);
    if (!room.players.has(to)) throw new RoomError("forbidden", "Joueur inconnu");
    room.hostId = to;
    room.choosing = null; // le choix en cours appartenait à l'ancien hôte
  }

  kick(roomId: string, by: string, target: string): void {
    const room = this.get(roomId);
    this.requireHost(room, by);
    const p = room.players.get(target);
    if (!p || target === by) throw new RoomError("forbidden", "Cible invalide");
    p.kicked = true;
    p.present = false;
  }

  setLocked(roomId: string, by: string, locked: boolean): void {
    const room = this.get(roomId);
    this.requireHost(room, by);
    room.locked = locked;
  }

  /** ROOM-06 : l'hôte rattache un nouvel appareil à un joueur « absent ». */
  reattach(roomId: string, by: string, fromPlayerId: string, toPlayerId: string): void {
    const room = this.get(roomId);
    this.requireHost(room, by);
    // Pendant une partie, le jeu garde l'ancien identifiant (joueurs, réponses, points) : on ne rattache qu'au lobby.
    if (room.phase === "playing") throw new RoomError("bad_phase", "Rattachement impossible pendant une partie");
    const old = room.players.get(fromPlayerId);
    const fresh = room.players.get(toPlayerId);
    if (!old || old.kicked || old.present || !fresh || fromPlayerId === toPlayerId)
      throw new RoomError("forbidden", "Rattachement impossible");
    fresh.score = old.score;
    fresh.wins = old.wins;
    room.players.delete(fromPlayerId);
    if (room.hostId === fromPlayerId) room.hostId = toPlayerId;
  }

  leave(roomId: string, playerId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.players.delete(playerId);
    if (room.hostId === playerId) room.hostId = null;
  }

  private requireHost(room: Room, playerId: string): void {
    if (room.hostId !== playerId) throw new RoomError("forbidden", "Réservé à l'hôte");
  }

  private touch(room: Room): void {
    room.lastConnected = this.clock.now();
  }

  // ---- Jeu -------------------------------------------------------------

  private playable(room: Room, module: GameModule): boolean {
    return !(module.requiresDisplay && room.mode === "distance");
  }

  private requirePlayable(room: Room, module: GameModule): void {
    if (!this.playable(room, module)) throw new RoomError("bad_mode", "Ce jeu demande un écran partagé (télé ou PC)");
  }

  /** Choix du jeu par l'hôte dans le lobby : visible de tous avant le lancement. */
  selectGame(roomId: string, by: string, gameId: string): void {
    const room = this.get(roomId);
    this.requireHost(room, by);
    if (room.phase !== "lobby") throw new RoomError("bad_phase", "Le choix se fait dans le lobby");
    const module = this.games.get(gameId);
    if (!module) throw new RoomError("no_game", "Jeu inconnu");
    this.requirePlayable(room, module);
    room.selectedGame = gameId;
  }

  /** L'hôte ouvre ou ferme son assistant de choix (jeu, thème) : visible de l'écran principal. */
  setChoosing(roomId: string, by: string, step: "game" | "theme" | "settings" | null, theme?: string, extra: Omit<ChoosingState, "step" | "theme"> = {}): void {
    const room = this.get(roomId);
    this.requireHost(room, by);
    if (room.phase !== "lobby") { if (step === null) return; throw new RoomError("bad_phase", "Le choix se fait dans le lobby"); } // fermer après le lancement : sans effet
    room.choosing = step ? { step, ...(theme ? { theme } : {}), ...(extra.game ? { game: extra.game } : {}), ...(extra.q ? { q: extra.q } : {}), ...(extra.more ? { more: extra.more } : {}), ...(extra.opts ? { opts: extra.opts } : {}) } : null;
  }

  startGame(roomId: string, by: string, gameId: string, options: unknown): Effect[] {
    const room = this.get(roomId);
    this.requireHost(room, by);
    const module = this.games.get(gameId);
    if (!module) throw new RoomError("no_game", "Jeu inconnu");
    this.requirePlayable(room, module);
    const players = [...room.players.values()].filter((p) => this.isPlayer(room, p, module));
    if (module.maxPlayers && players.length > module.maxPlayers) throw new RoomError("bad_message", `${module.maxPlayers} joueurs maximum pour ce jeu`);
    if (module.minPlayers && players.length < module.minPlayers) throw new RoomError("bad_message", `Il faut au moins ${module.minPlayers} joueurs pour ce jeu`);
    // On construit le nouvel état AVANT de fermer l'ancienne partie : une configuration invalide ne laisse pas la room sans jeu.
    const state = module.initialState(options as never, players, this.ctx());
    if (room.game) this.closeGame(room);
    room.game = { module, state };
    room.suggestions.clear();
    room.selectedGame = gameId;
    room.choosing = null;
    room.phase = "playing";
    return module.start?.(room.game.state as never, this.ctx()) ?? [];
  }

  /** Événement hôte, joueur ou minuteur. Retourne les effets à exécuter. */
  dispatch(roomId: string, from: "host" | "player" | "timer", playerId: string | undefined, name: string, data?: unknown): Effect[] {
    const room = this.get(roomId);
    if (from === "host") this.requireHost(room, playerId ?? "");
    if (from === "player" && (!playerId || !room.players.get(playerId))) throw new RoomError("forbidden", "Joueur inconnu");
    if (from === "player" && playerId === room.hostId && !this.hostPlays(room))
      throw new RoomError("forbidden", "L'animateur ne joue pas depuis cet écran : rejoins avec un second appareil");
    if (!room.game || room.phase !== "playing") throw new RoomError("bad_phase", "Aucune partie en cours");
    const event: GameEvent = { from, playerId, name, data };
    const res = room.game.module.reduce(room.game.state, event, this.ctx());
    room.game.state = res.state;
    if (room.game.module.isFinished(res.state)) {
      this.applyScores(room);
      room.phase = "results";
    }
    return res.effects;
  }

  /** Retour au lobby, à tout moment, par l'hôte (ROOM-09 : scores conservés). */
  backToLobby(roomId: string, by: string): void {
    const room = this.get(roomId);
    this.requireHost(room, by);
    if (room.game) this.closeGame(room);
    room.choosing = null;
    room.selectedGame = null; // retour au lobby : le choix du jeu est de nouveau en attente
    room.phase = "lobby";
  }

  private closeGame(room: Room): void {
    room.game = undefined; // partie abandonnée : aucun point de soirée
    room.gains = undefined;

  }

  /** Points de soirée de la partie : seuls les joueurs présents et non exclus comptent. */
  private eveningOf(room: Room): Record<string, EveningGain> {
    const g = room.game;
    if (!g?.module.scores) return {};
    return eveningPoints(g.module.scores(g.state), (id) => { const p = room.players.get(id); return !!p && p.present && !p.kicked; }, g.module.winners?.(g.state));
  }

  private applyScores(room: Room): void {
    const gains = this.eveningOf(room);
    room.gains = Object.fromEntries(Object.entries(gains).map(([id, g]) => [id, g.points]));
    for (const [id, gain] of Object.entries(gains)) {
      const p = room.players.get(id)!;
      p.score += gain.points;
      if (gain.win) p.wins++;
    }
  }

  // ---- Instantanés ----------------------------------------------------------

  snapshotRoom(roomId: string): RoomSnapshot | undefined {
    const r = this.rooms.get(roomId);
    if (!r || r.phase === "closed") return undefined;
    return {
      roomId: r.roomId, code: r.code, mode: r.mode, phase: r.phase, locked: r.locked, capacity: r.capacity,
      hostId: r.hostId, selectedGame: r.selectedGame,
      players: [...r.players.values()].map(({ playerId, pseudo, avatar, score, wins, kicked }) => ({ playerId, pseudo, avatar, score, wins, kicked })),
      game: r.game ? { id: r.game.module.id, state: r.game.state } : undefined,
    };
  }

  /** Recharge des rooms. Tous les joueurs sont « absents » jusqu'à leur reconnexion ; la room garde 30 min de grâce. */
  /** Après `restore` : minuteurs à réarmer pour les parties en cours (un minuteur échu se déclenche aussitôt). */
  resumeEffects(): { roomId: string; effects: Effect[] }[] {
    const out: { roomId: string; effects: Effect[] }[] = [];
    for (const room of this.rooms.values()) {
      if (room.phase !== "playing" || !room.game?.module.resume) continue;
      out.push({ roomId: room.roomId, effects: room.game.module.resume(room.game.state as never, this.ctx()) });
    }
    return out;
  }

  restore(snaps: RoomSnapshot[]): number {
    let n = 0;
    for (const sn of snaps) {
      if (this.rooms.has(sn.roomId)) continue;
      const module = sn.game ? this.games.get(sn.game.id) : undefined;
      const now = this.clock.now();
      const room: Room = {
        roomId: sn.roomId, code: sn.code, mode: sn.mode, phase: module || !sn.game ? sn.phase : "lobby",
        locked: sn.locked, capacity: sn.capacity, hostId: sn.hostId, selectedGame: sn.selectedGame, choosing: null,
        players: new Map(sn.players.map((p) => [p.playerId, { ...p, score: p.wins === undefined ? 0 : p.score, wins: p.wins ?? 0, present: false, lastSeen: now }])),
        game: sn.game && module ? { module, state: sn.game.state } : undefined,
        suggestions: new Map(), lastConnected: now, displays: 0,
      };
      this.rooms.set(sn.roomId, room);
      this.usedRoomIds.add(sn.roomId);
      this.byCode.set(sn.code, sn.roomId);
      n++;
    }
    return n;
  }

  // ---- Présence, expiration ---------------------------------------------

  heartbeat(roomId: string, playerId: string): void {
    const room = this.rooms.get(roomId);
    const p = room?.players.get(playerId);
    if (room && p && !p.kicked) { p.present = true; p.lastSeen = this.clock.now(); this.touch(room); }
  }

  /** Ferme une room tout de suite : le code est libéré, le roomId reste réservé. */
  closeRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || room.phase === "closed") return;
    room.phase = "closed";
    this.byCode.delete(room.code);
  }

  /**
   * À appeler périodiquement. Marque les absents, ferme les rooms dont l'hôte ne répond plus
   * ou qui n'ont plus personne depuis 30 min. `changed` = rooms dont la présence a bougé.
   */
  sweep(): { closed: { roomId: string; reason: "host" | "expired" }[]; changed: string[] } {
    const now = this.clock.now();
    const closed: { roomId: string; reason: "host" | "expired" }[] = [];
    const changed: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.phase === "closed") continue;
      let flipped = false;
      for (const p of room.players.values()) {
        if (p.present && now - p.lastSeen > ABSENT_AFTER_MS) { p.present = false; flipped = true; }
      }
      const host = room.hostId ? room.players.get(room.hostId) : undefined;
      const grace = room.mode === "host" ? HOST_GRACE_HOST_MODE_MS : HOST_GRACE_MS;
      if (host && now - host.lastSeen > grace) {
        this.closeRoom(room.roomId);
        closed.push({ roomId: room.roomId, reason: "host" });
        continue;
      }
      const anyone = room.displays > 0 || [...room.players.values()].some((p) => p.present);
      if (anyone) room.lastConnected = now;
      else if (now - room.lastConnected > ROOM_TTL_MS) {
        this.closeRoom(room.roomId);
        closed.push({ roomId: room.roomId, reason: "expired" });
        continue;
      }
      if (flipped) changed.push(room.roomId);
    }
    return { closed, changed };
  }

  // ---- Projection par rôle ------------------------------------------------

  view(roomId: string, role: Role, playerId?: string): RoomView {
    const room = this.get(roomId);
    const players: PlayerInfo[] = [...room.players.values()]
      .filter((p) => this.isPlayer(room, p))
      .map(({ playerId, pseudo, avatar, score, wins, present }) => ({ playerId, pseudo, avatar, score, wins, present }));
    const effRole: Role = role === "player" && playerId && room.hostId === playerId ? "host" : role;
    const host = room.hostId ? room.players.get(room.hostId) : undefined;
    const hostCloseAt = host && !host.present ? host.lastSeen + (room.mode === "host" ? HOST_GRACE_HOST_MODE_MS : HOST_GRACE_MS) : undefined;
    return {
      ...(hostCloseAt ? { hostCloseAt } : {}),
      roomId: room.roomId, code: room.code, mode: room.mode, phase: room.phase,
      locked: room.locked, hostId: room.hostId, selectedGame: room.selectedGame, choosing: room.choosing, players,
      ...(room.phase === "lobby" ? { suggest: { mine: playerId ? room.suggestions.get(playerId)?.length ?? 0 : 0, total: [...room.suggestions.values()].reduce((n, l) => n + l.length, 0), max: SUGGEST_MAX_EACH } } : {}),
      you: { role: effRole, playerId },
      games: [...this.games.values()].filter((g) => this.playable(room, g)).map((g) => g.id),
      game: room.game
        ? {
            id: room.game.module.id,
            // Écran de l'animateur = écran public : il reçoit la projection « display » (jamais plus que la TV).
            view: room.game.module.view(room.game.state, effRole === "host" && !this.hostPlays(room) ? "display" : effRole, playerId),
            scores: room.game.module.scores?.(room.game.state),
            points: room.phase === "results" ? room.gains : undefined,
          }
        : undefined,
    };
  }

  /** Parties en cours d'un jeu (usage serveur : relais audio, jamais envoyé à un client). */
  activeGames(gameId?: string): { roomId: string; mode: RoomMode; state: unknown }[] {
    const out: { roomId: string; mode: RoomMode; state: unknown }[] = [];
    for (const r of this.rooms.values())
      if (r.phase === "playing" && r.game && (!gameId || r.game.module.id === gameId)) out.push({ roomId: r.roomId, mode: r.mode, state: r.game.state });
    return out;
  }

  /** Mode d'une room (undefined si elle n'existe plus). */
  modeOf(roomId: string): RoomMode | undefined {
    const r = this.rooms.get(roomId);
    return r && r.phase !== "closed" ? r.mode : undefined;
  }

  roomPlayerIds(roomId: string): string[] {
    return [...(this.rooms.get(roomId)?.players.keys() ?? [])];
  }
}
