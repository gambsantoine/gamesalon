import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { extname, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import type { AudioSource } from "@canape/game-blindtest";

/**
 * Relais audio du blind test : le navigateur ne voit jamais l'URL d'origine, seulement `/api/audio/<jeton>`.
 * Il résout la source (recherche iTunes, URL directe ou fichier local), la met en cache (mémoire, avec expiration),
 * et STREAME l'audio avec `Range`. Aucun lien avec YouTube : seules les sources iTunes / URL directe / fichier local existent.
 */

export class AudioError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 410 | 413 | 429 | 502 | 503 | 504, readonly code: string, message?: string) { super(message ?? code); }
}

export interface AudioRelayOptions {
  /** `fetch` injectable (tests : jamais de réseau réel). */
  fetch?: typeof fetch;
  /** Résolution DNS injectable : adresses IP d'un nom d'hôte (anti-SSRF des sources `url`). */
  lookup?: (host: string) => Promise<string[]>;
  now?: () => number;
  /** Dossier des fichiers locaux (`apps/web/public/blindtest/audio`). */
  audioDir?: string;
  /** Délai d'attente d'une recherche iTunes ou des en-têtes d'une source (5 s). */
  timeoutMs?: number;
  /** Durée de vie d'une source résolue en cache (les URL d'aperçu iTunes finissent par expirer). */
  cacheTtlMs?: number;
  /** Taille maximale d'un extrait relayé (octets). */
  maxBytes?: number;
  maxCoverBytes?: number;
  /** Flux simultanés au plus. */
  maxStreams?: number;
  /** Bibliothèque des sources `youtube` : renvoie le fichier local du morceau (trouvé ou téléchargé par yt-dlp). */
  youtube?: YoutubeSources;
}

/** Ce que le relais attend de la bibliothèque YouTube (voir ytlibrary.ts). */
export interface YoutubeSources {
  mode: "auto" | "stream" | "download";
  find(id: string): Promise<string | null>;
  ensure(id: string): Promise<string>;
  stream(id: string, force?: boolean, attempts?: number): Promise<{ url: string; headers: Record<string, string> }>;
  forget(id: string): void;
}

export interface Resolved {
  kind: "remote" | "file";
  /** Distant : URL à relayer ; file : chemin absolu. */
  target: string;
  /** Pochette distante (iTunes seulement). */
  artwork?: string;
  /** En-têtes à envoyer à la source (flux YouTube résolu par yt-dlp). */
  headers?: Record<string, string>;
  /** Mode de validation de l'URL (hôtes Apple ou adresses publiques). */
  origin: "itunes" | "url";
  /** Flux ou fichier YouTube : peut être un MP4 avec image (format 18), plus lourd qu'un extrait. */
  youtube?: boolean;
}

const ITUNES_SEARCH = "https://itunes.apple.com/search";
const AUDIO_EXT = /\.(mp3|m4a|ogg)$/i;
const MIME_BY_EXT: Record<string, string> = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".webm": "audio/webm", ".mp4": "audio/mp4" };
/** Morceau YouTube entier, image comprise (format 18, ~3 Mo par minute). */
const MAX_YOUTUBE_BYTES = 80 * 1024 * 1024;
const MAX_REDIRECTS = 3;

/** Hôtes autorisés pour les sources `itunes` : recherche, aperçus audio (audio-ssl) et pochettes (mzstatic). */
export function isAppleHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === "itunes.apple.com" || h.endsWith(".itunes.apple.com") || h.endsWith(".mzstatic.com") || h === "mzstatic.com";
}

/** Adresse IP privée, locale, réservée ou de multidiffusion (IPv4 ou IPv6). */
export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b, c] = ip.split(".").map(Number) as [number, number, number];
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (v === 6) {
    const x = ip.toLowerCase().replace(/^\[|\]$/g, "");
    const mapped = x.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]!);
    const hex = x.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) { const n = (parseInt(hex[1]!, 16) << 16) | parseInt(hex[2]!, 16); return isPrivateIp(`${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`); }
    return x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith("ff") || x.startsWith("2001:db8");
  }
  return true; // pas une IP : traité comme non sûr
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const words = (s: string) => norm(s).split(" ").filter(Boolean);
const overlap = (needle: string, hay: string) => {
  const w = words(needle), h = new Set(words(hay));
  return w.length ? w.filter((x) => h.has(x)).length / w.length : 0;
};

