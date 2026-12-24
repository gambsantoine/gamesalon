#!/usr/bin/env node
// Vérifie qu'aucune page de la room ne défile sur téléphone : scrollHeight <= innerHeight et scrollY reste 0 après scrollTo.
// Usage : node scroll-check.mjs [Scénario,Scénario…] [LxH,LxH…]   (captures dans live/scroll_<scénario>_<LxH>.png)
import { dir, launch, sleep } from "./common.mjs";
import { startServer, settle } from "./lib.mjs";
import { SCENARIOS } from "./scenarios.mjs";
const names = (process.argv[2] ?? "TelLobby,TelHote,TelChoixJeu,TelChoixQuiz,TelJeu,TelAttente,TelBonne,TelFausse").split(",");
const sizes = (process.argv[3] ?? "402x874,360x780,320x568,412x915,844x390").split(",");
const browser = await launch();
let bad = 0;
for (const name of names) for (const sz of sizes) {
  const [W, H] = sz.split("x").map(Number);
  let srv;
  try {
    srv = await startServer();
    const page = await SCENARIOS[name].run({ base: srv.base, browser, W, H, mobile: true });
    await settle(page, 600);
    const m = await page.evaluate(async () => {
      scrollTo(0, 9999); document.scrollingElement.scrollTop = 9999; await new Promise((r) => setTimeout(r, 100));
      return { sh: document.documentElement.scrollHeight, bh: document.body.scrollHeight, ih: innerHeight, y: scrollY, sw: document.documentElement.scrollWidth, iw: innerWidth };
    });
    const ok = m.sh <= m.ih && m.y === 0 && m.sw <= m.iw;
    if (!ok) bad++;
    await page.screenshot({ path: `${dir("live")}/scroll_${name}_${sz}.png` });
    console.log(`${ok ? "✔" : "✘"} ${name.padEnd(13)} ${sz.padEnd(8)} scrollH=${m.sh} body=${m.bh} inner=${m.ih} scrollY=${m.y} scrollW=${m.sw}/${m.iw}`);
  } catch (e) { bad++; console.log(`✘ ${name} ${sz} ÉCHEC ${String(e.message).slice(0, 150)}`); }
  finally { for (const c of browser.contexts()) await c.close().catch(() => {}); srv?.stop(); }
}
await browser.close();
process.exit(bad ? 1 : 0);
