// Bibliothèque du banc de captures : serveur éphémère, joueurs « bots » (WebSocket), pages Playwright avec profil.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, statSync, readdirSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import net from "node:net";
import { ROOT, SCRATCH, sleep, dir } from "./common.mjs";

// ---------------------------------------------------------------- serveur éphémère (jamais Docker)
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

/** Build le front si dist est absent ou plus ancien que les sources (ou si force). */
export function ensureBuild(force = false) {
  const dist = resolve(ROOT, "apps/web/dist/index.html");
  const newest = (d) => readdirSync(d, { withFileTypes: true }).reduce((m, e) => {
    const p = resolve(d, e.name);
    return Math.max(m, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }, 0);
  const srcTime = Math.max(newest(resolve(ROOT, "apps/web/src")), newest(resolve(ROOT, "packages")));
  if (force || !existsSync(dist) || statSync(dist).mtimeMs < srcTime) {
    console.log("build du front…");
    execFileSync("corepack", ["pnpm", "--filter", "@canape/web", "build"], { cwd: ROOT, stdio: "ignore" });
  }
}

/** Lance apps/server sur un port libre (SQLite dans le scratchpad). Chaque capture a son serveur : pas de limiteur de débit partagé. */
export async function startServer() {
  const port = await freePort();
  const data = resolve(SCRATCH, "visual-data", String(port)); mkdirSync(data, { recursive: true });
  const child = spawn("corepack", ["pnpm", "exec", "tsx", "src/main.ts"], {
    cwd: resolve(ROOT, "apps/server"), detached: true, stdio: "ignore",
    env: { ...process.env, NODE_ENV: "production", PORT: String(port), DATA_DIR: data, STATIC_DIR: resolve(ROOT, "apps/web/dist") },
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base + "/")).ok) break; } catch { /* pas encore prêt */ }
    await sleep(250);
  }
  const stop = () => { try { process.kill(-child.pid, "SIGTERM"); } catch { /* déjà arrêté */ } };
  process.on("exit", stop);
  return { base, stop };
}

// ---------------------------------------------------------------- bonnes réponses du quiz (extraites du code TS via tsx)
export function quizAnswers() {
  const f = resolve(SCRATCH, "quiz-correct.json");
  if (!existsSync(f)) {
    const js = `import {THEMES} from ${JSON.stringify(resolve(ROOT, "packages/games/quiz/src/index.ts"))};
      const m={}; for(const t of THEMES) for(const q of t.questions) m[q.id]={correct:q.correct,n:q.choices.length};
      console.log(JSON.stringify(m));`;
    const out = execFileSync("corepack", ["pnpm", "exec", "tsx", "--eval", js], { cwd: resolve(ROOT, "apps/server"), maxBuffer: 1 << 28 }).toString();
    writeFileSync(f, out.trim().split("\n").pop());
  }
  return JSON.parse(readFileSync(f, "utf8"));
}

// ---------------------------------------------------------------- bots
export const NAMES = ["Alice", "Bastien", "Chloé", "Dylan", "Emma", "Farid", "Gaëlle", "Hugo", "Inès", "Jules"];
const AV = ["renard", "panda", "lion", "grenouille", "pingouin", "koala", "hibou", "lapin", "tigre", "chien"];

export class Bot {
  constructor(base, i, pseudo = NAMES[i % NAMES.length], avatar = AV[i % AV.length]) {
    this.base = base; this.i = i; this.pseudo = pseudo; this.avatar = avatar;
    this.deviceId = `visdev${String(i).padStart(2, "0")}`.padEnd(24, "0");
    this.secret = `vissecret${String(i).padStart(2, "0")}`.padEnd(24, "s");
    this.view = null; this.pairing = null; this.errors = []; this.playerId = null;
  }
  get identity() { return { deviceId: this.deviceId, secret: this.secret }; }
  async connect() {
    this.ws = new WebSocket(this.base.replace(/^http/, "ws") + "/ws");
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === "view") this.view = m.view;
      else if (m.t === "pairing") this.pairing = m;
      else if (m.t === "welcome") this.playerId = m.playerId;
      else if (m.t === "error") this.errors.push(m);
    };
    await new Promise((r, j) => { this.ws.onopen = r; this.ws.onerror = () => j(new Error("ws")); });
    return this;
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  close() { try { this.ws.close(); } catch { /* déjà fermée */ } }
  async until(pred, ms = 8000, what = "condition") {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (pred(this)) return this; await sleep(40); }
    throw new Error(`timeout (${what}) ; dernières erreurs ${JSON.stringify(this.errors.slice(-2))} ; vue ${JSON.stringify(this.view)?.slice(0, 300)}`);
  }
  get game() { return this.view?.game?.view; }
  get phase() { return this.game?.phase; }
  hostCmd(name, data) { this.send({ t: "host.cmd", name, data }); }
  answer(choices) { this.send({ t: "play.act", name: "answer", data: { choices } }); }
}

