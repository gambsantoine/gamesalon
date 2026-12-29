/* Service worker minimal et sûr de Canapé Club.
 * - Jamais de cache pour : WebSocket (/ws), /api (dont /api/audio), méthodes non-GET, routes dynamiques.
 * - Navigations : réseau d'abord ; hors-ligne => /offline.html (page explicative).
 * - /assets/* (noms hachés, immuables) : cache d'abord, rempli à la volée.
 * - Mise à jour : skipWaiting + claim, SANS rechargement forcé : la page ouverte garde son code jusqu'à la prochaine navigation.
 */
const VERSION = "v1";
const SHELL = `canape-shell-${VERSION}`;
const ASSETS = `canape-assets-${VERSION}`;
const PRECACHE = ["/offline.html", "/favicon.svg", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  if (p === "/ws" || p.startsWith("/api/") || p === "/sw.js" || p.startsWith("/blindtest/") || req.headers.has("range")) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(async () => (await caches.match("/offline.html")) ?? Response.error()));
    return;
  }
  if (p.startsWith("/assets/")) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }
  if (PRECACHE.includes(p)) event.respondWith(caches.match(req).then((hit) => hit ?? fetch(req)));
});
