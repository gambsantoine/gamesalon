import { createServer, type Server } from "node:http";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { getRequestListener } from "@hono/node-server";
import { WebSocketServer, type WebSocket } from "ws";
import {
  clientMessage, RoomError, RoomManager, normalizeCode, randomId,
  type ClientMessage, type Clock, type Effect, type ErrorCode, type GameModule, type ServerMessage,
} from "@canape/core";
import { lookupAudioToken, upcomingSources, type AudioSource, type BlindState } from "@canape/game-blindtest";
import { AudioError, AudioRelay, type AudioRelayOptions } from "./audio.js";
import { YoutubeLibrary } from "./ytlibrary.js";
import { prefetchMusic } from "./prefetch.js";
import { resolveYoutube, youtubeId, ytdlpVersion, YtError } from "./devyt.js";
import { Devices } from "./devices.js";
import { BOT_AVATARS, BOT_NAMES, botMove } from "./bots.js";
import { RateLimiter } from "./ratelimit.js";
import { log } from "./logger.js";

const MAX_INVALID = 10;
const PAIRING_TTL_MS = 10 * 60 * 1000;
const PING_INTERVAL_MS = 3_000; // détecte un appareil mort en quelques secondes (hôte : 30 s de grâce)
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".webmanifest": "application/manifest+json",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2",
};
/** Pages privées ou éphémères : jamais indexées, même par un robot qui n'exécute pas le JavaScript. */
const PRIVATE_PATH = /^\/(room|pair|tv|link|play\/)/;

/** Identifiant public d'un joueur dans une room : empreinte de l'identifiant d'appareil entier. */
const pidOf = (deviceId: string) => createHash("sha256").update(deviceId).digest("hex").slice(0, 16);
/** Les options de lancement viennent du client : jamais de banque de questions fournie par lui. */
function sanitizeOptions(o: unknown): unknown {
  if (!o || typeof o !== "object" || Array.isArray(o)) return undefined;
  // `selfPlay` et `tokenSeed` (blind test) ne viennent jamais d'un client : le serveur les pose lui-même au lancement.
  const { themes: _ignored, prompts: _p, selfPlay: _s, tokenSeed: _t, waitAudio: _w, questions: _q, custom: _c, ...rest } = o as Record<string, unknown>;
  return rest;
}

interface Conn {
  ws: WebSocket;
  ip: string;
  role: "display" | "player" | null;
  roomId?: string;
  playerId?: string;
  deviceId?: string;
  pairingCode?: string;
  invalid: number;
  alive: boolean;
}

export interface AppOptions {
  dbPath?: string;
  staticDir?: string;
  games: GameModule[];
  sweepMs?: number;
  /** Horloge injectable (tests). */
  clock?: Clock;
  /** Relais audio du blind test (tests : `fetch` simulé, jamais de réseau réel). */
  audio?: AudioRelayOptions;
}

/** Outils de test (/dev) : demandés explicitement (SALON_DEV_TOOLS=1) ET jamais en production (NODE_ENV=production, posé par l'image prod). */
export const devToolsEnabled = (env: Record<string, string | undefined> = process.env): boolean => env.SALON_DEV_TOOLS === "1" && env.NODE_ENV !== "production";

