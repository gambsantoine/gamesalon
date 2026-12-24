import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.js";

let app: ReturnType<typeof createApp>;
afterEach(() => app.close());

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), "salon-static-"));
  mkdirSync(join(dir, "assets")); mkdirSync(join(dir, "avatars"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>x</title>");
  writeFileSync(join(dir, "robots.txt"), "User-agent: *");
  writeFileSync(join(dir, "sitemap.xml"), "<urlset/>");
  writeFileSync(join(dir, "manifest.webmanifest"), "{}");
  writeFileSync(join(dir, "sw.js"), "self.skipWaiting()");
  writeFileSync(join(dir, "offline.html"), "<!doctype html><title>off</title>");
  writeFileSync(join(dir, "assets", "a-123.js"), "1");
  app = createApp({ games: [], staticDir: dir });
  return `http://127.0.0.1:${await app.listen(0)}`;
}

describe("fichiers statiques et SEO", () => {
  it("types MIME des fichiers de référencement", async () => {
    const u = await boot();
    expect((await fetch(`${u}/robots.txt`)).headers.get("content-type")).toContain("text/plain");
    expect((await fetch(`${u}/sitemap.xml`)).headers.get("content-type")).toContain("application/xml");
    expect((await fetch(`${u}/manifest.webmanifest`)).headers.get("content-type")).toBe("application/manifest+json");
    expect((await fetch(`${u}/assets/a-123.js`)).headers.get("cache-control")).toContain("immutable");
  });
  it("fichier absent avec extension : vrai 404 ; dossier ou route d'application : page d'entrée", async () => {
    const u = await boot();
    expect((await fetch(`${u}/nope.png`)).status).toBe(404);
    expect((await fetch(`${u}/avatars`)).status).toBe(200);
    const r = await fetch(`${u}/play`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
  });
  it("pages privées en noindex (en-tête), pages publiques non", async () => {
    const u = await boot();
    for (const p of ["/room/abc", "/tv", "/link", "/pair/123456", "/play/ABCDE"]) expect((await fetch(`${u}${p}`)).headers.get("x-robots-tag"), p).toBe("noindex, nofollow");
    for (const p of ["/", "/play"]) expect((await fetch(`${u}${p}`)).headers.get("x-robots-tag"), p).toBeNull();
  });
  it("service worker : revalidé, portée racine, JavaScript ; manifeste PWA ; page hors-ligne en noindex", async () => {
    const u = await boot();
    const sw = await fetch(`${u}/sw.js`);
    expect(sw.headers.get("content-type")).toContain("javascript");
    expect(sw.headers.get("cache-control")).toBe("no-cache");
    expect(sw.headers.get("service-worker-allowed")).toBe("/");
    expect(sw.headers.get("x-robots-tag")).toBeNull();
    expect((await fetch(`${u}/manifest.webmanifest`)).headers.get("cache-control")).toBe("no-cache");
    expect((await fetch(`${u}/offline.html`)).headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});
