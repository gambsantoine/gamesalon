import type { PlayerInfo, RoomView } from "@canape/core";
import type { WhoViewData } from "../pages/WhoIsMostView";
import type { UywViewData } from "../pages/UywView";
import type { UndercoverViewData } from "../pages/UndercoverView";
import type { TextMode } from "./mock";

/**
 * Écrans simulés des jeux de salon (Le Grand Vote, Use Your Words, Undercover) : une vue de jeu par phase, sans serveur.
 */
export type PartyScenario =
  | "who-vote" | "who-voted" | "who-results"
  | "uyw-intro" | "uyw-prompt" | "uyw-action" | "uyw-action-sent" | "uyw-answers" | "uyw-vote" | "uyw-vote-sent" | "uyw-vote-3" | "uyw-vote-10" | "uyw-results" | "uyw-results-10" | "uyw-done"
  | "uc-roles" | "uc-clues" | "uc-clues-white" | "uc-discussion" | "uc-vote" | "uc-reveal" | "uc-guess" | "uc-done";

export const PARTY_SCENARIOS: { id: PartyScenario; label: string }[] = [
  { id: "who-vote", label: "Grand Vote · vote" }, { id: "who-voted", label: "Grand Vote · vote envoyé" }, { id: "who-results", label: "Grand Vote · Top 3" },
  { id: "uyw-intro", label: "UYW · intro du jeu" }, { id: "uyw-prompt", label: "UYW · scène" }, { id: "uyw-action", label: "UYW · écriture" }, { id: "uyw-action-sent", label: "UYW · réponse envoyée" },
  { id: "uyw-answers", label: "UYW · lecture des réponses" }, { id: "uyw-vote", label: "UYW · vote" }, { id: "uyw-vote-sent", label: "UYW · vote envoyé" }, { id: "uyw-vote-3", label: "UYW · vote à 3" }, { id: "uyw-vote-10", label: "UYW · vote à 10" },
  { id: "uyw-results", label: "UYW · résultats" }, { id: "uyw-results-10", label: "UYW · résultats à 10" }, { id: "uyw-done", label: "UYW · classement final" },
  { id: "uc-roles", label: "Undercover · mots secrets" }, { id: "uc-clues", label: "Undercover · indices" }, { id: "uc-clues-white", label: "Undercover · indices (Mr White)" },
  { id: "uc-discussion", label: "Undercover · discussion" }, { id: "uc-vote", label: "Undercover · vote" }, { id: "uc-reveal", label: "Undercover · révélation" },
  { id: "uc-guess", label: "Undercover · Mr White devine" }, { id: "uc-done", label: "Undercover · fin" },
];

export const partyGameId = (s: string): "whoismost" | "uyw" | "undercover" | null =>
  s.startsWith("who-") ? "whoismost" : s.startsWith("uyw-") ? "uyw" : s.startsWith("uc-") ? "undercover" : null;

interface Args { scenario: PartyScenario; players: PlayerInfo[]; mine: PlayerInfo; isPlayer: boolean; r: () => number; now: number; mode: TextMode }
const LONG = " et encore un peu de texte pour éprouver la mise en page sur plusieurs lignes";
const stretch = (s: string, mode: TextMode) => (mode === "normal" ? s : s + LONG + (mode === "max" ? LONG : ""));

export function buildParty(a: Args): NonNullable<RoomView["game"]> {
  const id = partyGameId(a.scenario)!;
  const view = id === "whoismost" ? who(a) : id === "uyw" ? uyw(a) : undercover(a);
  return { id, view, scores: Object.fromEntries(a.players.map((p) => [p.playerId, Math.floor(a.r() * 800)])) };
}

function who(a: Args): WhoViewData {
  const ids = a.players.map((p) => p.playerId), n = ids.length;
  const results = a.scenario === "who-results";
  const base: WhoViewData = {
    phase: results ? "results" : "vote", index: 3, mode: "normal", question: stretch("Qui est le plus susceptible d’oublier son propre anniversaire ?", a.mode),
    startedAt: a.now - 6000, endsAt: a.now + 14000, voteSeconds: 20, allowSkip: true, skips: 0, voted: Math.floor(n * 0.6), total: n, candidates: ids,
  };
  if (results) return { ...base, voted: n, publicVotes: true, voters: { [ids[0]!]: ids.slice(3, 7), [ids[1]!]: ids.slice(0, 1) }, top: [{ rank: 1, playerId: ids[0]!, votes: 4 }, { rank: 2, playerId: ids[1]!, votes: 2 }, { rank: 2, playerId: ids[2 % n]!, votes: 2 }] };
  return a.isPlayer ? { ...base, iVoted: a.scenario === "who-voted", myVote: a.scenario === "who-voted" ? ids[0]! : null } : { ...base, votedIds: ids.slice(0, base.voted) };
}

