// Génère les icônes PWA (maskable 512 : dé réduit dans la zone sûre de 80 %) avec le Chromium du banc de captures.
// Usage : LD_LIBRARY_PATH=… node scripts/make-icons.mjs
import { launch } from "./visual/common.mjs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const out = resolve(dirname(fileURLToPath(import.meta.url)), "../apps/web/public");
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512"><rect width="64" height="64" fill="#0F0B24"/><g transform="translate(32 32) scale(${inner}) translate(-32 -32)"><rect x="11" y="11" width="42" height="42" rx="10" fill="#C6FF3D"/><g fill="#0F0B24"><circle cx="22.3" cy="22.3" r="4"/><circle cx="41.7" cy="22.3" r="4"/><circle cx="32" cy="32" r="4"/><circle cx="22.3" cy="41.7" r="4"/><circle cx="41.7" cy="41.7" r="4"/></g></g></svg>`;
const b = await launch();
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
for (const [name, s] of [["icon-maskable-512.png", 0.8]]) {
  await p.setContent(`<body style="margin:0">${svg(s)}</body>`);
  await p.screenshot({ path: resolve(out, name) });
}
await b.close();
