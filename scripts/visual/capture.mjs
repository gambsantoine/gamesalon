#!/usr/bin/env node
// Usage : node capture.mjs <scénario|all> [LxH] [mobile] [--server URL] [--nobuild] [--ref]
//   ex.  node capture.mjs TelJeu 402x874 mobile      node capture.mjs HostQuestion 1920x1080      node capture.mjs all
// Sorties (dans le scratchpad) : live/<scénario>_<LxH>.png, sbs/…png (maquette | rendu), diff/…png (rouge = écart).
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { dir, launch, sleep, SCRATCH } from "./common.mjs";
import { ensureBuild, startServer, settle } from "./lib.mjs";
import { SCENARIOS, plan, refName } from "./scenarios.mjs";
import { compare } from "./compare.mjs";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const pos = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--server");
const which = pos[0] ?? "all";
const sizeArg = pos.find((a) => /^\d+x\d+$/.test(a));
const mobileArg = pos.includes("mobile");

if (!flag("--nobuild") && !process.env.VISUAL_NOBUILD) ensureBuild(flag("--build"));
if (!existsSync(`${dir("ref")}/TvLobby.png`)) { console.log("génération des maquettes…"); execFileSync("node", [new URL("./ref.mjs", import.meta.url).pathname], { stdio: "inherit" }); }

const jobs = which === "all" ? plan() : [{ name: which, ...(sizeArg ? { W: +sizeArg.split("x")[0], H: +sizeArg.split("x")[1] } : { W: SCENARIOS[which]?.size[0], H: SCENARIOS[which]?.size[1] }) }];
if (which !== "all" && !SCENARIOS[which]) { console.error("scénario inconnu. Disponibles :", Object.keys(SCENARIOS).join(", ")); process.exit(2); }
const only = opt("--only"); // sous-chaîne pour filtrer en mode all
const browser = await launch();
const results = [];
for (const j of jobs) {
  if (only && !j.name.includes(only)) continue;
  const sc = SCENARIOS[j.name]; const key = `${j.name}_${j.W}x${j.H}`; const ref = refName(sc, j.W);
  const t0 = Date.now(); let srv, page, status = "ok", err = "";
  try {
    srv = opt("--server") ? { base: opt("--server"), stop() {} } : await startServer();
    const c = { base: srv.base, browser, W: j.W, H: j.H, mobile: sc.mobile || mobileArg };
    page = await sc.run(c);
    await settle(page, 700);
    await page.screenshot({ path: `${dir("live")}/${key}.png` });
    const pe = (page.errors ?? []).filter((e) => !/favicon|Failed to load resource/.test(e));
    if (pe.length) err = "erreurs page : " + pe.slice(0, 2).join(" | ");
  } catch (e) { status = "ÉCHEC"; err = String(e.message ?? e).slice(0, 300); }
  finally {
    for (const ctx of browser.contexts()) await ctx.close().catch(() => {});
    srv?.stop();
  }
  let cmp = null;
  if (status === "ok") cmp = await compare(browser, key, ref);
  const line = { key, ref, status, ms: Date.now() - t0, diffPct: cmp?.pct, err };
  results.push(line);
  console.log(`${status === "ok" ? "✔" : "✘"} ${key.padEnd(34)} ref=${ref.padEnd(16)} écart≈${cmp?.pct ?? "-"}% ${err}`);
}
await browser.close();
const f = `${SCRATCH}/capture-results.json`;
const prev = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
for (const r of results) prev[r.key] = r;
writeFileSync(f, JSON.stringify(prev, null, 1));
process.exit(0);
