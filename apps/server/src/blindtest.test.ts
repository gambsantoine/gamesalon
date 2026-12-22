import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { blindTestGame } from "@salon/game-blindtest";
import type { GameModule } from "@salon/core";
import { createApp } from "./app.js";
import { AudioError, AudioRelay, isPrivateIp } from "./audio.js";

type Msg = Record<string, any>;
class Client {
  ws: WebSocket; msgs: Msg[] = [];
  constructor(url: string) { this.ws = new WebSocket(url); this.ws.on("message", (d) => this.msgs.push(JSON.parse(d.toString()))); }
  open() { return new Promise<void>((r) => this.ws.on("open", () => r())); }
  send(m: Msg) { this.ws.send(JSON.stringify(m)); }
  async until(pred: (m: Msg) => boolean, tries = 300) {
    for (let i = 0; i < tries; i++) { const f = [...this.msgs].reverse().find(pred); if (f) return f; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error("timeout: " + JSON.stringify(this.msgs.slice(-2)).slice(0, 600));
  }
  lastView() { return [...this.msgs].reverse().find((m) => m.t === "view")?.view; }
  /** Toutes les vues reçues depuis le début, sérialisées : pour chercher une fuite à n'importe quel moment. */
  allViews() { return this.msgs.filter((m) => m.t === "view").map((m) => JSON.stringify(m.view)); }
}

/** Faux réseau : iTunes Search, aperçus Apple, pochettes. Toute autre adresse fait échouer le test. */
function fakeNet(opts: { searchFails?: boolean } = {}) {
  const calls: string[] = [];
  const AUDIO = Uint8Array.from({ length: 100 }, (_, i) => i);
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    const u = new URL(url);
    if (u.hostname === "itunes.apple.com" && u.pathname === "/search") {
      if (opts.searchFails) return new Response("nope", { status: 500 });
      const term = u.searchParams.get("term")!;
      expect(u.searchParams.get("entity")).toBe("song");
      expect(u.searchParams.get("limit")).toBe("5");
      expect(u.searchParams.get("country")).toBe("FR");
      return Response.json({ results: [{ trackName: term, artistName: term, previewUrl: "https://audio-ssl.itunes.apple.com/p/x.m4a", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg" }] });
    }
    if (u.hostname === "audio-ssl.itunes.apple.com") {
      const range = new Headers(init?.headers).get("range")?.match(/^bytes=(\d+)-(\d*)$/);
      if (range) {
        const a = Number(range[1]), b = range[2] ? Number(range[2]) : AUDIO.length - 1;
        return new Response(AUDIO.slice(a, b + 1), { status: 206, headers: { "content-type": "audio/x-m4a", "content-range": `bytes ${a}-${b}/${AUDIO.length}`, "content-length": String(b - a + 1) } });
      }
      return new Response(AUDIO, { headers: { "content-type": "audio/x-m4a", "content-length": String(AUDIO.length) } });
    }
    if (u.hostname === "is1-ssl.mzstatic.com") return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
    throw new Error(`appel réseau inattendu : ${url}`);
  });
  return { fetch: fetchMock as unknown as typeof fetch, calls, AUDIO };
}

let app: ReturnType<typeof createApp>;
afterEach(() => app?.close());
let skew = 0;

async function boot(net = fakeNet(), audioExtra: object = {}) {
  skew = 0;
  app = createApp({ games: [blindTestGame as unknown as GameModule], audio: { fetch: net.fetch, lookup: async () => ["93.184.216.34"], ...audioExtra }, clock: { now: () => Date.now() + skew, random: Math.random } });
  const port = await app.listen(0);
  const base = `http://127.0.0.1:${port}`;
  const mk = async () => { const c = new Client(`ws://127.0.0.1:${port}/ws`); await c.open(); return c; };
  const salon = async () => {
    const tv = await mk();
    tv.send({ t: "display", deviceId: "tv-0000000000000000", secret: "s" });
    const pairing = await tv.until((m) => m.t === "pairing");
    const host = await mk();
    host.send({ t: "link", code: pairing.code, pseudo: "Alice", avatar: "av:1", deviceId: "dev-alice-000000000", secret: "sh" });
    const view = (await tv.until((m) => m.t === "view")).view;
    const bob = await mk();
    bob.send({ t: "join", code: view.code, pseudo: "Bob", avatar: "av:2", deviceId: "dev-bob-00000000000", secret: "sb" });
    await bob.until((m) => m.t === "welcome");
    return { tv, host, bob };
  };
  return { base, mk, salon, net };
}
/** Vue du jeu dans la phase `p` (et, si donné, au morceau n° `index`) : évite de relire une vue d'un morceau précédent. */
const phase = (c: Client, p: string, index?: number) => c.until((m) => m.t === "view" && m.view.game?.view.phase === p && (index === undefined || m.view.game.view.index === index));

describe("blind test : vues par rôle et relais audio (intégration)", () => {
  it("l'audio n'est dans la vue que de l'écran principal, pendant l'écoute ; jamais au téléphone ni la bonne réponse avant la révélation", async () => {
    const { base, salon, net } = await boot();
    const { tv, host, bob } = await salon();
    host.send({ t: "host.start", game: "blindtest", options: { themeId: "tubes-francais", selfPlay: true, tokenSeed: "00" } }); // le client ne peut pas imposer ces options
    const intro = (await phase(tv, "intro")).view.game.view;
    expect(intro.audio).toBeUndefined();
    expect(intro.question.choices).toEqual([]);
    host.send({ t: "host.cmd", name: "skip" }); // fin de l'intro
    const listen = (await phase(tv, "listen")).view.game.view;
    expect(listen.audio.src).toMatch(/^\/api\/audio\/[0-9a-f]{24}$/);
    expect(listen.audio.start).toBe(0);
    expect(listen.audio.end).toBe(listen.seconds);
    expect(listen.question.correct).toBeUndefined();
    const hostView = (await phase(host, "listen")).view.game.view;
    const bobView = (await phase(bob, "listen")).view.game.view;
    for (const v of [hostView, bobView]) { expect(v.audio).toBeUndefined(); expect(v.question.correct).toBeUndefined(); expect(v.track).toBeUndefined(); }
    for (const c of [host, bob]) for (const j of c.allViews()) { expect(j).not.toContain("/api/audio"); expect(j).not.toContain('"audio"'); expect(j).not.toContain("itunes"); }
    // L'écran principal lit l'audio par le relais : 200 puis Range → 206.
    const r = await fetch(base + listen.audio.src);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("accept-ranges")).toBe("bytes");
    expect(r.headers.get("content-type")).toBe("audio/x-m4a");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(net.AUDIO);
    const part = await fetch(base + listen.audio.src, { headers: { range: "bytes=10-19" } });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 10-19/100");
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    // Révélation : plus d'audio, titre/artiste/pochette pour tous, pochette relayée.
    host.send({ t: "host.cmd", name: "skip" });
    const rev = (await phase(tv, "reveal")).view.game.view;
    expect(rev.audio).toBeUndefined();
    expect(rev.track.title).toBeTruthy();
    expect(rev.track.cover).toBe(`${listen.audio.src}/cover`);
    const cover = await fetch(base + rev.track.cover);
    expect(cover.headers.get("content-type")).toBe("image/png");
    expect(cover.headers.get("cache-control")).toBe("no-store");
    expect((await phase(bob, "reveal")).view.game.view.track.title).toBe(rev.track.title);
    // Aucune adresse externe n'est jamais envoyée à un client.
    for (const c of [tv, host, bob]) for (const j of c.allViews()) expect(j).not.toMatch(/apple\.com|mzstatic|https?:\/\//);
    // Tous les appels réseau sont allés aux hôtes Apple (simulés).
    expect(net.calls.every((u) => /^https:\/\/(itunes\.apple\.com|audio-ssl\.itunes\.apple\.com|is1-ssl\.mzstatic\.com)\//.test(u))).toBe(true);
  });

  it("le jeton est refusé s'il est invalide, inconnu, périmé ou d'un morceau passé ; erreurs sans cache", async () => {
    const { base, salon } = await boot();
    const { tv, host } = await salon();
    host.send({ t: "host.start", game: "blindtest", options: { themeId: "pop-internationale" } });
    await phase(tv, "intro");
    host.send({ t: "host.cmd", name: "skip" });
    const first = (await phase(tv, "listen")).view.game.view.audio.src as string;
    for (const bad of ["abc", "0".repeat(24), "../../etc/passwd", "g".repeat(24), "A".repeat(24)]) {
      const r = await fetch(`${base}/api/audio/${encodeURIComponent(bad)}`);
      expect(r.status, bad).toBe(403);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("content-type")).toMatch(/json/);
    }
    expect((await fetch(base + first)).status).toBe(200);
    // Passe au morceau suivant : l'ancien jeton est périmé (410) et le nouveau n'existe pas encore avant l'écoute.
    host.send({ t: "host.cmd", name: "skip" }); await phase(tv, "reveal", 0);
    host.send({ t: "host.cmd", name: "skip" }); await phase(tv, "intro", 1);
    expect((await fetch(base + first)).status).toBe(410);
    host.send({ t: "host.cmd", name: "skip" });
    const second = (await phase(tv, "listen", 1)).view.game.view.audio.src as string;
    expect(second).not.toBe(first);
    expect((await fetch(base + second)).status).toBe(200);
    // Trop ancien : expiré.
    skew = 16 * 60 * 1000;
    const late = await fetch(base + second);
    expect(late.status).toBe(410);
    expect((await late.json()).error).toBe("expired_token");
  });

  it("distanciel : chaque joueur reçoit l'audio sur son écran, pendant l'écoute seulement", async () => {
    const { base, mk } = await boot();
    const a = await mk();
    a.send({ t: "create", pseudo: "Alice", avatar: "av:1", deviceId: "dev-alice-000000000", secret: "sh", mode: "distance" });
    const room = (await a.until((m) => m.t === "view")).view;
    const b = await mk();
    b.send({ t: "join", code: room.code, pseudo: "Bob", avatar: "av:2", deviceId: "dev-bob-00000000000", secret: "sb" });
    await b.until((m) => m.t === "welcome");
    a.send({ t: "host.start", game: "blindtest", options: { themeId: "tubes-francais" } });
    expect((await phase(b, "intro")).view.game.view.audio).toBeUndefined();
    a.send({ t: "host.cmd", name: "skip" });
    const vb = (await phase(b, "listen")).view.game.view;
    const va = (await phase(a, "listen")).view.game.view;
    expect(vb.audio.src).toMatch(/^\/api\/audio\//);
    expect(va.audio.src).toBe(vb.audio.src);
    expect(vb.question.correct).toBeUndefined();
    expect((await fetch(base + vb.audio.src)).status).toBe(200);
  });

  it("source introuvable : les morceaux sont sautés proprement et la partie va à son terme", async () => {
    const { tv, host, bob } = await (async () => { const b = await boot(fakeNet({ searchFails: true })); return b.salon(); })();
    host.send({ t: "host.start", game: "blindtest", options: { themeId: "tubes-francais", count: 3 } });
    const end = await tv.until((m) => m.t === "view" && m.view.phase === "results", 500);
    expect(end.view.game.view.skipped).toBe(3);
    expect(end.view.game.scores).toEqual({ [end.view.players[0].playerId]: 0, [end.view.players[1].playerId]: 0 });
    await bob.until((m) => m.t === "view" && m.view.phase === "results");
  });

  it("l'endpoint renvoie 502 et saute le morceau si la source est injoignable à la demande", async () => {
    const net = fakeNet();
    const { base, salon } = await boot(net, { cacheTtlMs: 1 });
    const { tv, host } = await salon();
    host.send({ t: "host.start", game: "blindtest", options: { themeId: "tubes-francais", count: 2 } });
    host.send({ t: "host.cmd", name: "skip" });
    const src = (await phase(tv, "listen", 0)).view.game.view.audio.src as string;
    (net.fetch as any).mockImplementation(async () => { throw new Error("réseau coupé"); });
    await new Promise((r) => setTimeout(r, 10)); // le cache (1 ms) a expiré : nouvelle recherche, qui échoue
    const r = await fetch(base + src);
    expect(r.status).toBe(502);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect((await r.json()).error).toBe("fetch_failed");
    expect((await phase(tv, "intro", 1)).view.game.view.skipped).toBe(1);
  });

  it("les fichiers audio locaux ne sont jamais servis directement (seul le relais les lit)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bt-static-"));
    mkdirSync(join(dir, "blindtest", "audio"), { recursive: true });
    writeFileSync(join(dir, "index.html"), "<html></html>");
    writeFileSync(join(dir, "blindtest", "audio", "secret.mp3"), "ID3");
    skew = 0;
    app = createApp({ games: [blindTestGame as unknown as GameModule], staticDir: dir });
    const port = await app.listen(0);
    for (const path of ["/blindtest/audio/secret.mp3", "/blindtest/audio/", "/blindtest/audio/%2e%2e/audio/secret.mp3", "/Blindtest/Audio/secret.mp3"]) {
      const r = await fetch(`http://127.0.0.1:${port}${path}`);
      expect(r.status, path).toBe(404);
      expect(await r.text()).not.toContain("ID3");
    }
  });
});

describe("relais audio : anti-SSRF, liste blanche, limites", () => {
  const hint = { title: "Alors on danse", artist: "Stromae" };
  const mkRelay = (net: ReturnType<typeof fakeNet>, extra: object = {}) => new AudioRelay({ fetch: net.fetch, lookup: async () => ["93.184.216.34"], ...extra });
  const rejects = async (p: Promise<unknown>, code: string) => { const e = await p.then(() => null, (x) => x); expect(e, code).toBeInstanceOf(AudioError); expect((e as AudioError).code).toBe(code); };

  it("reconnaît les adresses privées, locales et réservées", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1", "::1", "::", "fe80::1", "fc00::1", "fd12::1", "::ffff:127.0.0.1", "::ffff:7f00:1"]) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateIp(ip), ip).toBe(false);
  });

  it("source url : refuse localhost, IP privées, ports exotiques, DNS vers le privé, mauvaise extension, credentials", async () => {
    const net = fakeNet();
    const relay = mkRelay(net);
    for (const url of ["http://127.0.0.1/a.mp3", "http://localhost/a.mp3", "http://[::1]/a.mp3", "http://169.254.169.254/a.mp3", "http://10.0.0.5/a.mp3", "http://foo.local/a.mp3", "http://srv.internal/a.mp3", "http://[::ffff:7f00:1]/a.mp3"])
      await rejects(relay.resolve({ type: "url", url }, hint), "private_address");
    await rejects(relay.resolve({ type: "url", url: "https://example.com:8080/a.mp3" }, hint), "host_not_allowed");
    await rejects(relay.resolve({ type: "url", url: "https://u:p@example.com/a.mp3" }, hint), "host_not_allowed");
    await rejects(relay.resolve({ type: "url", url: "ftp://example.com/a.mp3" }, hint), "host_not_allowed");
    await rejects(relay.resolve({ type: "url", url: "https://example.com/page.html" }, hint), "bad_url");
    await rejects(mkRelay(net, { lookup: async () => ["93.184.216.34", "10.0.0.1"] }).resolve({ type: "url", url: "https://rebind.example/a.mp3" }, hint), "private_address");
    expect(net.calls).toEqual([]); // rien n'a été demandé au réseau
    expect((await relay.resolve({ type: "url", url: "https://example.com/a.mp3" }, hint)).kind).toBe("remote");
  });

  it("source url : une redirection vers une adresse privée est refusée (chaque saut est revalidé)", async () => {
    const calls: string[] = [];
    const f = (async (u: string) => { calls.push(u); return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/a.mp3" } }); }) as unknown as typeof fetch;
    const relay = new AudioRelay({ fetch: f, lookup: async () => ["93.184.216.34"] });
    const r = await relay.resolve({ type: "url", url: "https://example.com/a.mp3" }, hint);
    await rejects(relay.stream(r, null), "private_address");
    expect(calls).toEqual(["https://example.com/a.mp3"]);
  });

  it("source itunes : un aperçu hors liste blanche (autre hôte, http, IP, port) est refusé", async () => {
    for (const previewUrl of ["https://evil.example/x.m4a", "http://audio-ssl.itunes.apple.com/x.m4a", "https://127.0.0.1/x.m4a", "https://audio-ssl.itunes.apple.com:8443/x.m4a", "https://itunes.apple.com.evil.example/x.m4a"]) {
      const f = (async () => Response.json({ results: [{ trackName: "Alors on danse", artistName: "Stromae", previewUrl }] })) as unknown as typeof fetch;
      await rejects(new AudioRelay({ fetch: f }).resolve({ type: "itunes", query: "Alors on danse Stromae" }, hint), "host_not_allowed");
    }
  });

  it("source itunes : un résultat qui ne correspond pas au morceau est écarté (morceau sauté)", async () => {
    const f = (async () => Response.json({ results: [{ trackName: "Tout autre chose", artistName: "Quelqu'un", previewUrl: "https://audio-ssl.itunes.apple.com/x.m4a" }] })) as unknown as typeof fetch;
    await rejects(new AudioRelay({ fetch: f }).resolve({ type: "itunes", query: "Alors on danse Stromae" }, hint), "no_match");
  });

  it("délai de 5 s (réglable) : une recherche qui ne répond pas échoue proprement", async () => {
    const f = ((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener("abort", () => rej(Object.assign(new Error("abort"), { name: "AbortError" }))))) as unknown as typeof fetch;
    await rejects(new AudioRelay({ fetch: f, timeoutMs: 30 }).resolve({ type: "itunes", query: "Alors on danse Stromae" }, hint), "timeout");
  });

  it("cache avec expiration : une seule recherche tant que l'entrée est valide, puis une nouvelle", async () => {
    const net = fakeNet();
    let t = 0;
    const relay = mkRelay(net, { now: () => t, cacheTtlMs: 1000 });
    const src = { type: "itunes", query: "Alors on danse Stromae" } as const;
    await Promise.all([relay.resolve(src, hint), relay.resolve(src, hint)]);
    await relay.resolve(src, hint);
    expect(net.calls.filter((u) => u.includes("/search"))).toHaveLength(1);
    t = 1001;
    await relay.resolve(src, hint);
    expect(net.calls.filter((u) => u.includes("/search"))).toHaveLength(2);
  });

  it("taille maximale, type non audio, statut en erreur", async () => {
    const mk = (res: () => Response) => new AudioRelay({ fetch: (async () => res()) as unknown as typeof fetch, lookup: async () => ["93.184.216.34"], maxBytes: 50 });
    const r = { kind: "remote", target: "https://example.com/a.mp3", origin: "url" } as const;
    await rejects(mk(() => new Response(new Uint8Array(100), { headers: { "content-type": "audio/mpeg", "content-length": "100" } })).stream(r, null), "too_large");
    await rejects(mk(() => new Response("<html>", { headers: { "content-type": "text/html" } })).stream(r, null), "not_audio");
    await rejects(mk(() => new Response("x", { status: 404 })).stream(r, null), "source_gone");
    // Sans content-length : le flux est coupé dès que la limite est dépassée.
    const res = await mk(() => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(40)); c.enqueue(new Uint8Array(40)); c.close(); } }), { headers: { "content-type": "audio/mpeg" } })).stream(r, null);
    await expect(res.arrayBuffer()).rejects.toThrow();
  });

  it("source file : dans le dossier audio seulement, Range supporté, jamais de sortie du dossier", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bt-audio-"));
    writeFileSync(join(dir, "ok.mp3"), Buffer.from(Array.from({ length: 50 }, (_, i) => i)));
    const relay = new AudioRelay({ audioDir: dir, fetch: fakeNet().fetch });
    await rejects(relay.resolve({ type: "file", path: "../secret.mp3" }, hint), "bad_path");
    await rejects(relay.resolve({ type: "file", path: "a/../../secret.mp3" }, hint), "bad_path");
    await rejects(relay.resolve({ type: "file", path: "/etc/passwd.mp3" }, hint), "file_missing"); // un chemin absolu reste enfermé dans le dossier
    await rejects(relay.resolve({ type: "file", path: "nope.mp3" }, hint), "file_missing");
    await rejects(relay.resolve({ type: "file", path: "ok.txt" }, hint), "bad_path");
    const r = await relay.resolve({ type: "file", path: "ok.mp3" }, hint);
    const part = await relay.stream(r, "bytes=5-9");
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 5-9/50");
    expect(part.headers.get("cache-control")).toBe("no-store");
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([5, 6, 7, 8, 9]);
    const full = await relay.stream(r, null);
    expect(full.status).toBe(200);
    expect(full.headers.get("content-type")).toBe("audio/mpeg");
    expect((await full.arrayBuffer()).byteLength).toBe(50);
  });
});
