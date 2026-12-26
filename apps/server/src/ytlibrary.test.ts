import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AudioRelay } from "./audio.js";
import { YoutubeLibrary, YtLibraryError, type Exec } from "./ytlibrary.js";

const ID = "dND8ysuZqlA";
const dirs = () => {
  const root = mkdtempSync(join(tmpdir(), "salon-yt-"));
  const musicDir = join(root, "music");
  mkdirSync(musicDir, { recursive: true });
  return { musicDir, binDir: join(root, "bin") };
};
/** Faux yt-dlp : écrit le fichier demandé par `-o`. */
const fakeDownload = (calls: string[][], wait = 0): Exec => async (_f, a) => {
  calls.push(a);
  if (wait) await new Promise((r) => setTimeout(r, wait));
  writeFileSync(a[a.indexOf("-o") + 1]!.replace("%(ext)s", "m4a"), "audio");
  return { stdout: "" };
};

describe("bibliothèque musicale YouTube", () => {
  it("trouve d'abord le fichier local (les fichiers partiels sont ignorés), sans lancer yt-dlp", async () => {
    const d = dirs();
    const calls: string[][] = [];
    const lib = new YoutubeLibrary({ ...d, exec: fakeDownload(calls), bin: "yt-dlp" });
    expect(await lib.find(ID)).toBeNull();
    writeFileSync(join(d.musicDir, `${ID}.m4a`), "audio");
    writeFileSync(join(d.musicDir, `${ID}.mp3.part`), "partiel");
    expect(await lib.find(ID)).toBe(join(d.musicDir, `${ID}.m4a`));
    expect(await lib.ensure(ID)).toBe(join(d.musicDir, `${ID}.m4a`));
    expect(calls).toHaveLength(0);
  });

  it("télécharge ce qui manque une seule fois, même demandé deux fois en même temps, et refuse les identifiants invalides", async () => {
    const d = dirs();
    const calls: string[][] = [];
    const lib = new YoutubeLibrary({ ...d, exec: fakeDownload(calls), bin: "yt-dlp" });
    const [a, b] = await Promise.all([lib.ensure(ID), lib.ensure(ID)]);
    expect(a).toBe(b);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain(`https://www.youtube.com/watch?v=${ID}`);
    expect(calls[0]).toContain("--no-playlist");
    expect(await readdir(d.musicDir)).toEqual([`${ID}.m4a`]);
    await expect(lib.ensure("../../etc/passwd")).rejects.toBeInstanceOf(YtLibraryError);
  });

  it("limite les téléchargements simultanés", async () => {
    const d = dirs();
    let live = 0, peak = 0;
    const inner = fakeDownload([], 20);
    const exec: Exec = async (f, a, o) => { live++; peak = Math.max(peak, live); try { return await inner(f, a, o); } finally { live--; } };
    const lib = new YoutubeLibrary({ ...d, exec, bin: "yt-dlp", concurrency: 2 });
    await Promise.all(["aaaaaaaaaa1", "aaaaaaaaaa2", "aaaaaaaaaa3", "aaaaaaaaaa4"].map((id) => lib.ensure(id)));
    expect(peak).toBe(2);
  });

  it("mode téléchargement : un échec de yt-dlp devient « youtube_unavailable » côté relais ; le fichier local passe avant tout", async () => {
    const d = dirs();
    const broken = new YoutubeLibrary({ ...d, exec: async () => { throw Object.assign(new Error("nope"), { code: "ENOENT" }); }, bin: "yt-dlp", mode: "download" });
    const relay = new AudioRelay({ youtube: broken });
    await expect(relay.resolve({ type: "youtube", id: ID }, { title: "t", artist: "a" })).rejects.toMatchObject({ code: "youtube_unavailable" });
    writeFileSync(join(d.musicDir, `${ID}.m4a`), "audio");
    const relay2 = new AudioRelay({ youtube: broken });
    expect(await relay2.resolve({ type: "youtube", id: ID }, { title: "t", artist: "a" })).toMatchObject({ kind: "file", target: join(d.musicDir, `${ID}.m4a`) });
  });

  it("mode auto : flux refusé (YouTube bloque) : l'extrait iTunes du même morceau prend le relais, sans télécharger", async () => {
    const refused = { mode: "auto" as const, find: async () => null, ensure: async (): Promise<string> => { throw new Error("ne doit pas télécharger"); }, stream: async (): Promise<never> => { throw new YtLibraryError("resolve_failed", "bot"); }, forget: () => {} };
    const fetchItunes = (async () => new Response(JSON.stringify({ results: [{ trackName: "Bohemian Rhapsody", artistName: "Queen", previewUrl: "https://audio-ssl.itunes.apple.com/a.m4a" }] }))) as typeof fetch;
    const relay = new AudioRelay({ youtube: refused, fetch: fetchItunes });
    expect(await relay.resolve({ type: "youtube", id: ID }, { title: "Bohemian Rhapsody", artist: "Queen" })).toMatchObject({ kind: "remote", target: "https://audio-ssl.itunes.apple.com/a.m4a", origin: "itunes" });
  });

  it("mode auto : flux direct d'abord ; s'il est refusé et qu'iTunes n'a rien, téléchargement en dernier recours", async () => {
    const d = dirs();
    const calls: string[] = [];
    const lib = new YoutubeLibrary({ ...d, bin: "yt-dlp", exec: fakeDownload([]) });
    const ok = { stream: async () => { calls.push("stream"); return { url: "https://rr1---sn-x.googlevideo.com/v", headers: {} }; } };
    const refused = { stream: async (): Promise<never> => { calls.push("stream-refusé"); throw new YtLibraryError("resolve_failed", "403"); } };
    const noItunes = (async () => new Response(JSON.stringify({ results: [] }))) as typeof fetch;
    const mk = (s: typeof ok | typeof refused) => new AudioRelay({ fetch: noItunes, youtube: { mode: "auto", find: (id) => lib.find(id), ensure: (id) => { calls.push("download"); return lib.ensure(id); }, forget: () => {}, ...s } });
    expect(await mk(ok).resolve({ type: "youtube", id: ID }, { title: "t", artist: "a" })).toMatchObject({ kind: "remote" });
    expect(calls).toEqual(["stream"]);
    calls.length = 0;
    expect(await mk(refused).resolve({ type: "youtube", id: ID }, { title: "t", artist: "a" })).toMatchObject({ kind: "file" });
    expect(calls).toEqual(["stream-refusé", "download"]);
  });

  it("mode « stream » (expérimental) : rien n'est téléchargé, le flux résolu est relayé avec ses en-têtes", async () => {
    const d = dirs();
    expect(new YoutubeLibrary({ ...d, bin: "yt-dlp" }).mode).toBe("auto");
    const fake = {
      mode: "stream" as const, find: async () => null, ensure: async (): Promise<string> => { throw new Error("ne doit pas télécharger"); },
      stream: async () => ({ url: "https://rr1---sn-x.googlevideo.com/videoplayback?id=1", headers: { "user-agent": "ua" } }), forget: () => {},
    };
    const relay = new AudioRelay({ youtube: fake });
    expect(await relay.resolve({ type: "youtube", id: ID }, { title: "t", artist: "a" }))
      .toMatchObject({ kind: "remote", target: "https://rr1---sn-x.googlevideo.com/videoplayback?id=1", headers: { "user-agent": "ua" } });
  });
});
