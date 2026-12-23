#!/usr/bin/env node
// Rend les maquettes (.dc.html) à leur taille exacte -> OUT/ref/<Planche>.png
// Usage : node ref.mjs [Planche ...]   (sans argument : toutes les planches de maquettes/)
import { createServer } from "node:http";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve, extname } from "node:path";
import { HERE, dir, launch, sleep } from "./common.mjs";

const MQ = resolve(HERE, "maquettes");
const canvas = JSON.parse(readFileSync(resolve(MQ, "canvas.json"), "utf8")).boards;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json" };
const srv = createServer((q, r) => {
  const f = resolve(MQ, "." + decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(MQ) || !existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }); r.end(readFileSync(f));
}).listen(0);
const port = srv.address().port;
const want = process.argv.slice(2);
const names = readdirSync(MQ).filter((f) => f.endsWith(".dc.html")).map((f) => f.replace(".dc.html", "")).filter((n) => !want.length || want.includes(n));
const b = await launch();
const out = dir("ref");
for (const n of names) {
  const bd = canvas[`${n}.dc.html`]; if (!bd) { console.log("pas de taille pour", n); continue; }
  const ctx = await b.newContext({ viewport: { width: bd.w, height: bd.h }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${port}/${n}.dc.html`, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready); await sleep(600);
  await p.screenshot({ path: `${out}/${n}.png` });
  await ctx.close(); console.log("ref", n, `${bd.w}x${bd.h}`);
}
await b.close(); srv.close();