export class AudioRelay {
  private fetchImpl: typeof fetch;
  private lookup: (host: string) => Promise<string[]>;
  private now: () => number;
  private timeoutMs: number;
  private cacheTtlMs: number;
  private maxBytes: number;
  private maxCoverBytes: number;
  private maxStreams: number;
  private audioDir?: string;
  private youtube?: YoutubeSources;
  /** Morceaux YouTube dont le flux direct a été refusé en cours de lecture : on les télécharge. */
  private noStream = new Set<string>();
  private cache = new Map<string, { value: Resolved; exp: number }>();
  private inflight = new Map<string, Promise<Resolved>>();
  private streams = 0;

  constructor(o: AudioRelayOptions = {}) {
    this.fetchImpl = o.fetch ?? ((...a) => fetch(...a));
    this.lookup = o.lookup ?? (async (h) => (await dnsLookup(h, { all: true })).map((r) => r.address));
    this.now = o.now ?? (() => Date.now());
    this.timeoutMs = o.timeoutMs ?? 5000;
    this.cacheTtlMs = o.cacheTtlMs ?? 20 * 60 * 1000;
    this.maxBytes = o.maxBytes ?? 12 * 1024 * 1024;
    this.maxCoverBytes = o.maxCoverBytes ?? 2 * 1024 * 1024;
    this.maxStreams = o.maxStreams ?? 16;
    this.audioDir = o.audioDir ? resolve(o.audioDir) : undefined;
    this.youtube = o.youtube;
  }

