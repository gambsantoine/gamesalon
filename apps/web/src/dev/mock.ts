import { THEMES, QUESTION_TEXT_MAX, CHOICE_TEXT_MAX, type Question } from "@canape/game-quiz";
import type { PlayerInfo, RoomView } from "@canape/core";
import { AVATARS } from "../avatar";
import type { QuizViewData } from "../pages/QuizView";
import type { BlindViewData } from "../pages/BlindTestView";
import { blindThemeRows, quizThemeRows } from "../display";
import { PARTY_SCENARIOS, buildParty, partyGameId, type PartyScenario } from "./mock-party";
import { WWP_SCENARIOS, isWwPick, wwPickChoosing, type WwPickScenario } from "./mock-ww-pick";
import { WWTV_SCENARIOS, isWwTv, wwTvBase, wwTvPatch, type WwTvScenario } from "./mock-ww-tv";
import { WW_SCENARIOS, buildWw, wwCount, wwGameId, type WwScenario } from "./mock-ww";
import { WWP_SCENARIOS as WWPH_SCENARIOS, buildWwPhone, isWwPhone, type WwPhoneScenario } from "./mock-ww-phone";

/**
 * Données simulées pour /dev : fabrique une RoomView complète (lobby, quiz, blind test, résultats) sans serveur.
 * Tout est déterminé par la graine (`seed`) : la même graine redonne exactement le même écran, une nouvelle graine change
 * la question, les choix, les joueurs, les scores. Le mode de texte pousse les limites (textes longs, pseudos de 15 caractères,
 * scores à 5 chiffres, 24 joueurs…) pour éprouver les mises en page.
 */
export type Scenario =
  | "lobby" | "lobby-full" | "lobby-who" | "choosing-game" | "choosing-theme" | "choosing-settings"
  | "choosing-search" | "choosing-more" | "choosing-blind" | "choosing-blind-more" | "choosing-who"
  | "quiz-intro" | "quiz-question" | "quiz-answered" | "quiz-reveal" | "quiz-summary"
  | "blind-intro" | "blind-listen" | "blind-reveal" | "blind-summary" | "results" | PartyScenario | WwScenario | WwPhoneScenario | WwPickScenario | WwTvScenario;
export type Role = "tv" | "host" | "player" | "distance" | "phonehost";
export type TextMode = "normal" | "long" | "max";