export function createApp(opts: AppOptions) {
  /** Derrière un proxy de confiance (Traefik) : l'IP cliente vient de X-Forwarded-For. À n'activer que si le serveur n'est pas joignable directement. */
  const trustProxy = process.env.TRUST_PROXY === "1";
  const rooms = new RoomManager(opts.clock);
  opts.games.forEach((g) => rooms.registerGame(g));
  const audioDir = opts.audio?.audioDir ?? process.env.BLINDTEST_AUDIO_DIR
    ?? (opts.staticDir ? join(opts.staticDir, "blindtest", "audio") : fileURLToPath(new URL("../../web/public/blindtest/audio", import.meta.url)));
  // Bibliothèque musicale locale (sources `youtube`) : <MUSIC_DIR> ou <DATA_DIR>/music ; yt-dlp ne sert que pour ce qui y manque.
  const musicDir = process.env.MUSIC_DIR ?? join(process.env.DATA_DIR ?? "data", "music");
  const library = new YoutubeLibrary({ musicDir, binDir: join(dirname(musicDir), "bin") });
  // Préchargement des morceaux en arrière-plan (SALON_PREFETCH=1) : le serveur reste utilisable pendant ce temps.
  if (process.env.SALON_PREFETCH === "1") {
    const filler = new YoutubeLibrary({ musicDir, binDir: join(dirname(musicDir), "bin"), mode: "download" });
    void prefetchMusic(filler, [], (m) => console.log(`[musique] ${m}`)).catch((e) => console.warn(`[musique] préchargement interrompu : ${(e as Error).message}`));
  }
  const relay = new AudioRelay({ now: () => (opts.clock ?? { now: () => Date.now() }).now(), youtube: library, ...opts.audio, audioDir });
  const audioLimit = new RateLimiter(120, 10);
  const devices = new Devices(opts.dbPath);
  // Reprise après redémarrage : les rooms et leurs parties reviennent, les joueurs se reconnectent seuls.
  rooms.restore(devices.loadRooms().map((j) => JSON.parse(j)));
  const conns = new Set<Conn>();
  const timers = new Map<string, NodeJS.Timeout>();
  const msgLimit = new RateLimiter(20, 10);
  const createLimit = new RateLimiter(5, 0.1);
  const codeLimit = new RateLimiter(10, 0.2);
  const emojiLimit = new RateLimiter(3, 1.5); // rafale de 3, puis ~1 réaction toutes les 0,7 s par joueur
  /** ENTRY-11 : codes d'association à 6 chiffres, valables 10 min puis renouvelés. */
  const pairings = new Map<string, { conn: Conn; expiresAt: number }>();

  // ---- HTTP -------------------------------------------------------------
  const app = new Hono();
  app.get("/api/health", (c) => c.json({ ok: true }));
  // Laboratoire /dev : le client demande ici s'il a le droit de s'afficher (la décision reste côté serveur).
  app.get("/api/dev/enabled", (c) => c.json({ enabled: devToolsEnabled() }, 200, noStore));
  app.get("/api/room/:code", (c) => {
    if (!codeLimit.allow(trustProxy ? (c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "http") : "http")) return c.json({ error: "rate_limited" }, 429);
    return c.json({ exists: !!rooms.findByCode(c.req.param("code")) });
  });

  // ---- Relais audio du blind test ----------------------------------------------------------------------------------
  const nowMs = () => (opts.clock ? opts.clock.now() : Date.now());
  const noStore = { "cache-control": "no-store" };
  /** Jeton opaque -> morceau en cours de la partie qui l'a émis (jamais d'URL d'origine côté client). */
  async function audioRoute(token: string, ip: string, range: string | undefined, cover: boolean): Promise<Response> {
    const fail = (status: 403 | 410 | 429 | 502 | 503 | 504 | 413, error: string) => Response.json({ error }, { status, headers: noStore });
    if (!audioLimit.allow(ip)) return fail(429, "rate_limited");
    if (!/^[0-9a-f]{24}$/.test(token)) return fail(403, "invalid_token");
    let found: { roomId: string; source: AudioSource; title: string; artist: string; cover?: string } | null = null;
    let expired = false;
    for (const g of rooms.activeGames("blindtest")) {
      const r = lookupAudioToken(g.state as BlindState, token, nowMs());
      if (r.status === "ok") { found = { roomId: g.roomId, source: r.source, title: r.title, artist: r.artist, cover: r.cover }; break; }
      if (r.status === "expired") expired = true;
    }
    if (!found) return expired ? fail(410, "expired_token") : fail(403, "invalid_token");
    const hint = { title: found.title, artist: found.artist };
    try {
      if (cover) {
        // Pochette d'un lien https écrit dans le JSON, ou miniature YouTube : récupérée par le relais sans résoudre l'audio.
        const link = found.cover?.startsWith("https://") ? found.cover : found.source.type === "youtube" ? `https://i.ytimg.com/vi/${found.source.id}/hqdefault.jpg` : null;
        if (link) return (await relay.coverUrl(link)) ?? new Response(null, { status: 204, headers: noStore });
      }
      let resolved = await relay.resolve(found.source, hint);
      if (cover) return (await relay.cover(resolved)) ?? new Response(null, { status: 204, headers: noStore });
      try { return await relay.stream(resolved, range); }
      catch (e) {
        // Lien d'aperçu périmé : une seule nouvelle recherche.
        if (!(e instanceof AudioError) || e.code !== "source_gone") throw e;
        relay.forget(found.source);
        resolved = await relay.resolve(found.source, hint);
        return await relay.stream(resolved, range);
      }
    } catch (e) {
      const err = e instanceof AudioError ? e : new AudioError(502, "audio_unavailable");
      // Morceau introuvable / illisible : on l'écrit en console pour pouvoir l'identifier et le corriger.
      console.error(`[blindtest] ${cover ? "pochette" : "musique"} introuvable (${err.status} ${err.code}) : « ${found.title} » — ${found.artist}`, JSON.stringify(found.source));
      if (!cover && err.status !== 503) skipUnavailable(found.roomId, token); // le morceau est sauté proprement
      return fail(err.status as 413 | 502 | 503 | 504, err.code);
    }
  }
  const clientIpOf = (h: (n: string) => string | undefined) => (trustProxy ? (h("x-forwarded-for")?.split(",")[0]?.trim() ?? "http") : "http");
  app.get("/api/audio/:token", (c) => audioRoute(c.req.param("token"), clientIpOf((n) => c.req.header(n)), c.req.header("range"), false));
  app.get("/api/audio/:token/cover", (c) => audioRoute(c.req.param("token"), clientIpOf((n) => c.req.header(n)), undefined, true));
  // Outil de test (page /dev/music) : relaie une URL directe ou une recherche iTunes avec `Range`, sans jeton de partie.
  // Désactivé par défaut : à activer explicitement avec SALON_DEV_TOOLS=1 (mêmes protections que le relais : hôtes publics, taille, débit).
  if (devToolsEnabled()) {
    app.get("/api/dev/audio", async (c) => {
      if (!audioLimit.allow(clientIpOf((n) => c.req.header(n)))) return Response.json({ error: "rate_limited" }, { status: 429, headers: noStore });
      const url = c.req.query("url"), q = c.req.query("q");
      const source: AudioSource | null = url ? { type: "url", url } : q ? { type: "itunes", query: q.slice(0, 120) } : null;
      if (!source) return Response.json({ error: "missing_source" }, { status: 400, headers: noStore });
      try {
        const resolved = await relay.resolve(source, { title: q ?? "", artist: "" });
        return await relay.stream(resolved, c.req.header("range"));
      } catch (e) {
        const err = e instanceof AudioError ? e : new AudioError(502, "audio_unavailable");
        return Response.json({ error: err.code }, { status: err.status, headers: noStore });
      }
    });
    // Test de yt-dlp (voir devyt.ts) : version, résolution d'un lien YouTube, relais du flux avec Range.
    const ytFail = (e: unknown) => { const err = e instanceof YtError ? e : new YtError(502, "yt-dlp : erreur inattendue"); return Response.json({ error: err.message }, { status: err.status, headers: noStore }); };
    app.get("/api/dev/yt/version", async () => { try { return Response.json(await ytdlpVersion(), { headers: noStore }); } catch (e) { return ytFail(e); } });
    app.get("/api/dev/yt/info", async (c) => {
      if (!audioLimit.allow(clientIpOf((n) => c.req.header(n)))) return Response.json({ error: "rate_limited" }, { status: 429, headers: noStore });
      const id = youtubeId(c.req.query("url") ?? "");
      if (!id) return Response.json({ error: "Lien YouTube invalide" }, { status: 400, headers: noStore });
      try { const v = await resolveYoutube(id); return Response.json({ id, title: v.title, duration: v.duration }, { headers: noStore }); } catch (e) { return ytFail(e); }
    });
    app.get("/api/dev/yt/audio/:id", async (c) => {
      if (!audioLimit.allow(clientIpOf((n) => c.req.header(n)))) return Response.json({ error: "rate_limited" }, { status: 429, headers: noStore });
      const id = c.req.param("id");
      for (let attempt = 0; attempt < 3; attempt++) {
        let v;
        try { v = await resolveYoutube(id, attempt > 0); } catch (e) { return ytFail(e); }
        let up: Response;
        try { up = await fetch(v.url, { headers: { ...v.headers, range: c.req.header("range") ?? "bytes=0-" } }); }
        catch { return Response.json({ error: "YouTube injoignable" }, { status: 502, headers: noStore }); }
        if ((up.status === 403 || up.status === 410) && attempt < 2) { await up.body?.cancel().catch(() => {}); continue; } // adresse refusée ou expirée : on la résout à nouveau
        const h = new Headers({ "cache-control": "no-store", "accept-ranges": "bytes", "content-type": up.headers.get("content-type") ?? "audio/mp4" });
        for (const k of ["content-length", "content-range"]) { const x = up.headers.get(k); if (x) h.set(k, x); }
        if (up.status !== 200 && up.status !== 206 && up.status !== 416) { await up.body?.cancel().catch(() => {}); return Response.json({ error: `YouTube a répondu ${up.status}` }, { status: 502, headers: noStore }); }
        return new Response(up.status === 416 ? null : up.body, { status: up.status, headers: h });
      }
      return Response.json({ error: "flux refusé" }, { status: 502, headers: noStore });
    });
  }

  const listener = getRequestListener(async (req) => {
    const res = await app.fetch(req);
    if (res.status !== 404 || !opts.staticDir) return res;
    const url = new URL(req.url);
    let decoded: string;
    try { decoded = decodeURIComponent(url.pathname); } catch { return new Response("Bad request", { status: 400 }); }
    const rel = normalize(decoded).replace(/^([/\\])+/, "");
    // Les fichiers audio locaux du blind test ne sont jamais servis tels quels : seul le relais (jeton) les lit.
    if (rel.replace(/\\/g, "/").toLowerCase().startsWith("blindtest/audio")) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    const root = resolve(opts.staticDir) + sep;
    let file = join(opts.staticDir, rel);
    const isFile = (p: string) => existsSync(p) && statSync(p).isFile();
    if (!resolve(file).startsWith(root) || !isFile(file)) {
      // Un chemin avec extension qui n'existe pas est un vrai 404 ; les routes de l'application renvoient la page d'entrée.
      if (extname(rel) && rel !== "") return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
      file = join(opts.staticDir, "index.html");
    }
    if (!isFile(file)) return res;
    // Les fichiers de /assets portent leur empreinte dans le nom : cache long. Le reste (index.html) est revalidé à chaque
    // visite, pour qu'une nouvelle version soit visible sans vider le cache.
    const headers: Record<string, string> = {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "cache-control": file.includes(`${"/"}assets${"/"}`) ? "public, max-age=31536000, immutable" : "no-cache",
    };
    if (file.endsWith("index.html") && PRIVATE_PATH.test(url.pathname)) headers["x-robots-tag"] = "noindex, nofollow";
    // Service worker : toujours revalidé (mises à jour rapides), portée racine explicite ; page hors-ligne jamais indexée.
    if (file.endsWith(`${sep}sw.js`) && resolve(file) === resolve(opts.staticDir, "sw.js")) { headers["cache-control"] = "no-cache"; headers["service-worker-allowed"] = "/"; }
    if (file.endsWith("offline.html")) headers["x-robots-tag"] = "noindex, nofollow";
    return new Response(readFileSync(file), { headers });
  });

  const server: Server = createServer(listener);
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });

  // ---- Envoi ------------------------------------------------------------
  const send = (c: Conn, m: ServerMessage) => { if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(m)); };
  const fail = (c: Conn, code: ErrorCode, message: string) => send(c, { t: "error", code, message });

  /** Chaque connexion reçoit SA projection, jamais l'état brut. */
  function pushView(c: Conn) {
    if (!c.roomId || !rooms.exists(c.roomId)) return;
    const role = c.role === "display" ? "display" : "player";
    send(c, { t: "view", view: rooms.view(c.roomId, role, c.playerId) });
  }
  const persist = (roomId: string) => {
    const snap = rooms.snapshotRoom(roomId);
    if (snap) devices.saveRoom(roomId, JSON.stringify(snap)); else devices.deleteRoom(roomId);
  };
  const broadcast = (roomId: string) => { persist(roomId); for (const c of conns) if (c.roomId === roomId) pushView(c); watchAudio(roomId); };

  // ---- Blind test : sources préparées d'avance, morceau sauté si introuvable --------------------------------------------
  const watched = new Set<string>();
  /** Le morceau en cours n'a pas de source : on le saute (aucun point), la partie continue. Seul le noyau (« timer ») peut le déclencher. */
  function skipUnavailable(roomId: string, token: string) {
    const g = rooms.activeGames("blindtest").find((x) => x.roomId === roomId);
    const st = g?.state as BlindState | undefined;
    if (!st || st.tokens[st.index] !== token || (st.phase !== "intro" && st.phase !== "listen")) return;
    try { runEffects(roomId, rooms.dispatch(roomId, "timer", undefined, "unavailable", { index: st.index })); broadcast(roomId); } catch { /* room fermée */ }
  }
  /** Résout la source du morceau courant et des suivants (recherche iTunes, cache) dès que la phase le permet. */
  function watchAudio(roomId: string) {
    const g = rooms.activeGames("blindtest").find((x) => x.roomId === roomId);
    const st = g?.state as BlindState | undefined;
    if (!st || st.finished) return;
    if (watched.size > 5000) watched.clear();
    for (const u of upcomingSources(st, 2)) {
      const token = st.tokens[u.index]!;
      if (watched.has(token) || (u.index === st.index && st.phase !== "intro" && st.phase !== "listen")) continue;
      watched.add(token);
      relay.resolve(u.source, { title: u.title, artist: u.artist }).then(() => markReady(roomId, token), () => {
        // Échec : si ce morceau est devenu le morceau en cours entre-temps, on le saute ; sinon on retentera quand ce sera son tour.
        watched.delete(token);
        skipUnavailable(roomId, token);
      });
    }
  }

  /** Le son de ce morceau est prêt : le jeu peut lancer son chrono. */
  function markReady(roomId: string, token: string) {
    const st = rooms.activeGames("blindtest").find((x) => x.roomId === roomId)?.state as BlindState | undefined;
    const index = st?.tokens.indexOf(token) ?? -1;
    if (index < 0) return;
    try { runEffects(roomId, rooms.dispatch(roomId, "timer", undefined, "ready", { index })); broadcast(roomId); } catch { /* room fermée */ }
  }

  function runEffects(roomId: string, effects: Effect[]) {
    for (const e of effects) {
      const key = `${roomId}:${(e as { id?: string }).id ?? ""}`;
      if (e.type === "timer") {
        clearTimeout(timers.get(key));
        timers.set(key, setTimeout(() => {
          timers.delete(key);
          try { runEffects(roomId, rooms.dispatch(roomId, "timer", undefined, e.id)); broadcast(roomId); } catch { /* room fermée */ }
        }, Math.max(0, e.endsAt - Date.now())));
      } else if (e.type === "cancelTimer") {
        clearTimeout(timers.get(key)); timers.delete(key);
      }
    }
  }

  // Redémarrage au milieu d'une partie : les minuteurs de jeu repartent (sinon la question resterait bloquée).
  for (const { roomId, effects } of rooms.resumeEffects()) runEffects(roomId, effects);
  for (const g of rooms.activeGames("blindtest")) watchAudio(g.roomId);

  function setDisplays(roomId: string) {
    rooms.setDisplayCount(roomId, [...conns].filter((c) => c.roomId === roomId && c.role === "display").length);
  }

  function attach(c: Conn, roomId: string, role: "display" | "player", playerId?: string) {
    const prev = c.roomId;
    c.roomId = roomId; c.role = role; c.playerId = playerId;
    if (prev && prev !== roomId) setDisplays(prev);
    setDisplays(roomId);
  }

  function issuePairing(c: Conn) {
    if (c.pairingCode) pairings.delete(c.pairingCode);
    let code: string;
    do { code = String(randomInt(0, 1_000_000)).padStart(6, "0"); } while (pairings.has(code));
    const expiresAt = Date.now() + PAIRING_TTL_MS;
    pairings.set(code, { conn: c, expiresAt });
    c.pairingCode = code;
    send(c, { t: "pairing", code, expiresAt });
  }

  /** Ferme la room et déconnecte tout le monde : les clients reçoivent `room_closed`, les TV redemandent un code. */
  function shutdownRoom(roomId: string, message: string) {
    rooms.closeRoom(roomId);
    log("info", `room fermée ${roomId} : ${message}`);
    for (const [key, timer] of timers) if (key.startsWith(`${roomId}:`)) { clearTimeout(timer); timers.delete(key); }
    for (const c of conns) {
      if (c.roomId !== roomId) continue;
      fail(c, "room_closed", message);
      if (c.deviceId) devices.setRoom(c.deviceId, null);
      const wasDisplay = c.role === "display";
      c.roomId = undefined; c.playerId = undefined;
      if (wasDisplay) issuePairing(c); else c.role = null;
    }
    devices.detachRoom(roomId);
    devices.deleteRoom(roomId);
  }

  /** Annule tous les minuteurs de la room (fin de partie, nouvelle partie) : leurs ids (`q0`, `i0`, `s0`) se répètent d'une partie à l'autre. */
  function cancelRoomTimers(roomId: string) {
    for (const [key, timer] of timers) if (key.startsWith(`${roomId}:`)) { clearTimeout(timer); timers.delete(key); }
  }
  /** Un appareil quitte son ancienne room : l'hôte qui part la ferme pour tous (jamais de room sans hôte), un joueur la quitte seulement. */
  function leaveOld(oldRoomId: string, playerId: string) {
    if (!rooms.exists(oldRoomId)) return;
    if (rooms.isHost(oldRoomId, playerId)) { shutdownRoom(oldRoomId, "L'hôte a quitté la room : elle est fermée."); return; }
    rooms.leave(oldRoomId, playerId);
    if (rooms.exists(oldRoomId)) broadcast(oldRoomId);
  }

  // ---- Messages ---------------------------------------------------------
  function handle(c: Conn, msg: ClientMessage) {
    switch (msg.t) {
      case "sync.ping":
        return send(c, { t: "sync.pong", clientTime: msg.clientTime, serverTime: Date.now() });
      case "display": {
        // La TV n'est pas un joueur (ENTRY-10) : elle retrouve sa room (ROOM-18) ou affiche un code d'association.
        if (!devices.authenticate(msg.deviceId, msg.secret)) return fail(c, "forbidden", "Appareil non reconnu");
        c.deviceId = msg.deviceId;
        c.role = "display";
        if (msg.forceNew) devices.setRoom(msg.deviceId, null);
        const roomId = devices.get(msg.deviceId)?.roomId ?? null;
        if (roomId && rooms.exists(roomId)) { attach(c, roomId, "display"); broadcast(roomId); return; }
        devices.setRoom(msg.deviceId, null);
        issuePairing(c);
        return;
      }
      case "link": {
        // Le joueur saisit (ou scanne) le code affiché par la TV : la room naît, il en devient l'hôte.
        if (!codeLimit.allow(c.ip)) return fail(c, "rate_limited", "Trop de tentatives");
        if (!devices.authenticate(msg.deviceId, msg.secret)) return fail(c, "forbidden", "Appareil non reconnu");
        const code = msg.code.replace(/\s+/g, "");
        const pairing = pairings.get(code);
        const tv = pairing?.conn;
        if (!pairing || !tv || pairing.expiresAt < Date.now() || tv.ws.readyState !== tv.ws.OPEN || !tv.deviceId)
          return fail(c, "room_not_found", "Code de TV inconnu ou expiré");
        if (!createLimit.allow(c.ip)) return fail(c, "rate_limited", "Trop de créations de room");
        pairings.delete(code); tv.pairingCode = undefined;
        const playerId = pidOf(msg.deviceId);
        const old = devices.get(msg.deviceId)?.roomId;
        if (old) leaveOld(old, playerId);
        const { roomId } = rooms.createRoom("salon");
        log("info", `room créée ${roomId} (salon)`);
        rooms.join(roomId, playerId, msg.pseudo, msg.avatar);
        rooms.claimHost(roomId, playerId);
        devices.setProfile(msg.deviceId, msg.pseudo, msg.avatar);
        devices.setRoom(msg.deviceId, roomId);
        devices.setRoom(tv.deviceId, roomId);
        c.deviceId = msg.deviceId;
        attach(tv, roomId, "display");
        attach(c, roomId, "player", playerId);
        send(c, { t: "welcome", playerId, roomId });
        broadcast(roomId);
        return;
      }
      case "forget": {
        // ENTRY-09 : quitte la room, supprime la ligne de l'appareil et révoque son identité.
        if (!devices.authenticate(msg.deviceId, msg.secret)) return fail(c, "forbidden", "Appareil non reconnu");
        const roomId = devices.get(msg.deviceId)?.roomId;
        if (roomId) leaveOld(roomId, pidOf(msg.deviceId));
        devices.forget(msg.deviceId);
        c.roomId = undefined; c.role = null; c.playerId = undefined;
        return;
      }
      case "resume": {
        if (!devices.authenticate(msg.deviceId, msg.secret)) return fail(c, "forbidden", "Appareil non reconnu");
        const roomId = devices.get(msg.deviceId)?.roomId;
        const playerId = pidOf(msg.deviceId);
        if (!roomId || !rooms.exists(roomId) || !rooms.hasPlayer(roomId, playerId))
          return fail(c, "room_not_found", "Aucune partie à reprendre");
        const dev = devices.get(msg.deviceId);
        rooms.join(roomId, playerId, dev?.pseudo ?? "", dev?.avatar ?? "🙂");
        c.deviceId = msg.deviceId;
        attach(c, roomId, "player", playerId);
        send(c, { t: "welcome", playerId, roomId });
        broadcast(roomId);
        return;
      }
      case "create": {
        // Room à distance : le créateur la rejoint et en devient l'hôte.
        if (!devices.authenticate(msg.deviceId, msg.secret)) return fail(c, "forbidden", "Appareil non reconnu");
        if (!createLimit.allow(c.ip)) return fail(c, "rate_limited", "Trop de créations de room");
        const old = devices.get(msg.deviceId)?.roomId;
        if (old) leaveOld(old, pidOf(msg.deviceId));
        const { roomId } = rooms.createRoom(msg.mode ?? "distance");
        log("info", `room créée ${roomId} (${msg.mode ?? "distance"})`);
        const playerId = pidOf(msg.deviceId);
        rooms.join(roomId, playerId, msg.pseudo, msg.avatar);
        rooms.claimHost(roomId, playerId);
        devices.setProfile(msg.deviceId, msg.pseudo, msg.avatar);
        devices.setRoom(msg.deviceId, roomId);
        c.deviceId = msg.deviceId;
        attach(c, roomId, "player", playerId);
        send(c, { t: "welcome", playerId, roomId });
        broadcast(roomId);
        return;
      }
      case "join": {
        if (!codeLimit.allow(c.ip)) return fail(c, "rate_limited", "Trop de tentatives");
        if (!devices.authenticate(msg.deviceId, msg.secret)) return fail(c, "forbidden", "Appareil non reconnu");
        const roomId = rooms.findByCode(normalizeCode(msg.code));
        if (!roomId) return fail(c, "room_not_found", "Code inconnu ou expiré");
        // Le playerId public dérive du hash de l'identifiant d'appareil entier : pas de collision possible par préfixe (ROOM-03).
        const playerId = pidOf(msg.deviceId);
        const old = devices.get(msg.deviceId)?.roomId;
        rooms.join(roomId, playerId, msg.pseudo, msg.avatar); // peut échouer (verrouillée, pleine, pseudo pris) : on n'a encore rien quitté
        // ROOM-19 : un appareil, une room active.
        if (old && old !== roomId) leaveOld(old, playerId);
        devices.setProfile(msg.deviceId, msg.pseudo, msg.avatar);
        devices.setRoom(msg.deviceId, roomId);
        c.deviceId = msg.deviceId;
        attach(c, roomId, "player", playerId);
        send(c, { t: "welcome", playerId, roomId });
        broadcast(roomId);
        return;
      }
    }
    if (!c.roomId || !rooms.exists(c.roomId)) return fail(c, "room_not_found", "Pas de room");
    const roomId = c.roomId;
    const pid = c.playerId;
    const needPlayer = () => { if (c.role !== "player" || !pid) throw new RoomError("forbidden", "Réservé aux joueurs"); return pid; };
    switch (msg.t) {
      case "profile": {
        const who = needPlayer();
        rooms.setProfile(roomId, who, msg.pseudo, msg.avatar);
        if (c.deviceId) devices.setProfile(c.deviceId, msg.pseudo.trim(), msg.avatar);
        break;
      }
      case "suggest": rooms.suggest(roomId, needPlayer(), msg.text); break;
      case "host.claim": rooms.claimHost(roomId, needPlayer()); break;
      case "host.transfer": rooms.transferHost(roomId, needPlayer(), msg.to); break;
      case "host.select": rooms.selectGame(roomId, needPlayer(), msg.game); break;
      case "host.choosing": rooms.setChoosing(roomId, needPlayer(), msg.step, msg.theme, { game: msg.game, q: msg.q, more: msg.more, opts: msg.opts }); break;
      case "emoji": {
        // Réaction : liste fermée (validée par zod), limitée par joueur, affichée sur l'écran principal.
        const who = needPlayer();
        if (!rooms.hasPlayer(roomId, who) || !emojiLimit.allow(`${roomId}:${who}`)) return;
        const out: ServerMessage = { t: "emoji", id: randomId(6), playerId: who, emoji: msg.emoji };
        for (const o of conns) if (o.roomId === roomId) send(o, out);
        return; // pas de nouvelle vue : rien n'a changé dans l'état de la room
      }
      case "host.start": {
        let options = sanitizeOptions(msg.options);
        // Blind test : jetons forts et audio sur chaque écran en distanciel, décidés par le serveur seul.
        if (msg.game === "blindtest") options = { ...(options as object | undefined), selfPlay: rooms.modeOf(roomId) === "distance", tokenSeed: randomBytes(180).toString("hex"), waitAudio: true };
        // « Le Grand Vote » : les questions proposées au lobby, jamais fournies par le client lui-même.
        if (msg.game === "whoismost") options = { ...(options as object | undefined), custom: rooms.suggestionsOf(roomId) };
        const started = rooms.startGame(roomId, needPlayer(), msg.game, options); // lève si invalide : les minuteurs en cours restent
        log("info", `partie lancée : ${msg.game} (room ${roomId})`);
        cancelRoomTimers(roomId);
        runEffects(roomId, started);
        break;
      }
      case "host.cmd": runEffects(roomId, rooms.dispatch(roomId, "host", needPlayer(), msg.name, msg.data)); break;
      case "host.lobby": rooms.backToLobby(roomId, needPlayer()); cancelRoomTimers(roomId); break;
      case "host.kick": {
        rooms.kick(roomId, needPlayer(), msg.playerId);
        for (const o of conns) if (o.roomId === roomId && o.playerId === msg.playerId) {
          const dev = o.deviceId; if (dev) devices.setRoom(dev, null);
          o.roomId = undefined; o.playerId = undefined; o.role = null; fail(o, "kicked", "Tu as été exclu");
        }
        break;
      }
      case "host.lock": rooms.setLocked(roomId, needPlayer(), msg.locked); break;
      case "host.attach": rooms.reattach(roomId, needPlayer(), msg.from, msg.to); break;
      case "dev.bots": {
        if (!devToolsEnabled() || !rooms.isHost(roomId, needPlayer())) throw new RoomError("forbidden", "Outil de test désactivé");
        const ids = bots.get(roomId) ?? [];
        const from = ids.length;
        for (let k = from; k < from + msg.n; k++) {
          const id = `bot-${randomId(6)}`;
          try { rooms.join(roomId, id, BOT_NAMES[k] ?? `Bot ${k + 1}`, BOT_AVATARS[k % BOT_AVATARS.length]!); ids.push(id); } catch { /* room pleine ou verrouillée */ }
        }
        bots.set(roomId, ids);
        break;
      }
      case "play.act": runEffects(roomId, rooms.dispatch(roomId, "player", needPlayer(), msg.name, msg.data)); break;
      case "leave": {
        if (pid && rooms.isHost(roomId, pid)) { shutdownRoom(roomId, "L'hôte a quitté la room : elle est fermée."); return; }
        if (pid) rooms.leave(roomId, pid);
        if (c.deviceId) devices.setRoom(c.deviceId, null);
        c.roomId = undefined; c.role = null; c.playerId = undefined;
        broadcast(roomId);
        return;
      }
    }
    broadcast(roomId);
  }

  wss.on("connection", (ws, req) => {
    const c: Conn = { ws, ip: trustProxy ? (String(req.headers["x-forwarded-for"] ?? "").split(",")[0]?.trim() || req.socket.remoteAddress || "?") : (req.socket.remoteAddress ?? "?"), role: null, invalid: 0, alive: true };
    const key = randomId(6);
    conns.add(c);
    ws.on("pong", () => { c.alive = true; if (c.roomId && c.playerId) rooms.heartbeat(c.roomId, c.playerId); });
    ws.on("message", (raw) => {
      if (c.roomId && c.playerId) rooms.heartbeat(c.roomId, c.playerId);
      if (!msgLimit.allow(key)) { log("warn", `limite de messages atteinte (${key})`); return fail(c, "rate_limited", "Trop de messages"); }
      let parsed;
      try { parsed = clientMessage.safeParse(JSON.parse(raw.toString())); } catch { parsed = { success: false as const }; }
      if (!parsed.success) {
        if (++c.invalid > MAX_INVALID) return ws.close(1008, "trop de messages invalides");
        return fail(c, "bad_message", "Message invalide");
      }
      try { handle(c, parsed.data); }
      catch (e) {
        if (e instanceof RoomError) fail(c, e.code, e.message);
        else { log("error", `erreur interne (${parsed.data.t}) : ${(e as Error).stack ?? e}`); fail(c, "bad_message", "Erreur interne"); }
      }
    });
    ws.on("close", () => {
      conns.delete(c);
      if (c.pairingCode) pairings.delete(c.pairingCode);
      if (c.roomId) { setDisplays(c.roomId); }
    });
  });

  // ---- Tâches périodiques ----------------------------------------------
  const pingTimer = setInterval(() => {
    for (const c of conns) {
      if (!c.alive) { c.ws.terminate(); continue; } // pas de pong depuis le dernier tick : connexion à moitié ouverte
      c.alive = false;
      if (c.ws.readyState === c.ws.OPEN) c.ws.ping();
    }
  }, PING_INTERVAL_MS);
  /** Bots de test : présents en permanence, un coup au hasard de temps en temps (comme un humain qui hésite). */
  const bots = new Map<string, string[]>();
  const botTick = () => {
    for (const [roomId, ids] of bots) {
      if (!rooms.exists(roomId)) { bots.delete(roomId); continue; }
      let moved = false;
      for (const id of ids) {
        try {
          rooms.heartbeat(roomId, id);
          const g = rooms.view(roomId, "player", id).game;
          const m = g && Math.random() < 0.35 ? botMove(g.id, g.view as Record<string, unknown>, id) : null;
          if (m) { runEffects(roomId, rooms.dispatch(roomId, "player", id, m.name, m.data)); moved = true; }
        } catch { /* coup refusé (phase passée) : sans importance */ }
      }
      if (moved) broadcast(roomId);
    }
  };
  /** Le moteur ignore les absents (distribution, actions de nuit, votes, fin anticipée des manches) ; on lui transmet la liste quand elle change. */
  const lastAway = new Map<string, string>();
  function watchPresence() {
    const live = new Set<string>();
    for (const g of rooms.activeGames()) { // tous les jeux : les absents ne retardent pas la fin d'une manche
      live.add(g.roomId);
      const here = new Set(rooms.view(g.roomId, "display").players.filter((p) => p.present).map((p) => p.playerId));
      const away = (g.state as { players: string[] }).players.filter((p) => !here.has(p));
      if (lastAway.get(g.roomId) === away.join()) continue;
      lastAway.set(g.roomId, away.join());
      try { runEffects(g.roomId, rooms.dispatch(g.roomId, "timer", undefined, "presence", { away })); broadcast(g.roomId); } catch { /* room fermée */ }
    }
    for (const id of lastAway.keys()) if (!live.has(id)) lastAway.delete(id);
  }
  const sweepTimer = setInterval(() => {
    if (bots.size) botTick();
    const { closed, changed } = rooms.sweep();
    for (const { roomId, reason } of closed)
      shutdownRoom(roomId, reason === "host" ? "L'hôte ne répond plus : la room est fermée." : "La room a expiré.");
    watchPresence();
    for (const roomId of changed) broadcast(roomId); // présence modifiée : « absent » s'affiche
    for (const [code, p] of pairings) {
      if (p.expiresAt >= Date.now()) continue;
      pairings.delete(code);
      if (p.conn.ws.readyState === p.conn.ws.OPEN && !p.conn.roomId) issuePairing(p.conn); // renouvellement
    }
    msgLimit.prune(); createLimit.prune(); codeLimit.prune(); emojiLimit.prune();
  }, opts.sweepMs ?? 1_000);
  const purgeTimer = setInterval(() => devices.purgeStale(), 3600 * 1000);
  for (const t of [pingTimer, sweepTimer, purgeTimer]) t.unref();

  return {
    server, rooms, devices,
    listen: (port: number) => new Promise<number>((res) => server.listen(port, () => res((server.address() as { port: number }).port))),
    close: () => new Promise<void>((res) => {
      clearInterval(pingTimer); clearInterval(sweepTimer); clearInterval(purgeTimer);
      for (const t of timers.values()) clearTimeout(t);
      for (const c of conns) c.ws.terminate();
      wss.close(() => server.close(() => res()));
    }),
  };
}
