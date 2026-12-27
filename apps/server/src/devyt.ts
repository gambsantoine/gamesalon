import { execFile } from "node:child_process";
import { promisify } from "node:util";

/**
 * OUTIL DE TEST (page /dev/music), jamais utilisé par les jeux : résout le flux audio d'une vidéo YouTube avec `yt-dlp`
 * (binaire installé à part, voir Dockerfile `INSTALL_YTDLP`), comme le script `stream_v2.py`. Actif seulement avec
 * SALON_DEV_AUDIO=1. Rien n'est écrit sur disque : on garde l'adresse du flux en mémoire et le serveur la relaie avec `Range`.
 */

const run = promisify(execFile);
const ID_RE = /^[\w-]{11}$/;
const TTL = 15 * 60 * 1000;

export interface YtStream { url: string; headers: Record<string, string>; title: string; duration?: number; exp: number }

export class YtError extends Error { constructor(readonly status: 400 | 502 | 503, message: string) { super(message); } }

/** Identifiant (11 caractères) d'un lien YouTube ou d'un id nu ; null si ce n'est pas YouTube. */
export function youtubeId(text: string): string | null {
  const t = text.trim();
  if (ID_RE.test(t)) return t;
  let u: URL;
  try { u = new URL(t); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  let cand = "";
  if (host === "youtu.be") cand = u.pathname.slice(1, 12);
  else if (host === "youtube.com" || host === "music.youtube.com") {
    if (u.pathname === "/watch") cand = u.searchParams.get("v") ?? "";
    else cand = /^\/(?:shorts|embed|live)\/([\w-]{11})/.exec(u.pathname)?.[1] ?? "";
  }
  return ID_RE.test(cand) ? cand : null;
}

/** Le flux relayé doit venir des serveurs vidéo de Google (jamais une adresse choisie par le client). */
export const isGoogleVideoHost = (h: string) => /(^|\.)googlevideo\.com$/i.test(h);

/**
 * YouTube refuse souvent le client par défaut (« Sign in to confirm you're not a bot ») : on interroge aussi les clients « intégré » et
 * « music », qui répondent encore. Ils n'offrent pas toujours de piste audio seule : le format 18 (MP4 léger, image + son) sert alors.
 */
export const YT_CLIENT_ARGS = ["--extractor-args", "youtube:player_client=default,web_embedded,web_music", "--js-runtimes", "node"];
/** Adresse directe (https) seulement : le serveur ne sait pas relayer une liste HLS. */
export const YT_STREAM_FORMAT = "bestaudio[ext=m4a][protocol^=http]/bestaudio[protocol^=http]/18/worst[acodec!=none][protocol^=http]";

const bin = () => process.env.SALON_YTDLP || "yt-dlp";
const cache = new Map<string, YtStream>();

/** Version de yt-dlp, ou erreur lisible s'il n'est pas installé. */
export async function ytdlpVersion(): Promise<{ version: string; runtimes: string }> {
  try {
    const v = (await run(bin(), ["--version"], { timeout: 10_000 })).stdout.trim();
    return { version: v, runtimes: `node ${process.version}` };
  } catch (e) {
    throw new YtError(503, (e as NodeJS.ErrnoException).code === "ENOENT" ? "yt-dlp introuvable sur le serveur (ARG INSTALL_YTDLP=1 dans le Dockerfile, ou SALON_YTDLP=/chemin/yt-dlp)" : `yt-dlp : ${String((e as Error).message).slice(0, 300)}`);
  }
}

export const forgetYoutube = (id: string) => { cache.delete(id); };

export async function resolveYoutube(id: string, force = false, now = Date.now(), binPath: string = bin()): Promise<YtStream> {
  if (!ID_RE.test(id)) throw new YtError(400, "identifiant invalide");
  const hit = cache.get(id);
  if (hit && !force && hit.exp > now) return hit;
  let out: string;
  try {
    // `--js-runtimes node` : YouTube exige un moteur JavaScript, Node est déjà là. `-j` : métadonnées + adresse du flux, sans téléchargement.
    out = (await run(binPath, ["--no-playlist", "--no-warnings", "-f", YT_STREAM_FORMAT, ...YT_CLIENT_ARGS, "-j", `https://www.youtube.com/watch?v=${id}`], { timeout: 60_000, maxBuffer: 20 * 1024 * 1024 })).stdout;
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stderr?: string };
    if (err.code === "ENOENT") throw new YtError(503, "yt-dlp introuvable sur le serveur (ARG INSTALL_YTDLP=1 dans le Dockerfile, ou SALON_YTDLP)");
    throw new YtError(502, (err.stderr || err.message || "yt-dlp a échoué").replace(/^ERROR: /m, "").trim().slice(0, 400));
  }
  let info: { url?: string; title?: string; duration?: number; http_headers?: Record<string, string> };
  try { info = JSON.parse(out.split("\n")[0]!); } catch { throw new YtError(502, "réponse yt-dlp illisible"); }
  if (!info.url) throw new YtError(502, "aucun flux audio dans la réponse de yt-dlp");
  let host = "";
  try { const u = new URL(info.url); if (u.protocol === "https:") host = u.hostname; } catch { /* hôte vide */ }
  if (!isGoogleVideoHost(host)) throw new YtError(502, "flux hors serveurs vidéo Google : refusé");
  const v: YtStream = { url: info.url, headers: info.http_headers ?? {}, title: info.title ?? id, duration: info.duration, exp: now + TTL };
  if (cache.size > 100) cache.clear();
  cache.set(id, v);
  return v;
}
