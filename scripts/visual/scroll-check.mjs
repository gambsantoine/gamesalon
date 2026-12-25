#!/usr/bin/env node
// Vérifie qu'aucune page de la room ne défile sur téléphone : scrollHeight <= innerHeight et scrollY reste 0 après scrollTo.
// Usage : node scroll-check.mjs [Scénario,Scénario…] [LxH,LxH…]   (captures dans live/scroll_<scénario>_<LxH>.png)
import { dir, launch, sleep } from "./common.mjs";
import { startServer, settle } from "./lib.mjs";
import { SCENARIOS } from "./scenarios.mjs";
// Grille complète : portrait 320×568 … 600×960 (petite tablette), hauteur utile réduite (barre d'URL) et paysage.
const GRID = "320x568,360x640,360x780,375x667,390x844,393x852,402x874,412x915,430x932,600x960,393x700,390x650,360x600,568x320,667x375,844x390";
const names = (process.argv[2] ?? "TelLobby,TelHote,TelChoixJeu,TelChoixQuiz,TelJeu,TelAttente,TelBonne,TelFausse").split(",");
const sizes = (process.argv[3] ?? GRID).split(",");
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
    const q = await page.evaluate(() => {
      const small = new Set(), tiny = new Set();
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (own && parseFloat(cs.fontSize) < 11.95) small.add(el.tagName + ':' + el.textContent.trim().slice(0, 16) + ':' + parseFloat(cs.fontSize).toFixed(1));
        if (el.matches('button,a[href],[role=button],[role=radio],input:not([type=hidden]),select,textarea') && (r.height < 43.5 || r.width < 43.5) && r.bottom > 0 && r.top < innerHeight) tiny.add((el.getAttribute('aria-label') || el.textContent.trim() || el.tagName).slice(0, 18) + ':' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
      const inputs = [...document.querySelectorAll('input,textarea')].filter((i) => parseFloat(getComputedStyle(i).fontSize) < 16).map((i) => i.name || i.type);
      const out = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1) && getComputedStyle(e).position !== 'fixed' && !e.closest('[aria-hidden=true],.emoji-float,[class*=overflow-y-auto],[class*=overflow-hidden]'); }).slice(0, 3).map((e) => e.tagName + '.' + String(e.className).slice(0, 30));
      return { small: [...small].slice(0, 6), tiny: [...tiny].slice(0, 6), inputs, out };
    });
    const ok = m.sh <= m.ih && m.y === 0 && m.sw <= m.iw;
    if (!ok) bad++;
    await page.screenshot({ path: `${dir("live")}/scroll_${name}_${sz}.png` });
    console.log(`${ok ? "✔" : "✘"} ${name.padEnd(13)} ${sz.padEnd(8)} scrollH=${m.sh} body=${m.bh} inner=${m.ih} scrollY=${m.y} scrollW=${m.sw}/${m.iw}`);
    if (q.small.length) console.log('    <12px:', q.small.join(' | '));
    if (q.tiny.length) console.log('    <44px:', q.tiny.join(' | '));
    if (q.inputs.length) console.log('    input<16px:', q.inputs.join(','));
    if (q.out.length) console.log('    déborde:', q.out.join(' | '));
  } catch (e) { bad++; console.log(`✘ ${name} ${sz} ÉCHEC ${String(e.message).slice(0, 150)}`); }
  finally { for (const c of browser.contexts()) await c.close().catch(() => {}); srv?.stop(); }
}
await browser.close();
process.exit(bad ? 1 : 0);