export const SCENARIOS: { id: Scenario; label: string }[] = [
  { id: "lobby", label: "Lobby" }, { id: "lobby-full", label: "Lobby plein (24 joueurs)" }, { id: "lobby-who", label: "Lobby · Grand Vote (proposer des questions)" },
  { id: "choosing-game", label: "Choix du jeu" }, { id: "choosing-theme", label: "Choix du thème" }, { id: "choosing-settings", label: "Réglages (récap)" },
  { id: "choosing-search", label: "Choix du thème · recherche active" }, { id: "choosing-more", label: "Choix du thème · catégorie dépliée" },
  { id: "choosing-blind", label: "Choix de la playlist" }, { id: "choosing-blind-more", label: "Choix de la playlist · catégorie dépliée" },
  { id: "choosing-who", label: "Grand Vote · réglages (Spicy)" },
  { id: "quiz-intro", label: "Quiz · lecture" }, { id: "quiz-question", label: "Quiz · question" },
  { id: "quiz-answered", label: "Quiz · réponse envoyée" }, { id: "quiz-reveal", label: "Quiz · résultat" },
  { id: "quiz-summary", label: "Quiz · récap vitesse" },
  { id: "blind-intro", label: "Blind · intro" }, { id: "blind-listen", label: "Blind · écoute" }, { id: "blind-reveal", label: "Blind · résultat" }, { id: "blind-summary", label: "Blind · récap vitesse" },
  { id: "results", label: "Résultats finaux" },
  ...PARTY_SCENARIOS,
  ...WW_SCENARIOS,
  ...WWPH_SCENARIOS,
  ...WWTV_SCENARIOS,
  ...WWP_SCENARIOS,
];
export const ROLES: { id: Role; label: string }[] = [
  { id: "tv", label: "TV (écran principal)" }, { id: "host", label: "Hôte (mode Host)" },
  { id: "player", label: "Joueur (téléphone)" }, { id: "distance", label: "Distanciel" },
];
export const TEXT_MODES: { id: TextMode; label: string }[] = [
  { id: "normal", label: "Textes normaux" }, { id: "long", label: "Textes longs" }, { id: "max", label: "Limites maximales" },
];

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ["Antoine", "Léa", "Maximilien", "Zoé", "Jean-Christophe", "Yasmine", "Théo", "Capucine", "Bastien", "Mélodie", "Alexandre-Louis", "Inès", "Hugo", "Élisabeth", "Noé", "Anaïs", "Valentin", "Clémentine", "Raphaël", "Océane", "Gaspard", "Marie-Charlotte", "Sacha", "Jdhdjd"];
const LONG_NAMES = ["Maximiliano_123456", "Jean-Christophe_99", "Anne-Sophie la Grande", "Xx_DarkKiller_xX_2000", "Wolfgang Amadeus M.", "ÉlisabethDeLaRochelle", "Bartholomé le Brave", "Pneumonoultram"];
const EXTRA = ["et surtout dans quel pays se trouve exactement la ville concernée par cette question sur plusieurs lignes", "parmi toutes les propositions suivantes qui sont toutes assez longues"];
const LONG_CHOICES = ["La République démocratique du Congo", "Les îles Sandwich du Sud et Géorgie", "Saint-Vincent-et-les-Grenadines", "Antoine Laurent de Lavoisier", "Charles-Louis de Secondat", "Un éléphant d'Afrique adulte", "Le théorème de Pythagore généralisé"];
const BLIND_TITLES = ["Bohemian Rhapsody", "Là-bas (feat. Jean-Jacques Goldman)", "Smells Like Teen Spirit", "Je te promets", "Don't Stop Believin'", "Désenchantée", "Sweet Dreams (Are Made of This)", "Alors on danse"];
const BLIND_ARTISTS = ["Queen", "Jean-Jacques Goldman & Michael Jones", "Nirvana", "Johnny Hallyday", "Journey", "Mylène Farmer", "Eurythmics", "Stromae", "Earth, Wind & Fire"];

/** Coupe à la limite, sur une fin de mot (jamais de « … » : les vrais textes sont validés par les éditeurs, donc jamais tronqués). */
const trunc = (s: string, n: number) => (s.length <= n ? s : (s.slice(0, n).replace(/\s+\S*$/, "") || s.slice(0, n)).trimEnd());
const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const stripes = (r: () => number) => {
  const c = Array.from({ length: 3 }, () => `hsl(${Math.floor(r() * 360)} 70% 50%)`);
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 200'><rect width='100' height='200' fill='${c[0]}'/><rect x='100' width='100' height='200' fill='${c[1]}'/><rect x='200' width='100' height='200' fill='${c[2]}'/></svg>`)}`;
};

/** Question réelle tirée au hasard de la banque (22 thèmes), puis étirée selon le mode de texte (jamais au-delà des limites de l'éditeur). */
export function pickQuestion(seed: number, mode: TextMode): { q: Question; theme: string } {
  const r = rng(seed);
  const theme = pick(r, THEMES);
  const base = pick(r, theme.questions);
  // ?qid=ge5 force une question précise de la banque (ex. à réponses multiples) ; ignoré hors navigateur.
  const forced = typeof location !== "undefined" ? new URLSearchParams(location.search).get("qid") : null;
  const forcedQ = forced ? THEMES.flatMap((t) => t.questions).find((x) => x.id === forced) : undefined;
  const src = forcedQ ?? base;
  const q: Question = { ...src, choices: src.choices.map((c) => ({ ...c })) };
  if (mode !== "normal") {
    q.text = trunc(`${q.text.replace(/\s*\?$/, "")} ${pick(r, EXTRA)} ?`, mode === "max" ? QUESTION_TEXT_MAX : 110);
    q.choices = q.choices.map((c, i) => c.text !== undefined && (mode === "max" || i % 2 === 0)
      ? { ...c, text: trunc(mode === "max" ? `${pick(r, LONG_CHOICES)} ${c.text}`.padEnd(CHOICE_TEXT_MAX, "W") : `${c.text} ${pick(r, LONG_CHOICES)}`, CHOICE_TEXT_MAX) } : c);
  }
  if (r() < 0.35 && !q.image) q.image = stripes(r);
  return { q, theme: mode === "max" ? "Géographie, monuments & civilisations du monde" : theme.name };
}

