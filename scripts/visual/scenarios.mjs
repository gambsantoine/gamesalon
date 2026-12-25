// Scénarios : amènent la room dans l'état voulu et renvoient la page à capturer.
// Chaque scénario : { size: [l, h] par défaut, mobile, ref: nom de base de la planche, run(c) -> page }
import { Bot, createWorld, startQuiz, toQuestion, toReveal, finishGame, answerFor, freeze, openPage, settle, clickText, waitPhase, THEME } from "./lib.mjs";
import { sleep } from "./common.mjs";

const TV = [1280, 720], DESK = [1440, 900], PHONE = [402, 874];
const vp = (c) => ({ width: c.W, height: c.H });
const GAME_SECONDS = 20;
const BT_THEME = "";
async function startBlind(w) { w.admin.send({ t: "host.select", game: "blindtest" }); w.admin.send({ t: "host.start", game: "blindtest", options: BT_THEME ? { themeId: BT_THEME } : {} }); await w.admin.until((b) => b.phase === "intro", 8000, "intro bt"); }
async function toListen(w) { w.admin.hostCmd("skip"); await waitPhase(w, "listen"); }

// -------- fabriques de monde
const tvWorld = async (c, players = 8) => {
  const tvPage = await openPage(c.browser, c.base, { viewport: vp(c), path: "/tv" });
  const w = await createWorld({ base: c.base, mode: "salon", players, tvPage });
  w.screen = tvPage; return w;
};
const hostWorld = async (c, players = 9) => { // animateur + 8 joueurs
  const w = await createWorld({ base: c.base, mode: "host", players });
  w.screen = await openPage(c.browser, c.base, { bot: w.admin, viewport: vp(c), mobile: c.mobile });
  return w;
};
const salonWorld = async (c, who, players = 8) => { // TV simulée par un bot ; `who` = index du bot dont on ouvre l'écran
  const w = await createWorld({ base: c.base, mode: "salon", players });
  w.screen = await openPage(c.browser, c.base, { bot: w.bots[who], viewport: vp(c), mobile: c.mobile });
  return w;
};
const distWorld = async (c, who = 1, players = 8) => {
  const w = await createWorld({ base: c.base, mode: "distance", players });
  w.screen = await openPage(c.browser, c.base, { bot: w.bots[who], viewport: vp(c), mobile: c.mobile });
  return w;
};
const someAnswer = (w, n = 3) => w.others.filter((b) => b.view?.you.role === "player").slice(2, 2 + n).forEach((b, k) => answerFor(b, k % 2 === 0));
const play = (w) => w.bots.filter((b) => b.view?.you.role === "player");

// -------- étapes réutilisables (état de jeu -> capture)
const steps = {
  lobby: async () => {},
  intro: async (w, scr) => { await startQuiz(w, { seconds: GAME_SECONDS }); await sleep(250); await freeze(scr, w.admin, 2500); },
  question: async (w, scr, { answered = true } = {}) => {
    await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); if (answered) someAnswer(w); await sleep(250); await freeze(scr, w.admin, 12000);
  },
  reveal: async (w) => { await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); someAnswer(w, 4); await sleep(200); await toReveal(w); await sleep(300); },
  summary: async (w, scr) => { await steps.reveal(w); w.admin.hostCmd("next"); await waitPhase(w, "summary"); await sleep(150); await freeze(scr, w.admin, 1500); },
  results: async (w) => { await startQuiz(w, { count: 1, seconds: GAME_SECONDS }); await finishGame(w); await sleep(500); },
};
const S = (size, ref, fn, extra = {}) => ({ size, ref, ...extra, run: fn });