  // ---- Validation des adresses (anti-SSRF) -----------------------------------------------------------------------
  /** Sources `itunes` : https, hôtes Apple seulement, ni identifiants ni port. */
  private checkApple(u: URL) {
    if (u.protocol !== "https:" || u.username || u.password || u.port || !isAppleHost(u.hostname)) throw new AudioError(502, "host_not_allowed");
  }
  /** Sources `url` : http(s) sur 80/443, jamais une adresse privée ou locale (IP littérale ou résolue par DNS). */
  private async checkPublic(u: URL) {
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) throw new AudioError(502, "host_not_allowed");
    if (u.port && u.port !== "80" && u.port !== "443") throw new AudioError(502, "host_not_allowed");
    const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) throw new AudioError(502, "private_address");
    if (isIP(host)) { if (isPrivateIp(host)) throw new AudioError(502, "private_address"); return; }
    let addrs: string[];
    try { addrs = await this.lookup(host); } catch { throw new AudioError(502, "dns_failed"); }
    if (addrs.length === 0 || addrs.some(isPrivateIp)) throw new AudioError(502, "private_address");
  }
  private checker(origin: "itunes" | "url"): (u: URL) => Promise<void> {
    return origin === "itunes" ? async (u) => this.checkApple(u) : (u) => this.checkPublic(u);
  }

  /** `fetch` sans suivi automatique des redirections : chaque saut est revalidé. Le délai ne couvre que l'arrivée des en-têtes. */
  private async safeFetch(url: URL, init: RequestInit, origin: "itunes" | "url"): Promise<Response> {
    const check = this.checker(origin);
    let cur = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await check(cur);
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
      let res: Response;
      try { res = await this.fetchImpl(cur.href, { ...init, redirect: "manual", signal: ctl.signal }); }
      catch (e) { throw (e as Error)?.name === "AbortError" ? new AudioError(504, "timeout") : new AudioError(502, "fetch_failed"); }
      finally { clearTimeout(timer); }
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        await res.body?.cancel().catch(() => {});
        if (!loc) throw new AudioError(502, "bad_redirect");
        try { cur = new URL(loc, cur); } catch { throw new AudioError(502, "bad_redirect"); }
        continue;
      }
      return res;
    }
    throw new AudioError(502, "too_many_redirects");
  }

  // ---- Résolution --------------------------------------------------------------------------------------------------
  /** Source → cible relayable. Cache mémoire avec expiration ; les appels simultanés partagent la même recherche. */
  resolve(source: AudioSource, hint: { title: string; artist: string }): Promise<Resolved> {
    const key = JSON.stringify(source);
    const hit = this.cache.get(key);
    if (hit && hit.exp > this.now()) return Promise.resolve(hit.value);
    if (hit) this.cache.delete(key);
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = this.doResolve(source, hint).then((v) => {
      if (this.cache.size > 500) this.cache.clear();
      this.cache.set(key, { value: v, exp: this.now() + this.cacheTtlMs });
      return v;
    }).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }
  forget(source: AudioSource) {
    this.cache.delete(JSON.stringify(source));
    if (source.type === "youtube") { this.youtube?.forget(source.id); this.noStream.add(source.id); } // flux refusé en cours de lecture : prochaine fois, téléchargement
  }

  private async doResolve(source: AudioSource, hint: { title: string; artist: string }): Promise<Resolved> {
    if (source.type === "file") {
      if (!this.audioDir) throw new AudioError(502, "no_audio_dir");
      const root = this.audioDir + sep;
      const file = resolve(join(this.audioDir, source.path));
      if (!file.startsWith(root) || !AUDIO_EXT.test(file)) throw new AudioError(502, "bad_path");
      const st = await stat(file).catch(() => null);
      if (!st?.isFile()) throw new AudioError(502, "file_missing");
      return { kind: "file", target: file, origin: "url" };
    }
    if (source.type === "youtube") {
      if (!this.youtube) throw new AudioError(502, "youtube_unavailable");
      // 1) fichier local ; 2) flux direct résolu par yt-dlp ; 3) extrait iTunes du même morceau ; 4) en dernier recours, téléchargement.
      const yt = this.youtube;
      const file = (target: string): Resolved => ({ kind: "file", target, origin: "url", youtube: true });
      try {
        const local = await yt.find(source.id);
        if (local) return file(local);
        if (yt.mode === "download") return file(await yt.ensure(source.id));
        if (!(yt.mode === "auto" && this.noStream.has(source.id))) {
          try {
            const s = await yt.stream(source.id, false, yt.mode === "auto" ? 2 : 3);
            return { kind: "remote", target: s.url, headers: s.headers, origin: "url", youtube: true };
          } catch (e) { if (yt.mode === "stream") throw e; }
        }
        // YouTube bloque (contrôle anti-robot, vidéo retirée…) : l'extrait iTunes répond tout de suite.
        try { return await this.searchItunes(`${hint.title} ${hint.artist}`, hint); } catch { /* pas d'extrait ressemblant */ }
        return file(await yt.ensure(source.id));
      } catch { throw new AudioError(502, "youtube_unavailable"); }
    }
    if (source.type === "url") {
      let u: URL;
      try { u = new URL(source.url); } catch { throw new AudioError(502, "bad_url"); }
      if (!AUDIO_EXT.test(u.pathname)) throw new AudioError(502, "bad_url");
      await this.checkPublic(u);
      return { kind: "remote", target: u.href, origin: "url" };
    }
    return this.searchItunes(source.query, hint);
  }

  /** iTunes Search : pays FR, 5 résultats ; on garde le résultat qui ressemble le plus au titre et à l'artiste attendus. */
  private async searchItunes(query: string, hint: { title: string; artist: string }): Promise<Resolved> {
    const search = new URL(ITUNES_SEARCH);
    search.search = new URLSearchParams({ term: query.slice(0, 120), entity: "song", limit: "5", country: "FR" }).toString();
    const res = await this.safeFetch(search, { headers: { accept: "application/json" } }, "itunes");
    if (!res.ok) { await res.body?.cancel().catch(() => {}); throw new AudioError(502, "itunes_status"); }
    let data: { results?: { trackName?: string; artistName?: string; previewUrl?: string; artworkUrl100?: string }[] };
    try {
      const text = await res.text();
      if (text.length > 1_000_000) throw new Error("trop gros");
      data = JSON.parse(text);
    } catch { throw new AudioError(502, "itunes_bad_json"); }
    let best: { score: number; r: NonNullable<typeof data.results>[number] } | null = null;
    for (const r of data.results ?? []) {
      if (typeof r?.previewUrl !== "string" || typeof r.trackName !== "string") continue;
      const score = overlap(hint.title, r.trackName) + 0.5 * overlap(hint.artist, r.artistName ?? "");
      if (!best || score > best.score) best = { score, r };
    }
    // Un résultat qui ne ressemble pas au morceau attendu fausserait la partie : on préfère sauter le morceau.
    if (!best || overlap(hint.title, best.r.trackName!) < 0.6) throw new AudioError(502, "no_match");
    let preview: URL;
    try { preview = new URL(best.r.previewUrl!); } catch { throw new AudioError(502, "bad_preview"); }
    this.checkApple(preview);
    let artwork: string | undefined;
    if (typeof best.r.artworkUrl100 === "string") {
      try {
        const a = new URL(best.r.artworkUrl100.replace(/\/\d+x\d+(bb)?\./, "/300x300bb."));
        this.checkApple(a);
        artwork = a.href;
      } catch { /* pas de pochette */ }
    }
    return { kind: "remote", target: preview.href, artwork, origin: "itunes" };
  }

  // ---- Diffusion ---------------------------------------------------------------------------------------------------
  private baseHeaders(type: string): Headers {
    const h = new Headers();
    h.set("content-type", type);
    h.set("cache-control", "no-store");
    h.set("accept-ranges", "bytes");
    h.set("x-content-type-options", "nosniff");
    h.set("content-disposition", "inline");
    return h;
  }

  /** Corps limité en taille et libérant le flux d'origine si le client part. */
  private limited(body: ReadableStream<Uint8Array>, max: number, done: () => void): ReadableStream<Uint8Array> {
    let n = 0;
    const reader = body.getReader();
    return new ReadableStream<Uint8Array>({
      async pull(ctl) {
        try {
          const { done: end, value } = await reader.read();
          if (end) { done(); ctl.close(); return; }
          n += value.byteLength;
          if (n > max) { done(); await reader.cancel().catch(() => {}); ctl.error(new Error("taille maximale dépassée")); return; }
          ctl.enqueue(value);
        } catch (e) { done(); ctl.error(e); }
      },
      cancel(reason) { done(); return reader.cancel(reason); },
    });
  }

  private parseRange(header: string | null | undefined): { start?: number; end?: number } | null {
    const m = header?.match(/^bytes=(\d*)-(\d*)$/);
    if (!m || (m[1] === "" && m[2] === "")) return null;
    return { start: m[1] === "" ? undefined : Number(m[1]), end: m[2] === "" ? undefined : Number(m[2]) };
  }

  /** Diffuse l'audio (200 ou 206 selon `Range`). */
  async stream(r: Resolved, rangeHeader: string | null | undefined): Promise<Response> {
    if (this.streams >= this.maxStreams) throw new AudioError(503, "busy");
    this.streams++;
    let released = false;
    const release = () => { if (!released) { released = true; this.streams--; } };
    try {
      const res = r.kind === "file" ? await this.streamFile(r.target, rangeHeader, release) : await this.streamRemote(r, rangeHeader, release);
      return res;
    } catch (e) { release(); throw e; }
  }

  private async streamFile(path: string, rangeHeader: string | null | undefined, release: () => void): Promise<Response> {
    const st = await stat(path).catch(() => null);
    if (!st?.isFile()) throw new AudioError(502, "file_missing");
    if (st.size > Math.max(this.maxBytes * 4, MAX_YOUTUBE_BYTES)) throw new AudioError(413, "too_large");
    const h = this.baseHeaders(MIME_BY_EXT[extname(path).toLowerCase()] ?? "application/octet-stream");
    const range = this.parseRange(rangeHeader);
    let start = 0, end = st.size - 1, status: 200 | 206 = 200;
    if (range) {
      start = range.start ?? Math.max(0, st.size - (range.end ?? 0));
      end = range.start === undefined ? st.size - 1 : Math.min(range.end ?? st.size - 1, st.size - 1);
      if (start > end || start >= st.size) { release(); h.set("content-range", `bytes */${st.size}`); return new Response(null, { status: 416, headers: h }); }
      status = 206;
      h.set("content-range", `bytes ${start}-${end}/${st.size}`);
    }
    h.set("content-length", String(end - start + 1));
    const rs = createReadStream(path, { start, end });
    rs.on("close", release);
    return new Response(Readable.toWeb(rs) as ReadableStream<Uint8Array>, { status, headers: h });
  }

  private async streamRemote(r: Resolved, rangeHeader: string | null | undefined, release: () => void): Promise<Response> {
    const range = this.parseRange(rangeHeader);
    const up = await this.safeFetch(new URL(r.target), { headers: { ...(r.headers ?? {}), accept: "audio/*,*/*;q=0.5", ...(range ? { range: rangeHeader! } : {}) } }, r.origin);
    if (up.status !== 200 && up.status !== 206) {
      await up.body?.cancel().catch(() => {});
      throw new AudioError(502, up.status === 403 || up.status === 404 || up.status === 410 ? "source_gone" : "upstream_status");
    }
    const rawType = (up.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    const ext = extname(new URL(r.target).pathname).toLowerCase();
    const max = r.youtube ? Math.max(this.maxBytes, MAX_YOUTUBE_BYTES) : this.maxBytes;
    const isAudio = rawType.startsWith("audio/") || (!!r.youtube && (rawType === "video/mp4" || rawType === "video/webm")) || (rawType === "application/octet-stream" || rawType === "video/mp4" || rawType === "") && !!MIME_BY_EXT[ext];
    if (!isAudio) { await up.body?.cancel().catch(() => {}); throw new AudioError(502, "not_audio"); }
    const type = rawType.startsWith("audio/") ? rawType : r.youtube ? (rawType === "video/webm" ? "audio/webm" : "audio/mp4") : MIME_BY_EXT[ext]!;
    const len = Number(up.headers.get("content-length") ?? NaN);
    if (Number.isFinite(len) && len > max) { await up.body?.cancel().catch(() => {}); throw new AudioError(413, "too_large"); }
    const h = this.baseHeaders(type);
    if (!up.body) throw new AudioError(502, "empty");
    // La source ignore `Range` (200) alors que le client en demande un : on découpe nous-mêmes (Safari l'exige pour l'audio).
    if (range && up.status === 200) {
      if (!Number.isFinite(len)) { release(); return new Response(this.limited(up.body, max, () => {}), { status: 200, headers: h }); }
      const buf = new Uint8Array(await new Response(this.limited(up.body, max, () => {})).arrayBuffer());
      release();
      const start = range.start ?? Math.max(0, buf.length - (range.end ?? 0));
      const end = range.start === undefined ? buf.length - 1 : Math.min(range.end ?? buf.length - 1, buf.length - 1);
      if (start > end || start >= buf.length) { h.set("content-range", `bytes */${buf.length}`); return new Response(null, { status: 416, headers: h }); }
      h.set("content-range", `bytes ${start}-${end}/${buf.length}`);
      h.set("content-length", String(end - start + 1));
      return new Response(buf.slice(start, end + 1), { status: 206, headers: h });
    }
    if (Number.isFinite(len)) h.set("content-length", String(len));
    const cr = up.headers.get("content-range");
    if (up.status === 206 && cr) h.set("content-range", cr);
    return new Response(this.limited(up.body, max, release), { status: up.status, headers: h });
  }

  /** Pochette (iTunes) : image seulement, taille limitée. `null` = pas de pochette. */
  async cover(r: Resolved): Promise<Response | null> {
    return r.artwork ? this.image(r.artwork, "itunes") : null;
  }

  /** Pochette donnée par un lien https (JSON du thème) ou miniature YouTube : mêmes limites (image, taille, hôte public). */
  coverUrl(url: string): Promise<Response | null> { return this.image(url, "url"); }

  private async image(url: string, origin: "itunes" | "url"): Promise<Response | null> {
    const up = await this.safeFetch(new URL(url), { headers: { accept: "image/*" } }, origin);
    const type = (up.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    const len = Number(up.headers.get("content-length") ?? NaN);
    if (!up.ok || !up.body || !/^image\/(jpeg|png|webp)$/.test(type) || (Number.isFinite(len) && len > this.maxCoverBytes)) {
      await up.body?.cancel().catch(() => {});
      return null;
    }
    const h = new Headers({ "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
    return new Response(this.limited(up.body, this.maxCoverBytes, () => {}), { status: 200, headers: h });
  }
}
