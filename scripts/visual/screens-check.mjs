#!/usr/bin/env node
// Contrôle automatique de l'affichage : tous les écrans du mock /dev/screen × rôles × tailles, textes aux limites.
// Détecte : défilement horizontal/vertical de la page, texte tronqué (ellipse / rogné), élément hors écran ou sous un bouton d'angle,
// police < 12 px, cible tactile < 44 px, écran vide, et vérifie l'écran « Tourne ton téléphone » en paysage.
// Pages d'entrée (/, /play, /link, /pair, /tv simulée) : scénarios « entry-* » × 6 tailles ; `--pages off` les désactive.
// Usage : node scripts/visual/screens-check.mjs [--base URL] [--pages off] [--only sous-chaîne] [--roles tv,host,player,distance] [--text max|normal|both] [--sizes 390x844,1366x650] [--jobs 4] [--shots]
//   --base  serveur de dev servant /dev/screen (défaut : VISUAL_BASE ou http://game.localtest.me)
//   --shots enregistre une capture de chaque échec dans VISUAL_OUT (défaut : /tmp/salon-visual)
// Code de sortie 1 s'il reste au moins un échec.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PLAYWRIGHT } from "./common.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../../apps/web/src/dev");
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? true); };
const BASE = arg("base", process.env.VISUAL_BASE ?? "http://game.localtest.me");
const OUT = process.env.VISUAL_OUT ?? "/tmp/salon-visual";
const only = arg("only", "");
const jobs = Number(arg("jobs", 4));
const shots = process.argv.includes("--shots");
const texts = arg("text", "max") === "both" ? ["normal", "max"] : [arg("text", "max")];

// Rôle → tailles où il s'affiche réellement (TV et PC = grand écran ; joueur = téléphone portrait, + tablette).
const SIZES_BY_ROLE = {
  tv: ["1366x650", "1920x1080"],
  host: ["768x1024", "1366x650", "1920x1080"],
  distance: ["320x568", "390x844", "768x1024", "1366x650", "1920x1080"], // distanciel : le téléphone sert d'écran principal
  player: ["320x568", "390x844", "768x1024"],
  phonehost: ["320x568", "390x844"], // l'hôte sur son téléphone (salon) : PhoneHost.tsx
};
// L'hôte téléphone ne parcourt que les écrans où il diffère d'un joueur (le reste est déjà couvert par `player`).
const PHONEHOST_ONLY = ["lobby", "lobby-full", "lobby-who", "results", "quiz-question", "quiz-reveal", "blind-summary", "who-vote", "uc-roles", "ww-deal", "ww-night-wolves", "ww-vote", "ww-pick-game", "ww-pick-cards", "ww-pick-cards-error", "ww-pick-settings", "ww-pick-recap"];
const withPages = arg("pages", "on") !== "off";
const roles = String(arg("roles", "tv,host,player,distance,phonehost")).split(",");
const sizeFilter = arg("sizes", null)?.split(",");