export const SCENARIOS = {
  // ------------------------------------------------------------ Accueil et entrée (pages simples)
  Main: S(DESK, "Main", async (c) => openPage(c.browser, c.base, { viewport: vp(c), path: "/" }), { fhd: true }),
  Play: S(DESK, "Play", async (c) => {
    const bot = new Bot(c.base, 5); const p = await openPage(c.browser, c.base, { viewport: vp(c), path: "/play" });
    await p.evaluate((d) => { localStorage.setItem("profile", JSON.stringify({ pseudo: d.p, avatar: d.a })); localStorage.removeItem("hasRoom"); }, { p: "Alice", a: "renard" });
    await p.reload({ waitUntil: "domcontentloaded" }); return p;
  }, { fhd: true }),
  PlayMode: S(DESK, "HostMode", async (c) => {
    const p = await openPage(c.browser, c.base, { viewport: vp(c), path: "/play" });
    await p.evaluate(() => { localStorage.setItem("profile", JSON.stringify({ pseudo: "Alice", avatar: "renard" })); localStorage.removeItem("hasRoom"); });
    await p.reload({ waitUntil: "domcontentloaded" }); await settle(p, 300); await clickText(p, /Créer une room|Créer/); return p;
  }, { fhd: true }),

  // ------------------------------------------------------------ TV (1280×720) : l'admin joue sur son téléphone
  TvAssociation: S(TV, "TvAssociation", async (c) => openPage(c.browser, c.base, { viewport: vp(c), path: "/tv" })),
  TvLobby: S(TV, "TvLobby", async (c) => (await tvWorld(c)).screen),
  TvChoixJeu: S(TV, "TvChoixJeu", async (c) => { const w = await tvWorld(c); w.admin.send({ t: "host.choosing", step: "game" }); await sleep(500); return w.screen; }),
  TvChoixQuiz: S(TV, "TvChoixQuiz", async (c) => { const w = await tvWorld(c); w.admin.send({ t: "host.choosing", step: "theme", theme: THEME }); await sleep(500); return w.screen; }),
  TvJeu: S(TV, "TvJeu", async (c) => { const w = await tvWorld(c); await steps.question(w, w.screen); return w.screen; }),
  TvLecture: S(TV, "TvJeu", async (c) => { const w = await tvWorld(c); await steps.intro(w, w.screen); return w.screen; }, { approx: true }),
  TvReveal: S(TV, "TvJeu", async (c) => { const w = await tvWorld(c); await steps.reveal(w); return w.screen; }, { approx: true }),
  TvRecap: S(TV, "TvJeu", async (c) => { const w = await tvWorld(c); await steps.summary(w, w.screen); return w.screen; }, { approx: true }),
  TvResultats: S(TV, "TvResultats", async (c) => { const w = await tvWorld(c); await steps.results(w); return w.screen; }),

  // ------------------------------------------------------------ Blind test (TV 1280×720)
  TvChoixBt: S(TV, "TvChoixBt", async (c) => { const w = await tvWorld(c); w.admin.send({ t: "host.choosing", step: "theme", theme: "bt:" + BT_THEME }); await sleep(500); return w.screen; }),
  TvBtEcoute: S(TV, "TvBtEcoute", async (c) => { const w = await tvWorld(c); await startBlind(w); await toListen(w); await sleep(300); await freeze(w.screen, w.admin, 12000); return w.screen; }),
  TvBtReveal: S(TV, "TvBtReveal", async (c) => { const w = await tvWorld(c); await startBlind(w); await toListen(w); await sleep(200); w.admin.hostCmd("skip"); await waitPhase(w, "reveal"); await sleep(500); return w.screen; }),
  TelBtEcoute: S([390, 844], "TelBtVoix", async (c) => { const w = await salonWorld(c, 1); await startBlind(w); await toListen(w); await sleep(300); await freeze(w.screen, w.admin, 12000); return w.screen; }, { mobile: true, approx: true }),

  // ------------------------------------------------------------ Host (mode host, écran de l'animateur 1440×900)
  HostLobby: S(DESK, "HostLobby", async (c) => (await hostWorld(c)).screen, { fhd: true }),
  HostChoixJeu: S(DESK, "HostChoixJeu", async (c) => { const w = await hostWorld(c); await settle(w.screen, 300); await clickText(w.screen, /Choisir un jeu/); return w.screen; }, { fhd: true }),
  HostChoixQuiz: S(DESK, "HostChoixQuiz", async (c) => { const w = await hostWorld(c); await settle(w.screen, 300); await clickText(w.screen, /Choisir un jeu/); await sleep(300); await w.screen.locator('[aria-pressed]').filter({ hasText: /^Quiz/ }).first().click(); await clickText(w.screen, /Sélectionner Quiz/); return w.screen; }, { fhd: true }),
  HostReglages: S(DESK, "HostReglages", async (c) => { const w = await hostWorld(c); await settle(w.screen, 300); await clickText(w.screen, /Choisir un jeu/); await sleep(300); await w.screen.locator('[aria-pressed]').filter({ hasText: /^Quiz/ }).first().click(); await clickText(w.screen, /Sélectionner Quiz/); await sleep(300); await clickText(w.screen, /Sélectionner/); return w.screen; }, { fhd: true }),
  HostLecture: S(DESK, "HostLecture", async (c) => { const w = await hostWorld(c); await steps.intro(w, w.screen); return w.screen; }, { fhd: true }),
  HostQuestion: S(DESK, "HostQuestion", async (c) => { const w = await hostWorld(c); await steps.question(w, w.screen); return w.screen; }, { fhd: true }),
  HostReveal: S(DESK, "HostReveal", async (c) => { const w = await hostWorld(c); await steps.reveal(w); return w.screen; }, { fhd: true }),
  HostResultats: S(DESK, "HostResultats", async (c) => { const w = await hostWorld(c); await steps.results(w); return w.screen; }, { fhd: true }),
  HostCloture: S(DESK, "HostCloture", async (c) => { const w = await hostWorld(c); await settle(w.screen, 300); await w.screen.getByRole("button", { name: /Clôturer/ }).first().click(); return w.screen; }, { fhd: true }),

  // ------------------------------------------------------------ Téléphone (salon : TV ailleurs), 402×874 ou 360×780
  TelLobby: S(PHONE, "TelLobby", async (c) => (await salonWorld(c, 1)).screen, { mobile: true, s25: true }),
  TelHote: S(PHONE, "TelHote", async (c) => (await salonWorld(c, 0)).screen, { mobile: true, s25: true }),
  TelChoixJeu: S(PHONE, "TelChoixJeu", async (c) => { const w = await salonWorld(c, 0); await settle(w.screen, 300); await clickText(w.screen, /Choisir un jeu/); return w.screen; }, { mobile: true, s25: true }),
  TelChoixQuiz: S(PHONE, "TelChoixQuiz", async (c) => { const w = await salonWorld(c, 0); await settle(w.screen, 300); await clickText(w.screen, /Choisir un jeu/); await sleep(300); await w.screen.locator('[aria-pressed],[role=radio]').filter({ hasText: /^Quiz/ }).first().click(); await clickText(w.screen, /Sélectionner Quiz/); return w.screen; }, { mobile: true, s25: true }),
  TelJeu: S(PHONE, "TelJeu", async (c) => { const w = await salonWorld(c, 1); await steps.question(w, w.screen, { answered: false }); return w.screen; }, { mobile: true, s25: true }),
  TelAttente: S(PHONE, "TelAttente", async (c) => {
    const w = await salonWorld(c, 1); await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); answerFor(w.bots[1], true); await sleep(300); await freeze(w.screen, w.admin, 12000); return w.screen;
  }, { mobile: true, s25: true }),
  TelBonne: S(PHONE, "TelBonne", async (c) => {
    const w = await salonWorld(c, 1); await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); answerFor(w.bots[1], true); await sleep(300); await toReveal(w); await sleep(400); return w.screen;
  }, { mobile: true, s25: true }),
  TelFausse: S(PHONE, "TelFausse", async (c) => {
    const w = await salonWorld(c, 1); await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); answerFor(w.bots[1], false); await sleep(300); await toReveal(w); await sleep(400); return w.screen;
  }, { mobile: true, s25: true }),
  TelBonneHote: S(PHONE, "TelBonneHote", async (c) => { // l'hôte-joueur du salon a répondu
    const w = await salonWorld(c, 0); await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); answerFor(w.admin, true); await sleep(300); await freeze(w.screen, w.admin, 12000); return w.screen;
  }, { mobile: true, s25: true }),

  // ------------------------------------------------------------ RÈGLE D'AFFICHAGE : taille de l'appareil, pas mode de la room
  // Joueur de salon ouvert sur un ORDINATEUR : doit avoir l'affichage ordinateur (Host*)
  SalonPcLobby: S(DESK, "HostLobby", async (c) => (await salonWorld(c, 1)).screen, { approx: true }),
  SalonPcQuestion: S(DESK, "HostQuestion", async (c) => { const w = await salonWorld(c, 1); await steps.question(w, w.screen, { answered: false }); return w.screen; }, { approx: true }),
  SalonPcReveal: S(DESK, "HostReveal", async (c) => { const w = await salonWorld(c, 1); await steps.reveal(w); return w.screen; }, { approx: true }),
  SalonPcAdminLobby: S(DESK, "HostLobby", async (c) => (await salonWorld(c, 0)).screen, { approx: true }),
  // Joueur DISTANCIEL sur ordinateur
  DistPcLobby: S(DESK, "HostLobby", async (c) => (await distWorld(c, 1)).screen, { approx: true }),
  DistPcQuestion: S(DESK, "HostQuestion", async (c) => { const w = await distWorld(c, 1); await steps.question(w, w.screen, { answered: false }); return w.screen; }, { approx: true }),
  DistPcReveal: S(DESK, "HostReveal", async (c) => { const w = await distWorld(c, 1); await steps.reveal(w); return w.screen; }, { approx: true }),
  // Joueur DISTANCIEL sur téléphone : question + bonne réponse visibles (pas d'autre écran)
  DistPhoneLobby: S(PHONE, "TelLobby", async (c) => (await distWorld(c, 1)).screen, { mobile: true, approx: true }),
  DistPhoneQuestion: S(PHONE, "TelJeu", async (c) => { const w = await distWorld(c, 1); await steps.question(w, w.screen, { answered: false }); return w.screen; }, { mobile: true, approx: true }),
  DistPhoneReveal: S(PHONE, "TelFausse", async (c) => {
    const w = await distWorld(c, 1); await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); answerFor(w.bots[1], false); await sleep(300); await toReveal(w); await sleep(400); return w.screen;
  }, { mobile: true, approx: true }),
  TelBonneHoteMenu: S(PHONE, "TelBonneHoteMenu", async (c) => {
    const w = await salonWorld(c, 0); await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); answerFor(w.admin, true); await sleep(300); await freeze(w.screen, w.admin, 12000);
    await w.screen.getByRole("button", { name: /Options de l.hôte|Options/ }).first().click(); await sleep(300); return w.screen;
  }, { mobile: true, s25: true }),
  DistPhoneRecap: S(PHONE, "TelFausse", async (c) => { const w = await distWorld(c, 1); await steps.summary(w, w.screen); return w.screen; }, { mobile: true, approx: true }),
  DistPhoneAttente: S(PHONE, "TelAttente", async (c) => { const w = await distWorld(c, 1); await startQuiz(w, { seconds: GAME_SECONDS }); await toQuestion(w); answerFor(w.bots[1], true); await sleep(300); await freeze(w.screen, w.admin, 12000); return w.screen; }, { mobile: true, approx: true }),
  DistPhoneBtEcoute: S(PHONE, "TelBtVoix", async (c) => { const w = await distWorld(c, 1); await startBlind(w); await toListen(w); await sleep(400); await freeze(w.screen, w.admin, 12000); return w.screen; }, { mobile: true, approx: true }),
  DistPhoneBtReveal: S(PHONE, "TelBtReveal", async (c) => { const w = await distWorld(c, 1); await startBlind(w); await toListen(w); await sleep(200); w.admin.hostCmd("skip"); await waitPhase(w, "reveal"); await sleep(500); return w.screen; }, { mobile: true, approx: true }),
  TelBtReveal: S(PHONE, "TelBtReveal", async (c) => { const w = await salonWorld(c, 1); await startBlind(w); await toListen(w); await sleep(200); w.admin.hostCmd("skip"); await waitPhase(w, "reveal"); await sleep(500); return w.screen; }, { mobile: true, approx: true }),
  DistPhoneResultats: S(PHONE, "TelLobby", async (c) => { const w = await distWorld(c, 1); await steps.results(w); return w.screen; }, { mobile: true, approx: true }),
  // Résultats téléphone (salon : joueur 1 = écran ; salon 0 = hôte) et question à drapeau (image haute)
  TelResultats: S(PHONE, "TelLobby", async (c) => { const w = await salonWorld(c, 1); await steps.results(w); return w.screen; }, { mobile: true, approx: true }),
  TelResultatsHote: S(PHONE, "TelLobby", async (c) => { const w = await salonWorld(c, 0); await steps.results(w); return w.screen; }, { mobile: true, approx: true }),
};

/** Nom de la planche de référence pour un scénario et une taille donnés. */
export function refName(sc, W) {
  if (sc.size === DESK && sc.fhd && W >= 1900) return sc.ref + "Fhd";
  if (sc.mobile && W === 360) return sc.ref + "S25";
  return sc.ref;
}
/** Liste complète (scénario, taille) du lot « tout ». */
export function plan() {
  const out = [];
  for (const [name, sc] of Object.entries(SCENARIOS)) {
    out.push({ name, W: sc.size[0], H: sc.size[1] });
    if (sc.s25) out.push({ name, W: 360, H: 780 });
    if (sc.fhd) out.push({ name, W: 1920, H: 1080 });
  }
  return out;
}
