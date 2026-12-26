import { execFile } from "node:child_process";
import { chmod, mkdir, readdir, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { forgetYoutube, resolveYoutube, YT_CLIENT_ARGS } from "./devyt.js";

/**
 * Bibliothèque de musique du blind test pour les sources `{ type: "youtube", id }` :
 *  1. si `<musicDir>/<id>.(m4a|mp3|ogg|webm|opus)` existe, c'est ce fichier local (aucun réseau) ;
 *  2. sinon yt-dlp le télécharge dans ce dossier (une seule fois : les parties suivantes le trouvent déjà là).
 * Ordre par défaut (SALON_YT_MODE=auto) : fichier local, puis FLUX DIRECT (yt-dlp résout l'adresse, le serveur relaie avec `Range`, rien n'est
 * écrit : même principe que /dev/music), puis, en dernier recours seulement, TÉLÉCHARGEMENT dans la bibliothèque (YouTube refuse parfois
 * l'adresse du flux : 403). `stream` ou `download` forcent un seul des deux.
 * Le serveur résout (ou télécharge) le morceau en cours ET les suivants dès que la phase le permet : le morceau d'après est donc
 * prêt pendant que le précédent joue. Les téléchargements sont dédoublonnés et limités en nombre (file d'attente).
 * Le binaire yt-dlp vient de `SALON_YTDLP`, sinon du PATH, sinon il est téléchargé une fois dans `<binDir>`.
 */

const execP = promisify(execFile);
export type Exec = (file: string, args: string[], opts?: { timeout?: number; maxBuffer?: number }) => Promise<{ stdout: string }>;

/** auto : fichier local, puis flux direct (comme /dev/music), puis téléchargement en dernier recours ; stream / download : un seul des deux. */
export type YtMode = "auto" | "stream" | "download";

export class YtLibraryError extends Error { constructor(readonly code: string, message?: string) { super(message ?? code); } }

export const YT_ID = /^[\w-]{11}$/;
export const MUSIC_EXT = /\.(m4a|mp3|ogg|opus|webm|mp4)$/i;
/** YouTube change souvent : le binaire téléchargé par le serveur est renouvelé au-delà de cet âge. */
const BIN_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export interface YtLibraryOptions {
  musicDir: string;
  /** Dossier du binaire téléchargé (par défaut : à côté de la bibliothèque). */
  binDir?: string;
  exec?: Exec;
  fetch?: typeof fetch;
  /** Téléchargements simultanés au plus. */
  concurrency?: number;
  timeoutMs?: number;
  /** Binaire forcé (sinon SALON_YTDLP, sinon PATH, sinon téléchargement). */
  bin?: string;
  platform?: NodeJS.Platform;
  arch?: string;
  mode?: YtMode;
}

export class YoutubeLibrary {
  readonly musicDir: string;
  readonly mode: YtMode;
  private binDir: string;
  private exec: Exec;
  private fetchImpl: typeof fetch;
  private concurrency: number;
  private timeoutMs: number;
  private forcedBin?: string;
  private platform: NodeJS.Platform;
  private arch: string;
  private active = 0;
  private waiting: (() => void)[] = [];
  private inflight = new Map<string, Promise<string>>();
  private binPromise: Promise<string> | null = null;

  constructor(o: YtLibraryOptions) {
    this.musicDir = o.musicDir;
    this.mode = o.mode ?? (process.env.SALON_YT_MODE === "stream" || process.env.SALON_YT_MODE === "download" ? process.env.SALON_YT_MODE : "auto");
    this.binDir = o.binDir ?? join(o.musicDir, "..", "bin");
    this.exec = o.exec ?? ((f, a, opts) => execP(f, a, { ...opts, encoding: "utf8" }) as Promise<{ stdout: string }>);
    this.fetchImpl = o.fetch ?? ((...a) => fetch(...a));
    this.concurrency = o.concurrency ?? 2;
    this.timeoutMs = o.timeoutMs ?? 180_000;
    this.forcedBin = o.bin ?? process.env.SALON_YTDLP;
    this.platform = o.platform ?? process.platform;
    this.arch = o.arch ?? process.arch;
  }

  /** Fichier déjà présent dans la bibliothèque (chemin absolu), sinon null. */
  async find(id: string): Promise<string | null> {
    if (!YT_ID.test(id)) return null;
    let names: string[];
    try { names = await readdir(this.musicDir); } catch { return null; }
    const hit = names.filter((n) => n.startsWith(`${id}.`) && MUSIC_EXT.test(n)).sort((a, b) => (/\.m4a$/i.test(b) ? 1 : 0) - (/\.m4a$/i.test(a) ? 1 : 0))[0];
    if (!hit) return null;
    const p = join(this.musicDir, hit);
    return (await stat(p).catch(() => null))?.isFile() ? p : null;
  }

  /** Mode « stream » : adresse du flux audio de la vidéo (résolue par yt-dlp, gardée 15 min), relayée par le serveur. Aucun fichier écrit. */
  async stream(id: string, force = false, attempts = 3): Promise<{ url: string; headers: Record<string, string> }> {
    if (!YT_ID.test(id)) throw new YtLibraryError("bad_id");
    await this.slot();
    try {
      const bin = await this.binary();
      // YouTube renvoie parfois une adresse de flux refusée (403) : on la teste d'une requête d'un octet et on la résout à nouveau (3 essais).
      let last = "resolve_failed";
      for (let attempt = 0; attempt < attempts; attempt++) {
        const v = await resolveYoutube(id, force || attempt > 0, Date.now(), bin);
        try {
          const probe = await this.fetchImpl(v.url, { headers: { ...v.headers, range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
          await probe.body?.cancel().catch(() => {});
          if (probe.status === 200 || probe.status === 206) return { url: v.url, headers: v.headers };
          last = `flux refusé (${probe.status})`;
        } catch { last = "flux injoignable"; }
        forgetYoutube(id);
      }
      throw new YtLibraryError("resolve_failed", last);
    } catch (e) {
      if (e instanceof YtLibraryError) throw e;
      throw new YtLibraryError((e as { status?: number }).status === 503 ? "ytdlp_missing" : "resolve_failed", String((e as Error).message));
    } finally { this.release(); }
  }
  forget(id: string) { forgetYoutube(id); }

  /** Le fichier local de ce morceau : trouvé dans la bibliothèque, sinon téléchargé par yt-dlp (file d'attente, dédoublonné). */
  ensure(id: string): Promise<string> {
    if (!YT_ID.test(id)) return Promise.reject(new YtLibraryError("bad_id"));
    const pending = this.inflight.get(id);
    if (pending) return pending;
    const p = (async () => {
      const have = await this.find(id);
      if (have) return have;
      await this.slot();
      try {
        const again = await this.find(id); // un autre appel a pu le terminer pendant l'attente
        if (again) return again;
        return await this.download(id);
      } finally { this.release(); }
    })().finally(() => this.inflight.delete(id));
    this.inflight.set(id, p);
    return p;
  }

  private slot(): Promise<void> {
    if (this.active < this.concurrency) { this.active++; return Promise.resolve(); }
    return new Promise((res) => this.waiting.push(() => { this.active++; res(); }));
  }
  private release() { this.active--; this.waiting.shift()?.(); }

  private async download(id: string): Promise<string> {
    const bin = await this.binary();
    await mkdir(this.musicDir, { recursive: true });
    try {
      await this.exec(bin, [
        "--no-playlist", "--no-warnings", "--no-progress", ...YT_CLIENT_ARGS,
        "-f", "bestaudio[ext=m4a]/bestaudio/18/worst[acodec!=none]", "-o", join(this.musicDir, `${id}.%(ext)s`),
        `https://www.youtube.com/watch?v=${id}`,
      ], { timeout: this.timeoutMs, maxBuffer: 10 * 1024 * 1024 });
    } catch (e) {
      const err = e as NodeJS.ErrnoException & { stderr?: string };
      throw new YtLibraryError(err.code === "ENOENT" ? "ytdlp_missing" : "download_failed", (err.stderr || err.message || "yt-dlp a échoué").slice(0, 300));
    }
    const got = await this.find(id);
    if (!got) throw new YtLibraryError("download_failed", "yt-dlp n'a produit aucun fichier audio");
    return got;
  }

  /** Chemin du binaire yt-dlp : forcé, présent dans le PATH, déjà téléchargé, sinon téléchargé maintenant (une seule fois). */
  binary(): Promise<string> {
    this.binPromise ??= this.findBinary().catch((e) => { this.binPromise = null; throw e; });
    return this.binPromise;
  }
  private async findBinary(): Promise<string> {
    if (this.forcedBin) return this.forcedBin;
    try { await this.exec("yt-dlp", ["--version"], { timeout: 10_000 }); return "yt-dlp"; } catch { /* pas dans le PATH */ }
    const local = join(this.binDir, "yt-dlp");
    const have = await stat(local).catch(() => null);
    if (have?.isFile() && Date.now() - have.mtimeMs < BIN_MAX_AGE_MS) return local;
    // Trop ancien : on le renouvelle ; si le renouvellement échoue, l'ancien reste utilisé.
    try { return await this.fetchBinary(local); } catch (e) { if (have?.isFile()) return local; throw e; }
  }
  private async fetchBinary(local: string): Promise<string> {
    if (this.platform !== "linux" && this.platform !== "darwin") throw new YtLibraryError("ytdlp_missing", "yt-dlp introuvable : installez-le ou définissez SALON_YTDLP");
    const asset = this.platform === "darwin" ? "yt-dlp_macos" : this.arch === "arm64" ? "yt-dlp_linux_aarch64" : "yt-dlp_linux";
    let res: Response;
    try { res = await this.fetchImpl(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`, { redirect: "follow", signal: AbortSignal.timeout(120_000) }); }
    catch { throw new YtLibraryError("ytdlp_missing", "yt-dlp introuvable et téléchargement impossible"); }
    if (!res.ok) throw new YtLibraryError("ytdlp_missing", `téléchargement de yt-dlp refusé (${res.status})`);
    await mkdir(this.binDir, { recursive: true });
    const tmp = `${local}.tmp`;
    await writeFile(tmp, Buffer.from(await res.arrayBuffer()));
    await chmod(tmp, 0o755);
    await rename(tmp, local);
    return local;
  }
}
