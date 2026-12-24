#!/usr/bin/env node
// Vérifie PWA / veille / plein écran dans le Chromium du banc (serveur éphémère sur le build de production).
import { launch, sleep } from "./common.mjs";
import { startServer, createWorld, settle } from "./lib.mjs";
const ok = (c, m) => { console.log(`${c ? "✔" : "✘"} ${m}`); if (!c) process.exitCode = 1; };
const srv = await startServer();
const browser = await launch();
try {
  // 1. Manifeste
  const man = await (await fetch(srv.base + "/manifest.webmanifest")).json();
  ok(man.display === "fullscreen" && man.display_override?.[0] === "fullscreen" && man.start_url === "/play" && man.scope === "/" && man.id, "manifeste : display/start_url/scope/id");
  ok(man.theme_color === "#0F0B24" && man.background_color === "#0F0B24" && man.lang === "fr" && man.orientation === "any", "manifeste : couleurs/lang/orientation");
  for (const i of man.icons) { const r = await fetch(srv.base + i.src); ok(r.ok && /image\//.test(r.headers.get("content-type")), `icône ${i.src} (${i.purpose}) servie`); }
  ok(man.icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512") && man.icons.some((i) => i.sizes === "192x192"), "icônes 192 + maskable 512");
  const swr = await fetch(srv.base + "/sw.js");
  ok(swr.headers.get("cache-control") === "no-cache" && swr.headers.get("service-worker-allowed") === "/", "/sw.js : no-cache + Service-Worker-Allowed");

  // 2. SW enregistré, contrôle la page, hors-ligne => page de secours
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, locale: "fr-FR" });
  await ctx.addInitScript(() => { localStorage.setItem("profile", JSON.stringify({ pseudo: "Test", avatar: "fox" })); });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(srv.base + "/play", { waitUntil: "load" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: "load" });
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), "service worker actif et contrôle la page");
  const mlink = await page.evaluate(() => document.querySelector('link[rel=manifest]')?.href);
  ok(!!mlink, "lien <link rel=manifest> présent");
  // 2b. invitation d'installation (événement simulé) sur /play
  await page.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = async () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: "dismissed" }); window.dispatchEvent(e); });
  ok(await page.getByRole("button", { name: /Installer l.app/ }).first().isVisible().catch(() => false), "bannière « Installer l'app » visible sur /play");
  await page.screenshot({ path: "/tmp/claude-1000/s/447540243147/scratchpad/live/pwa_play_install.png" });
  const h = await page.getByRole("button", { name: /Installer l.app/ }).first().boundingBox();
  ok(h && h.height >= 44, `bouton installer ≥ 44 px (${h?.height})`);
  await page.getByRole("button", { name: /Installer l.app/ }).first().click();
  ok(await page.evaluate(() => window.__prompted === true), "clic Installer => prompt() natif appelé");
  await page.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = async () => {}; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  await page.getByRole("button", { name: "Plus tard" }).click();
  ok(!(await page.getByRole("button", { name: /Installer l.app/ }).count()), "« Plus tard » masque la bannière");
  const later = Number(await page.evaluate(() => localStorage.getItem("installLater")));
  ok(Math.abs(later - Date.now() - 14 * 864e5) < 5000, "refus mémorisé 14 jours");
  // hors-ligne
  await ctx.setOffline(true);
  await page.goto(srv.base + "/play", { waitUntil: "load" }).catch(() => {});
  ok(/Pas de connexion/.test(await page.locator("body").innerText()), "hors-ligne : page de secours affichée");
  await ctx.setOffline(false);
  ok(errs.length === 0, "aucune erreur JS page : " + errs.join("|"));
  await ctx.close();

  // 3. Wake lock + plein écran dans une room (téléphone)
  const w = await createWorld({ base: srv.base, mode: "salon", players: 2 });
  const b = w.bots[1];
  const ctx2 = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, locale: "fr-FR" });
  await ctx2.addInitScript((d) => {
    localStorage.setItem("deviceId", d.id); localStorage.setItem("deviceSecret", d.s); localStorage.setItem("profile", JSON.stringify({ pseudo: d.p, avatar: d.a })); localStorage.setItem("hasRoom", "1");
    window.__wl = { req: 0, rel: 0 };
    Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { window.__wl.req++; const l = {}; const s = { released: false, addEventListener: (_, f) => l.f = f, release: async () => { s.released = true; window.__wl.rel++; l.f?.(); } }; window.__s = s; return s; } } });
  }, { id: b.deviceId, s: b.secret, p: b.pseudo, a: b.avatar });
  const p2 = await ctx2.newPage(); const errs2 = []; p2.on("pageerror", (e) => errs2.push(e.message));
  await p2.goto(srv.base + "/room", { waitUntil: "domcontentloaded" });
  await p2.waitForSelector("text=/Room /", { timeout: 10000 });
  await sleep(300);
  ok(await p2.evaluate(() => window.__wl.req >= 1), "wake lock demandé dans la room");
  ok(await p2.evaluate(() => document.documentElement.classList.contains("room-lock")), "classe room-lock active");
  // visibilité : le navigateur relâche le verrou, puis on revient
  await p2.evaluate(() => { window.__s.release(); Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await sleep(200);
  ok(await p2.evaluate(() => window.__wl.req >= 2), "wake lock réacquis au retour de visibilité");
  const fs = p2.getByRole("button", { name: /Plein écran/ }).first();
  ok(await fs.isVisible(), "bouton « Plein écran » présent");
  const bb = await fs.boundingBox(); ok(bb && bb.width >= 44 && bb.height >= 44, `bouton plein écran 44 px (${bb?.width}x${bb?.height})`);
  await fs.click(); await sleep(300);
  console.log("  (plein écran effectif en headless : ", await p2.evaluate(() => !!document.fullscreenElement), ")");
  ok(errs2.length === 0, "aucune erreur JS room : " + errs2.join("|"));
  // quitter la room libère le verrou
  const rel0 = await p2.evaluate(() => window.__wl.rel);
  await p2.getByRole("button", { name: /Quitter la room/ }).click(); await sleep(500);
  ok(await p2.evaluate(() => window.__wl.rel) > rel0 && !(await p2.evaluate(() => document.documentElement.classList.contains("room-lock"))), "quitter la room libère le wake lock et la classe");
  await ctx2.close();
} finally { await browser.close(); srv.stop(); }