const ids = [...new Set(["mock.ts", "mock-party.ts", "mock-ww.ts", "mock-ww-pick.ts"].flatMap((f) => [...readFileSync(resolve(SRC, f), "utf8").matchAll(/\{ id: "([a-z0-9-]+)", label:/g)].map((m) => m[1])))]
  .filter((id) => !["tv", "host", "player", "distance", "normal", "long", "max"].includes(id) && id.includes(only));

const cases = [];
// Loup-Garou : écran partagé obligatoire (pas de distanciel), 6 / 12 / 20 joueurs (6 et 20 seulement sur téléphone).
const WW_N = { tv: [6, 12, 20], host: [6, 12, 20], player: [6, 20], phonehost: [12] };
for (const sc of ids) for (const role of roles) for (const sz of SIZES_BY_ROLE[role]) {
  if (role === "phonehost" && !PHONEHOST_ONLY.includes(sc)) continue;
  if (sizeFilter && !sizeFilter.includes(sz)) continue;
  const ww = sc.startsWith("ww-");
  if (ww && role === "distance") continue;
  for (const text of texts) for (const n of ww ? WW_N[role] : [0]) cases.push({ sc, role, sz, text, n });
}

// Pages d'entrée : profil = pseudo de 15 « M » ; `scroll` = la page peut défiler (accueil) ; `install` = bannière « Installer l'app » ;
// `click` = bouton à ouvrir (texte) avant contrôle.
const PROFILE_MAX = JSON.stringify({ pseudo: "M".repeat(15), avatar: "renard.330" });
const PAGE_SIZES = ["320x568", "390x844", "768x1024", "1366x650", "1920x1080", "2560x1440"];
const PAGES = [
  { id: "entry-home", path: "/", scroll: true },
  { id: "entry-play-new", path: "/play" },
  { id: "entry-play", path: "/play", profile: true },
  { id: "entry-play-install", path: "/play", profile: true, install: true },
  { id: "entry-play-modes", path: "/play", profile: true, click: "Créer" },
  { id: "entry-play-forget", path: "/play", profile: true, click: "Oublier" },
  { id: "entry-play-edit", path: "/play", profile: true, click: "Modifier mon profil", dialog: true },
  { id: "entry-play-code", path: "/play/ABCDE", profile: true },
  { id: "entry-link-new", path: "/link" },
  { id: "entry-link", path: "/link", profile: true },
  { id: "entry-pair", path: "/pair/123456", profile: true },
  { id: "entry-tv-pair", path: "/dev/screen?page=tv-pair" },
  { id: "entry-tv-wait", path: "/dev/screen?page=tv-wait" },
].filter((p) => p.id.includes(only));
for (const pg of withPages ? PAGES : []) for (const sz of PAGE_SIZES) if (!sizeFilter || sizeFilter.includes(sz)) cases.push({ sc: pg.id, role: "page", sz, text: "-", page: pg });

// Parcours de l'assistant de l'hôte (état local, donc pilotés au clic) : réglages quiz / blind test / Grand Vote, recherche active, catégorie dépliée.
// Étapes : « radio:Nom » = carte de jeu, « fill:Libellé|texte » = saisie, sinon bouton dont le texte contient l'expression. Rôles : host (grand écran) et phonehost (téléphone).
const PICK = ["Choisir un jeu", "radio:Blind test", "Sélectionner Blind|Suivant ›"];
const FLOWS = [
  { id: "flow-quiz-theme", steps: ["Choisir un jeu", "Sélectionner Quiz|Suivant ›"] },
  { id: "flow-quiz-search", steps: ["Choisir un jeu", "Sélectionner Quiz|Suivant ›", "fill:Rechercher un thème|ma"] },
  { id: "flow-quiz-nomatch", steps: ["Choisir un jeu", "Sélectionner Quiz|Suivant ›", "fill:Rechercher un thème|xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"] },
  { id: "flow-quiz-more", steps: ["Choisir un jeu", "Sélectionner Quiz|Suivant ›", "Populaires|Décennies"] },
  { id: "flow-quiz-settings", steps: ["Choisir un jeu", "Sélectionner Quiz", "Sélectionner .*›"], wideOnly: true },
  { id: "flow-blind-theme", steps: PICK },
  { id: "flow-blind-search", steps: [...PICK, "fill:Rechercher une playlist|ma"] },
  { id: "flow-blind-more", steps: [...PICK, "Décennies"] },
  { id: "flow-who-setup", steps: ["Choisir un jeu", "radio:Grand Vote", "Sélectionner Le Grand Vote|Suivant ›"] },
  { id: "flow-who-spicy", steps: ["Choisir un jeu", "radio:Grand Vote", "Sélectionner Le Grand Vote|Suivant ›", "Spicy"] },
].filter((f) => f.id.includes(only));
for (const f of FLOWS) for (const role of ["host", "phonehost"]) for (const sz of SIZES_BY_ROLE[role]) {
  if (!roles.includes(role) || (sizeFilter && !sizeFilter.includes(sz)) || (f.wideOnly && role === "phonehost")) continue;
  for (const text of texts) cases.push({ sc: "lobby", role, sz, text, flow: f });
}

/** Exécuté dans la page : renvoie la liste des problèmes détectés. */
function inspect(o = {}) {
  const issues = [];
  const vw = innerWidth, vh = innerHeight;
  const de = document.documentElement;
  if (de.scrollWidth > vw + 1) issues.push(`hscroll:${de.scrollWidth}>${vw}`);
  if (!o.scroll && de.scrollHeight > vh + 1) issues.push(`vscroll:${de.scrollHeight}>${vh}`);
  const label = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0] : ""}«${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 22)}»`;
  const visible = (e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(e); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05 && !e.closest("[aria-hidden=true],.sr-only,.emoji-float") && !(e.closest("details:not([open])") && !e.closest("summary")); };
  const ownText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const scrollParent = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(o.overflowY) || /(auto|scroll|hidden|clip)/.test(o.overflowX)) return p; } return null; };
  const corners = [...document.querySelectorAll(".sh-corners > *")].filter(visible).map((e) => e.getBoundingClientRect());
  const seen = new Set();
  const add = (k, e) => { const s = `${k}:${label(e)}`; if (!seen.has(s) && issues.length < 14) { seen.add(s); issues.push(s); } };
  for (const e of document.body.querySelectorAll("*")) {
    if (!visible(e)) continue;
    const cs = getComputedStyle(e), r = e.getBoundingClientRect(), txt = ownText(e);
    if (o.zones && /(auto|scroll)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1) add("zone-hscroll", e); // pages d'entrée : une zone ne défile jamais à l'horizontale
    if (txt) {
      if (parseFloat(cs.fontSize) < 11.95) add(`font<12(${parseFloat(cs.fontSize).toFixed(1)})`, e);
      if (cs.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1) add("ellipse", e);
      if (/(hidden|clip)/.test(cs.overflowX + cs.overflowY) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) && cs.textOverflow !== "ellipsis") add("rogné", e);
      const sp = scrollParent(e);
      if (!sp && (r.right > vw + 1 || r.left < -1 || (!o.scroll && (r.bottom > vh + 1 || r.top < -1)))) add("hors-écran", e);
      if (sp && !/(auto|scroll)/.test(getComputedStyle(sp).overflowY + getComputedStyle(sp).overflowX)) {
        const p = sp.getBoundingClientRect();
        if (r.right > p.right + 1 || r.left < p.left - 1 || r.bottom > p.bottom + 1 || r.top < p.top - 1) add("débord-conteneur", e);
      }
      if (!e.closest(".corner")) for (const c of corners) if (r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top) add("sous-bouton-angle", e);
    }
    if (e.matches("button,a[href],[role=button],select,input:not([type=hidden]),textarea") && !e.closest("[aria-hidden=true]") && (r.height < 43.5 || r.width < 43.5) && !(e.matches("input[type=checkbox],input[type=radio]") && e.closest("label")?.getBoundingClientRect().height >= 43.5) && r.bottom > 0 && r.top < vh) add(`cible<44(${Math.round(r.width)}x${Math.round(r.height)})`, e);
  }
  if ((document.body.innerText || "").trim().length < 3) issues.push("écran-vide");
  return issues;
}

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch();
mkdirSync(OUT, { recursive: true });
const results = [];
let next = 0;
async function worker() {
  const byViewport = new Map();
  while (next < cases.length) {
    const c = cases[next++];
    const [w, h] = c.sz.split("x").map(Number);
    const phone = w < 768;
    let ctx = byViewport.get(c.sz);
    if (!ctx) { ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { hasTouch: true, isMobile: true } : {}) }); byViewport.set(c.sz, ctx); }
    const page = await ctx.newPage();
    const pg = c.page;
    const url = pg ? `${BASE}${pg.path}` : `${BASE}/dev/screen?scenario=${c.sc}&role=${c.role}&text=${c.text}&seed=3${c.n ? `&n=${c.n}` : ""}`;
    let issues;
    try {
      if (pg) await page.addInitScript((p) => { localStorage.clear(); if (p) localStorage.setItem("profile", p); }, pg.profile ? PROFILE_MAX : null);
      await page.goto(url, { waitUntil: "load" });
      if (pg?.install) await page.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); window.dispatchEvent(e); });
      if (pg?.click) await page.getByRole("button", { name: pg.click }).first().click({ timeout: 3000 });
      if (pg?.dialog) await page.waitForSelector("[role=dialog]", { timeout: 3000 });
      for (const st of c.flow?.steps ?? []) {
        if (st.startsWith("fill:")) { const [l, v] = st.slice(5).split("|"); await page.getByLabel(l).first().fill(v, { timeout: 3000 }); }
        else await page.locator("button,[role=radio]").filter({ hasText: new RegExp(st.replace(/^radio:/, "")) }).first().click({ timeout: 3000 });
        await page.waitForTimeout(200);
      }
      await page.waitForFunction(() => (document.body.innerText || "").trim().length > 2, null, { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(350);
      issues = await page.evaluate(inspect, { scroll: !!pg?.scroll, zones: !!pg });
      if (issues.length && shots) await page.screenshot({ path: `${OUT}/${c.sc}_${c.role}_${c.text}_${c.sz}.png` });
    } catch (e) { issues = [`erreur:${String(e).slice(0, 80)}`]; }
    await page.close();
    results.push({ ...c, issues });
  }
}
await Promise.all(Array.from({ length: jobs }, worker));

// Paysage téléphone : l'écran « Tourne ton téléphone » doit couvrir le jeu.
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/dev/screen?scenario=quiz-question&role=player&text=normal&seed=3`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  const shown = await page.evaluate(() => { const e = document.querySelector(".ds-rotate"); return !!e && getComputedStyle(e).display !== "none"; });
  results.push({ sc: "paysage-téléphone", role: "player", sz: "844x390", text: "-", issues: shown ? [] : ["écran-pivoter-absent"] });
  await ctx.close();
}
await browser.close();

results.sort((a, b) => a.sc.localeCompare(b.sc) || a.role.localeCompare(b.role) || a.sz.localeCompare(b.sz));
const bad = results.filter((r) => r.issues.length);
for (const r of results) console.log(`${r.issues.length ? "✘" : "✔"} ${(r.flow ? r.flow.id : r.sc).padEnd(20)} ${r.role.padEnd(8)} ${r.sz.padEnd(9)} ${r.text.padEnd(6)} ${String(r.n || "").padEnd(3)} ${r.issues.join(" | ")}`);
writeFileSync(`${OUT}/screens-check.json`, JSON.stringify(results, null, 1));
const kinds = {};
for (const r of bad) for (const i of r.issues) { const k = i.split(":")[0].replace(/\(.*\)/, ""); kinds[k] = (kinds[k] ?? 0) + 1; }
console.log(`\n${results.length - bad.length}/${results.length} écrans propres · ${bad.length} en échec · détail : ${JSON.stringify(kinds)} · JSON : ${OUT}/screens-check.json`);
process.exit(bad.length ? 1 : 0);