/**
 * Monde de test : une room avec `players` joueurs.
 *  mode "salon" : la TV (page ou bot) affiche un code, bots[0] se lie (devient hôte-joueur sur son téléphone) ; les autres rejoignent.
 *  mode "host" : bots[0] est l'animateur (ne joue pas) ; mode "distance" : bots[0] crée, tout le monde joue sur son écran.
 */
export async function createWorld({ base, mode = "salon", players = 8, tvPage = null }) {
  const bots = []; const w = { base, mode, bots, tvBot: null, tvPage };
  for (let i = 0; i < players; i++) bots.push(await new Bot(base, i).connect());
  const admin = bots[0];
  if (mode === "salon") {
    let code;
    if (tvPage) {
      await tvPage.goto(base + "/tv", { waitUntil: "domcontentloaded" });
      const txt = await tvPage.waitForSelector("text=/Code d'association/", { state: "attached", timeout: 15000 }).then((e) => e.textContent());
      code = txt.replace(/\D/g, "");
    } else {
      w.tvBot = await new Bot(base, 90, "TV").connect();
      w.tvBot.send({ t: "display", ...w.tvBot.identity });
      await w.tvBot.until((b) => b.pairing, 5000, "code d'association");
      code = w.tvBot.pairing.code;
    }
    admin.send({ t: "link", code, pseudo: admin.pseudo, avatar: admin.avatar, ...admin.identity });
  } else {
    admin.send({ t: "create", mode, pseudo: admin.pseudo, avatar: admin.avatar, ...admin.identity });
  }
  await admin.until((b) => b.view?.code, 8000, "création de la room");
  w.code = admin.view.code;
  for (const b of bots.slice(1)) b.send({ t: "join", code: w.code, pseudo: b.pseudo, avatar: b.avatar, ...b.identity });
  await admin.until((b) => b.view.players.length >= (mode === "host" ? players - 1 : players), 8000, "joueurs");
  w.admin = admin;
  w.others = bots.slice(1);
  return w;
}

export const THEME = "sciences";
/** Lance le quiz (options fixes : durées longues pour pouvoir figer le chrono) puis attend la lecture. */
export async function startQuiz(w, { count = 5, seconds = 20, themeId = THEME } = {}) {
  w.admin.send({ t: "host.select", game: "quiz" });
  w.admin.send({ t: "host.start", game: "quiz", options: { themeId, count, seconds } });
  await w.admin.until((b) => b.phase === "intro", 8000, "intro");
}
export const waitPhase = (w, p, ms = 12000) => w.admin.until((b) => b.phase === p, ms, "phase " + p);
export async function toQuestion(w) { if (w.admin.phase === "intro") w.admin.hostCmd("skip"); await waitPhase(w, "question"); }
/** Une réponse juste (ok=true) ou fausse pour ce bot, sur la question en cours. */
export function answerFor(bot, ok) {
  const q = bot.game.question; const info = quizAnswers()[q.id];
  const correct = info.correct[0];
  const wrong = [...Array(info.n).keys()].find((k) => !info.correct.includes(k));
  bot.answer([ok ? correct : wrong]);
}
export async function toReveal(w) { w.admin.hostCmd("skip"); await waitPhase(w, "reveal"); }
/** Fin de partie : tous répondent, révélation, résultats (count=1 conseillé). */
export async function finishGame(w, { good = 3 } = {}) {
  await toQuestion(w);
  w.bots.filter((b) => b.view?.you.role === "player").forEach((b, k) => { try { answerFor(b, k < good); } catch { /* n'a pas la vue */ } });
  await sleep(200);
  if (w.admin.phase === "question") w.admin.hostCmd("skip");
  await waitPhase(w, "reveal");
  w.admin.hostCmd("skip");                      // reveal -> summary/prochaine
  await w.admin.until((b) => b.view.phase === "results", 12000, "phase results");
}
/** Fige le chrono de la page à `leftMs` avant la fin de la phase courante (captures déterministes). */
export async function freeze(page, bot, leftMs) {
  const g = bot.game; const t = g.endsAt - leftMs;
  await page.evaluate((t) => { Date.now = () => t; }, t);
  await sleep(450); // le temps que le rendu (intervalle 200 ms) et la transition de barre se calent
}

// ---------------------------------------------------------------- pages
/** Ouvre une page (contexte propre) avec le profil et l'identité d'un bot déjà dans la room ; reprend la room. */
export async function openPage(browser, base, { bot, viewport, mobile = false, path = "/room", scale = 1 }) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: scale, locale: "fr-FR" });
  if (bot) await ctx.addInitScript((d) => {
    localStorage.setItem("deviceId", d.id); localStorage.setItem("deviceSecret", d.s);
    localStorage.setItem("profile", JSON.stringify({ pseudo: d.p, avatar: d.a })); localStorage.setItem("hasRoom", "1");
  }, { id: bot.deviceId, s: bot.secret, p: bot.pseudo, a: bot.avatar });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  await page.goto(base + path, { waitUntil: "domcontentloaded" });
  return page;
}
export async function settle(page, ms = 500) {
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await sleep(ms);
}
export const clickText = (page, re, opts = {}) => page.getByRole("button", { name: re }).first().click({ timeout: 5000, ...opts });