function uyw(a: Args): UywViewData {
  const ids = a.players.map((p) => p.playerId), n = ids.length, me = a.mine.playerId;
  const phase = a.scenario.slice(4).split("-")[0] as UywViewData["phase"];
  const answers = ids.map((p, i) => ({ id: `c${i}`, text: (a.mode === "max" && i === 0 ? "M".repeat(80) : stretch(["Je suis ton père", "Ceci n’est pas un sous-titre", "Passe-moi le sel", "Encore des pâtes ?", "Ça sent le brûlé"][i % 5]!, a.mode)).slice(0, 80), author: p })); // 80 = limite de réponse du jeu
  const censor = { id: "censor", text: "Ce n’est pas moi, je le jure.", author: null as string | null };
  const cards = [...answers, censor].sort((x, y) => x.id.localeCompare(y.id));
  const total = n, answered = Math.floor(n * 0.6);
  const g: UywViewData = {
    phase, gameIdx: 0, games: 4, round: 1, rounds: 4, total, answered, voted: Math.floor(n * 0.5), scores: Object.fromEntries(ids.map((p, i) => [p, 150 * (n - i)])),
    game: { id: "sub-the-title", name: "Sub the Title", emoji: "🎬", tagline: "Écris ce que disent les personnages.", rules: ["Regarde la scène : elle est muette.", "Écris ce que disent les personnages, en secret.", "Vote pour la meilleure réponse, pas la tienne."], maxAnswer: 80 },
    prompt: phase === "intro" ? null : { text: stretch("Un chat fixe un plat renversé.", a.mode), video: "/uyw/sub/01.mp4", poster: "/uyw/sub/01.jpg" },
    startedAt: a.now - 5000, endsAt: phase === "intro" || phase === "prompt" || phase === "action" || phase === "vote" ? a.now + 15000 : 0,
  };
  if (phase === "answers" || phase === "vote") g.cards = cards.map(({ id: cid, text }) => ({ id: cid, text }));
  if (phase === "results") {
    g.results = cards.map((c, i) => ({ id: c.id, text: c.text, author: c.author, voters: ids.slice(0, c.author ? (i * 2) % n : Math.min(2, n)), points: c.author ? 150 * ((i * 2) % n) : -50 * Math.min(2, n) }));
    g.gain = Object.fromEntries(ids.map((p, i) => [p, i * 100 - 50]));
  }
  if (a.isPlayer) {
    g.iAnswered = phase === "answers" || phase === "vote" || phase === "results" || a.scenario === "uyw-action-sent";
    g.iVoted = phase === "results" || a.scenario === "uyw-vote-sent";
    if (a.scenario === "uyw-vote-sent") g.myVote = cards.find((c) => c.author !== me)!.id;
    g.mine = [`c${ids.indexOf(me)}`];
  } else { g.answeredIds = ids.slice(0, answered); g.votedIds = ids.slice(0, g.voted); }
  return g;
}

function undercover(a: Args): UndercoverViewData {
  const ids = a.players.map((p) => p.playerId), n = ids.length, me = a.mine.playerId;
  const sc = a.scenario;
  const phase = sc === "uc-roles" ? "roles" : sc.startsWith("uc-clues") ? "clues" : sc === "uc-discussion" ? "discussion" : sc === "uc-vote" ? "vote" : sc === "uc-reveal" ? "reveal" : sc === "uc-guess" ? "guess" : "done";
  const order = [me, ...ids.filter((p) => p !== me)];
  const white = sc === "uc-clues-white" || sc === "uc-guess";
  const words = { civil: "Café", undercover: "Thé" };
  const victim = ids.find((p) => p !== me)!;
  const turn = phase === "clues" ? (sc === "uc-clues-white" ? 0 : 1) : order.length;
  const round = phase === "clues" || phase === "roles" ? 0 : 1;
  const clueSet = (k: number) => Object.fromEntries(order.slice(0, k).map((p, i) => [p, stretch(["chaud", "matin", "tasse", "noir", "sucre", "vapeur"][i % 6]!, a.mode)]));
  const g: UndercoverViewData = {
    phase, round, total: n, alive: ids, order, speaker: phase === "clues" ? order[turn] ?? null : null, turn,
    clues: phase === "roles" ? [] : [clueSet(phase === "clues" ? turn : n)], readyCount: Math.floor(n / 2), voted: Math.floor(n * 0.6), candidates: null,
    startedAt: a.now - 5000, endsAt: phase === "roles" || phase === "clues" || phase === "discussion" || phase === "vote" || phase === "guess" ? a.now + 12000 : 0,
    eliminated: phase === "reveal" || phase === "guess" ? { playerId: sc === "uc-guess" ? me : victim, role: sc === "uc-guess" ? "white" : "undercover", word: sc === "uc-guess" ? null : words.undercover } : null,
  };
  if (phase === "reveal" || phase === "guess" || phase === "done") g.tally = { [g.eliminated?.playerId ?? victim]: Math.ceil(n / 2), [ids[0]!]: 1 };
  if (phase === "guess") g.guessing = me;
  if (phase === "done") { g.winner = "civils"; g.roles = Object.fromEntries(ids.map((p, i) => [p, i === 1 ? "undercover" : i === 2 && n > 5 ? "white" : "civil"])); g.words = words; }
  if (a.isPlayer) {
    g.me = { role: white ? "white" : "civil", word: white ? null : words.civil, alive: true };
    g.iReady = phase !== "roles"; g.iVoted = false; g.myTurn = phase === "clues" && order[turn] === me; g.iGuess = sc === "uc-guess";
  } else { g.readyIds = ids.slice(0, g.readyCount); g.votedIds = ids.slice(0, g.voted); }
  return g;
}