function makePlayers(r: () => number, n: number, mode: TextMode, bigScores: boolean): PlayerInfo[] {
  const names = mode === "normal" ? NAMES : [...LONG_NAMES, ...NAMES];
  return Array.from({ length: n }, (_, i) => ({
    playerId: `p${i}`,
    pseudo: mode === "max" && i < 4 ? "M".repeat(15) : trunc(names[(i + Math.floor(r() * 5)) % names.length]!, 15),
    avatar: AVATARS[Math.floor(r() * AVATARS.length)]!.id,
    wins: 0,
    score: Math.floor((bigScores ? 20000 : 3000) * r() ** 1.5) + (mode === "max" && i === 0 ? 99999 : 0),
    present: r() > 0.1,
  })).sort((a, b) => b.score - a.score).map((p, i) => ({ ...p, wins: i < 3 ? 3 - i : 0 }));
}

export interface Mock { view: RoomView; status: string }

export function buildMock(scenario: Scenario, role: Role, seed: number, mode: TextMode, now = Date.now()): Mock {
  const r = rng(seed * 7919 + 13);
  const full = scenario === "lobby-full" || mode === "max";
  const ww = wwGameId(scenario);
  const wp = isWwPick(scenario);
  const count = ww ? wwCount() : wp ? wwCount() - (role === "host" ? 1 : 0) : scenario.startsWith("uyw-") && scenario.endsWith("-3") ? 3 : scenario.startsWith("uyw-") && scenario.endsWith("-10") ? 10 : scenario === "lobby-full" || (scenario === "results" && mode === "max") ? 24 : scenario === "lobby" ? 1 + Math.floor(r() * 6) : 3 + Math.floor(r() * (full ? 20 : 6));
  const cap = ww || wp ? 20 : scenario.startsWith("uyw-") ? 10 : scenario.startsWith("uc-") ? 12 : 99; // limites réelles des jeux
  const players = makePlayers(r, Math.min(cap, Math.max(ww || wp ? 6 : 2, count)), mode, mode === "max" || scenario === "results");
  const wwBuilt = ww ? (isWwPhone(scenario) ? buildWwPhone({ scenario, players, r, now }) : buildWw({ scenario: isWwTv(scenario) ? wwTvBase(scenario) : scenario as WwScenario, role, players, r, now, mode })) : null;
  const mine = (wwBuilt && players.find((p) => p.playerId === wwBuilt.me)) || players[Math.floor(r() * players.length)]!;
  const party = partyGameId(scenario) ?? ww;
  const isGame = scenario.startsWith("quiz") || scenario.startsWith("blind") || !!party;
  const blind = scenario.startsWith("blind");
  const phase: RoomView["phase"] = scenario === "results" || scenario === "uc-done" || wwBuilt?.over ? "results" : isGame ? "playing" : "lobby";
  const roomMode: RoomView["mode"] = role === "distance" ? "distance" : role === "host" ? "host" : "salon";
  const who = scenario === "lobby-who" || scenario === "choosing-who";
  // Ce que l'hôte est en train de choisir, recopié sur l'écran principal : recherche en cours, catégorie dépliée, réglages du Grand Vote.
  const bigCat = (rows: { name: string; items: unknown[] }[]) => (rows.find((x) => x.items.length > 5) ?? rows[0]!).name; // une catégorie qui a un « Voir tout »
  const quizCat = bigCat(quizThemeRows()), blindCat = bigCat(blindThemeRows());
  const query = mode === "max" ? "x".repeat(40) : "ma";
  const choosing = ({
    "choosing-game": { step: "game" }, "choosing-theme": { step: "theme", theme: pick(r, THEMES).id }, "choosing-settings": { step: "settings", theme: pick(r, THEMES).id },
    "choosing-search": { step: "theme", theme: "", q: query }, "choosing-more": { step: "theme", theme: "", more: quizCat },
    "choosing-blind": { step: "theme", game: "blindtest", theme: "bt:" }, "choosing-blind-more": { step: "theme", game: "blindtest", theme: "bt:", more: blindCat },
    "choosing-who": { step: "settings", game: "whoismost", opts: { mode: "spicy", voteSeconds: 30, allowSkip: true, categories: "sexe,argent,alcool" } },
  } as Record<string, NonNullable<RoomView["choosing"]>>)[scenario] ?? (isWwPick(scenario) ? wwPickChoosing(scenario, players.length + (roomMode === "host" ? 1 : 0)) : null);

  const view: RoomView = {
    roomId: "MOCK", code: "4F5U4", mode: roomMode, phase, locked: false,
    hostId: role === "player" ? players[0]!.playerId : mine.playerId,
    selectedGame: wp ? "werewolf" : isGame || scenario === "results" ? (party ?? (blind ? "blindtest" : "quiz")) : who ? "whoismost" : null,
    choosing,
    ...(scenario === "lobby-who" ? { suggest: { mine: 1, total: 7, max: 2 } } : {}),
    players,
    you: role === "tv" ? { role: "display" } : role === "host" || role === "phonehost" ? { role: "host", playerId: mine.playerId } : { role: "player", playerId: mine.playerId },
    games: wp ? ["werewolf", "quiz", "blindtest", "whoismost", "undercover"] : ["quiz", "blindtest", "whoismost", "undercover"],
  };

  const total = 15, index = 2 + Math.floor(r() * 10);
  const qd = pickQuestion(seed, mode);
  const seconds = 20;
  const set = <P extends string>(ph: P, remainMs: number, totalMs: number) => ({ phase: ph, endsAt: now + remainMs, startedAt: now + remainMs - totalMs });
  const answered = Math.floor(players.length * (0.3 + r() * 0.6));
  const correctIdx = qd.q.correct;
  const rights = Object.fromEntries(players.map((p) => [p.playerId, Math.floor(r() * index)]));
  const revealed = scenario === "quiz-reveal" || scenario === "quiz-summary";
  const counts = qd.q.choices.map((_, i) => (correctIdx.includes(i) ? Math.ceil(players.length * 0.5) : Math.floor(r() * players.length * 0.3)));
  const iAnswered = (role === "player" || role === "distance" || role === "phonehost") && scenario !== "quiz-question" && scenario !== "blind-listen" && scenario !== "quiz-intro" && scenario !== "blind-intro";
  const myChoices = iAnswered ? [Math.floor(r() * qd.q.choices.length)] : undefined;
  const iCorrect = myChoices ? correctIdx.includes(myChoices[0]!) : undefined;
  const speeds = players.slice(0, 8).map((p) => ({ playerId: p.playerId, ms: r() < 0.15 ? null : Math.floor(1500 + r() * 15000), ok: r() > 0.3, gain: r() > 0.3 ? Math.floor(400 + r() * 600) : 0 }))
    .sort((x, y) => (x.ms ?? Infinity) - (y.ms ?? Infinity)); // le serveur classe du plus rapide au plus lent, sans réponse en dernier
  const common = {
    index, total, question: { id: qd.q.id, text: qd.q.text, image: qd.q.image, choices: qd.q.choices, choiceCount: qd.q.choices.length, multiple: !!qd.q.multiple, correct: revealed ? qd.q.correct : undefined, explication: revealed ? "Le texte d’une explication s’affiche ici, en une ou deux phrases, pour expliquer pourquoi c’est la bonne réponse." : undefined },
    answered, players: players.length, rights, finished: false, answeredIds: players.slice(0, answered).map((p) => p.playerId),
  };

  if (wwBuilt) {
    view.game = isWwTv(scenario) ? wwTvPatch(scenario, wwBuilt.game) : wwBuilt.game;
  } else if (party) {
    view.game = buildParty({ scenario: scenario as PartyScenario, players, mine, isPlayer: role !== "tv", r, now, mode });
  } else if (scenario.startsWith("quiz")) {
    const ph = scenario === "quiz-intro" ? set("intro", 3000, 5000) : scenario === "quiz-reveal" ? set("reveal", 3500, 5000) : scenario === "quiz-summary" ? set("summary", 1500, 3000) : set("question" as const, 12000, seconds * 1000);
    const g: QuizViewData = {
      ...common, ...ph, seconds, introMs: 5000, summaryMs: 3000, revealMs: 5000,
      counts: revealed ? counts : undefined, speeds: scenario === "quiz-summary" ? speeds : undefined,
      iAnswered: role === "player" || role === "distance" || role === "phonehost" ? iAnswered : undefined, myChoices, correct: revealed ? iCorrect : undefined, gain: revealed && iCorrect ? 50 + Math.floor(r() * 51) : revealed && myChoices ? 0 : undefined,
    };
    view.game = { id: "quiz", view: g, scores: Object.fromEntries(players.map((p) => [p.playerId, Math.floor(r() * 1500)])) };
  } else if (blind) {
    const ask: "title" | "artist" = r() < 0.5 ? "title" : "artist";
    const title = pick(r, BLIND_TITLES), artist = pick(r, BLIND_ARTISTS);
    const pool = ask === "title" ? BLIND_TITLES : BLIND_ARTISTS;
    const correct = Math.floor(r() * 4);
    const choices = Array.from({ length: 4 }, (_, i) => ({ text: trunc(i === correct ? (ask === "title" ? title : artist) : pick(r, pool), CHOICE_TEXT_MAX) }));
    const ph = scenario === "blind-intro" ? set("intro", 2500, 4000) : scenario === "blind-reveal" ? set("reveal", 3500, 5000) : scenario === "blind-summary" ? set("summary", 1500, 3000) : set("listen" as const, 14000, 20000);
    const rv = scenario === "blind-reveal" || scenario === "blind-summary";
    const g: BlindViewData = {
      index, total, ...ph, seconds: 20, introMs: 4000, summaryMs: 3000, revealMs: 5000, themeId: null, skipped: 0,
      question: { id: "b1", text: ask === "title" ? "Quel est le titre de ce morceau ?" : "Qui interprète ce morceau ?", ask, choices, choiceCount: 4, multiple: false, correct: rv ? [correct] : undefined },
      track: rv ? { title: mode === "normal" ? title : "Je ne suis pas un héros (version longue)", artist: mode === "normal" ? artist : "Jean-Jacques Goldman & Michael Jones", cover: null } : undefined,
      answered, players: players.length, rights, finished: false, counts: rv ? choices.map((_, i) => (i === correct ? Math.ceil(players.length / 2) : 1)) : undefined,
      answeredIds: common.answeredIds, iAnswered: role === "player" || role === "distance" || role === "phonehost" ? iAnswered : undefined, myChoices,
      speeds: scenario === "blind-summary" ? speeds : undefined,
      correct: rv && myChoices ? myChoices[0] === correct : undefined,
      gain: rv && myChoices && myChoices[0] === correct ? 500 + Math.floor(r() * 500) : undefined,
    };
    view.game = { id: "blindtest", view: g, scores: Object.fromEntries(players.map((p) => [p.playerId, Math.floor(r() * 9000)])) };
  } else if (scenario === "results") {
    view.game = { id: "quiz", view: undefined, scores: Object.fromEntries(players.map((p) => [p.playerId, Math.floor(100 + r() * (mode === "max" ? 12000 : 1400))])) };
  }
  return { view, status: "open" };
}
