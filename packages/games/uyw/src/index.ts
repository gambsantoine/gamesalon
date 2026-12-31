import { awayOf, presentDone, type Ctx, type Effect, type GameModule, type Player, type Role } from "@canape/core";
import { gameById, sequence } from "./games/index.js";
import type { MiniGame, Prompt } from "./minigame.js";

export { MINI_GAMES, FINALE } from "./games/index.js";
export type { MiniGame, Prompt } from "./minigame.js";

/** Limites de la partie. */
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const DEFAULT_ROUNDS = 4;
/** Durées (ms) des phases automatiques ; l'hôte peut toujours passer à la suite. */
export const INTRO_MS = 9000;
export const PROMPT_MS = 4000;
export const RESULTS_MS = 10000;
export const ANSWERS_MIN_MS = 6000;
export const ANSWERS_PER_CARD_MS = 2500;
export const ANSWERS_MAX_MS = 25000;
export const DEFAULT_ACTION_SECONDS = 60;
export const DEFAULT_VOTE_SECONDS = 30;
export const DEFAULT_VOTE_POINTS = 100;
export const DEFAULT_DECOY_PENALTY = 100;

/**
 * Le déroulé de chaque jeu est toujours le même :
 *   intro → (prompt → action → answers → vote → results) × manches → jeu suivant → … → done
 */
export type Phase = "intro" | "prompt" | "action" | "answers" | "vote" | "results" | "done";

/** Une réponse affichée au vote. `author` = null pour un leurre de la maison. */
export interface Card { id: string; text: string; author: string | null }
export interface CardResult { id: string; text: string; author: string | null; voters: string[]; points: number }

export interface UywState {
  phase: Phase;
  /** Compteur de phases : un minuteur périmé (autre `step`) est ignoré. */
  step: number;
  /** Identifiants des jeux, dans l'ordre de la partie. */
  seq: string[];
  /** Nombre de manches choisi à la création (1 à 5) ; sinon celui du jeu. */
  rounds: number | null;
  gameIdx: number;
  round: number;
  players: string[];
  /** Joueurs absents (déconnectés) : ils ne retardent pas la fin anticipée d'une manche. */
  away?: string[];
  prompt: Prompt | null;
  /** Énoncés déjà posés, par jeu. */
  used: Record<string, string[]>;
  /** auteur → réponse (secret jusqu'à la présentation). */
  answers: Record<string, string>;
  cards: Card[];
  /** votant → carte. Jamais envoyé tel quel. */
  votes: Record<string, string>;
  results: CardResult[];
  /** Points gagnés (ou perdus) à la manche qui vient de se terminer. */
  gain: Record<string, number>;
  total: Record<string, number>;
  startedAt: number;
  endsAt: number;
  finished: boolean;
}

type Res = { state: UywState; effects: Effect[] };
const timerId = (step: number) => `s${step}`;
const def = (s: UywState): MiniGame => gameById(s.seq[s.gameIdx]!)!;
const roundsOf = (s: UywState, g: MiniGame) => s.rounds ?? g.rounds ?? DEFAULT_ROUNDS;

/** Texte de réponse propre : espaces réduits, coupé à la longueur permise ; vide = refusé. */
export function cleanAnswer(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\s+/g, " ").trim().slice(0, max).trim();
  return t.length > 0 ? t : null;
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Passe à une phase : nouveau `step`, nouveau minuteur (ms = 0 : pas de minuteur, l'hôte avance). */
function enter(s: UywState, ctx: Ctx, phase: Phase, ms: number, patch: Partial<UywState> = {}): Res {
  const step = s.step + 1;
  const next: UywState = { ...s, ...patch, phase, step, startedAt: ctx.now, endsAt: ms > 0 ? ctx.now + ms : 0 };
  return { state: next, effects: [{ type: "cancelTimer", id: timerId(s.step) }, ...(ms > 0 ? [{ type: "timer" as const, id: timerId(step), endsAt: next.endsAt }] : [])] };
}

const intro = (s: UywState, ctx: Ctx, gameIdx: number): Res => enter(s, ctx, "intro", (gameById(s.seq[gameIdx]!)?.introSeconds ?? INTRO_MS / 1000) * 1000, { gameIdx, round: 0, prompt: null, answers: {}, cards: [], votes: {}, results: [], gain: {} });

function beginRound(s: UywState, ctx: Ctx, round: number): Res {
  const g = def(s);
  const used = s.used[g.id] ?? [];
  const prompt = g.pickPrompt(ctx.random, used);
  return enter(s, ctx, "prompt", PROMPT_MS, { round, prompt, used: { ...s.used, [g.id]: [...used, prompt.text] }, answers: {}, cards: [], votes: {}, results: [], gain: {} });
}

function openAction(s: UywState, ctx: Ctx): Res {
  return enter(s, ctx, "action", (def(s).actionSeconds ?? DEFAULT_ACTION_SECONDS) * 1000);
}

/** Fin de l'écriture : les réponses (et les leurres) deviennent des cartes anonymes mélangées. */
function closeAction(s: UywState, ctx: Ctx): Res {
  const raw: Omit<Card, "id">[] = [
    ...s.players.filter((p) => s.answers[p] !== undefined).map((p) => ({ text: s.answers[p]!, author: p })),
    ...(s.prompt?.decoys ?? []).map((text) => ({ text, author: null })),
  ];
  const cards = shuffle(raw, ctx.random).map((c, i) => ({ ...c, id: `c${i}` }));
  // Moins de deux cartes : rien à départager, on passe directement aux résultats.
  if (cards.length < 2) return showResults({ ...s, cards }, ctx);
  const ms = Math.min(ANSWERS_MAX_MS, Math.max(ANSWERS_MIN_MS, cards.length * ANSWERS_PER_CARD_MS));
  return enter(s, ctx, "answers", ms, { cards });
}

function openVote(s: UywState, ctx: Ctx): Res {
  return enter(s, ctx, "vote", (def(s).voteSeconds ?? DEFAULT_VOTE_SECONDS) * 1000, { votes: {} });
}

/** Décompte : un vote reçu rapporte des points à l'auteur ; voter pour un leurre en fait perdre. */
function showResults(s: UywState, ctx: Ctx): Res {
  const g = def(s);
  const per = g.votePoints ?? DEFAULT_VOTE_POINTS, penalty = g.decoyPenalty ?? DEFAULT_DECOY_PENALTY;
  const gain: Record<string, number> = {};
  const add = (p: string, n: number) => { gain[p] = (gain[p] ?? 0) + n; };
  const results: CardResult[] = s.cards.map((c) => {
    const voters = s.players.filter((p) => s.votes[p] === c.id);
    if (c.author && voters.length > 0) add(c.author, voters.length * per);
    else if (!c.author) for (const v of voters) add(v, -penalty);
    return { id: c.id, text: c.text, author: c.author, voters, points: c.author ? voters.length * per : -voters.length * penalty };
  });
  const total = { ...s.total };
  for (const [p, n] of Object.entries(gain)) total[p] = Math.max(0, (total[p] ?? 0) + n);
  return enter(s, ctx, "results", RESULTS_MS, { results, gain, total });
}

/** Après les résultats : manche suivante, jeu suivant (avec son intro), ou fin de partie. */
function afterResults(s: UywState, ctx: Ctx): Res {
  if (s.round + 1 < roundsOf(s, def(s))) return beginRound(s, ctx, s.round + 1);
  if (s.gameIdx + 1 < s.seq.length) return intro(s, ctx, s.gameIdx + 1);
  const r = enter(s, ctx, "done", 0);
  return { state: { ...r.state, finished: true }, effects: r.effects };
}

/** Avance d'une phase (minuteur écoulé ou bouton de l'hôte). */
function advance(s: UywState, ctx: Ctx): Res {
  switch (s.phase) {
    case "intro": return beginRound(s, ctx, 0);
    case "prompt": return openAction(s, ctx);
    case "action": return closeAction(s, ctx);
    case "answers": return openVote(s, ctx);
    case "vote": return showResults(s, ctx);
    case "results": return afterResults(s, ctx);
    default: return { state: s, effects: [] };
  }
}

const timerFor = (s: UywState): Effect[] => (s.endsAt > 0 && !s.finished ? [{ type: "timer", id: timerId(s.step), endsAt: s.endsAt }] : []);

export const uywGame: GameModule<{ rounds?: number } | undefined, UywState> = {
  id: "uyw",
  hostPlays: true,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,

  initialState(config, players: Player[], ctx) {
    const seq = sequence().map((g) => g.id);
    const base: UywState = {
      phase: "intro", step: 0, seq, rounds: Number.isInteger(config?.rounds) ? Math.min(5, Math.max(1, config!.rounds!)) : null, gameIdx: 0, round: 0, players: players.map((p) => p.playerId), prompt: null, used: {},
      answers: {}, cards: [], votes: {}, results: [], gain: {}, total: Object.fromEntries(players.map((p) => [p.playerId, 0])),
      startedAt: ctx.now, endsAt: 0, finished: false,
    };
    if (seq.length === 0) return { ...base, phase: "done", finished: true };
    return intro(base, ctx, 0).state;
  },

  start: (s) => timerFor(s),
  resume: (s) => timerFor(s),

  reduce(s, event, ctx) {
    if (s.finished) return { state: s, effects: [] };
    const none: Res = { state: s, effects: [] };
    const pid = event.playerId;

    if (event.from === "timer" && event.name === "presence") {
      const next = { ...s, away: awayOf(event.data) };
      if (s.phase === "action" && presentDone(next.players, next.away, (p) => next.answers[p] !== undefined)) return closeAction(next, ctx);
      if (s.phase === "vote" && presentDone(next.players, next.away, (p) => next.votes[p] !== undefined)) return showResults(next, ctx);
      return { state: next, effects: [] };
    }
    if (event.from === "timer") return event.name === timerId(s.step) ? advance(s, ctx) : none;

    if (event.from === "player") {
      if (!pid || !s.players.includes(pid)) return none;
      if (event.name === "answer" && s.phase === "action") {
        const text = cleanAnswer((event.data as { text?: unknown } | undefined)?.text, def(s).maxAnswer);
        if (!text || s.answers[pid] !== undefined) return none; // une seule réponse par manche
        const next = { ...s, answers: { ...s.answers, [pid]: text } };
        return presentDone(s.players, s.away, (p) => next.answers[p] !== undefined) ? closeAction(next, ctx) : { state: next, effects: [] };
      }
      if (event.name === "vote" && s.phase === "vote") {
        const card = s.cards.find((c) => c.id === (event.data as { card?: unknown } | undefined)?.card);
        if (!card || card.author === pid || s.votes[pid] !== undefined) return none; // jamais pour sa propre réponse
        const next = { ...s, votes: { ...s.votes, [pid]: card.id } };
        return presentDone(s.players, s.away, (p) => next.votes[p] !== undefined) ? showResults(next, ctx) : { state: next, effects: [] };
      }
      return none;
    }

    // Hôte
    if (event.name === "skip") return advance(s, ctx);
    if (event.name === "end") {
      const r = enter(s, ctx, "done", 0);
      return { state: { ...r.state, finished: true }, effects: r.effects };
    }
    return none;
  },

  view(s, role: Role, playerId?: string) {
    const g = s.phase === "done" ? undefined : def(s);
    const base = {
      phase: s.phase, gameIdx: s.gameIdx, games: s.seq.length, round: s.round, rounds: g ? roundsOf(s, g) : 0,
      game: g ? { id: g.id, name: g.name, emoji: g.emoji, tagline: g.tagline, rules: g.rules, maxAnswer: g.maxAnswer, ...(g.introVideo ? { introVideo: g.introVideo } : {}) } : null,
      // Les leurres ne sont jamais dans l'énoncé : ils n'apparaissent qu'avec les réponses.
      prompt: s.prompt ? { text: s.prompt.text, ...(s.prompt.video ? { video: s.prompt.video } : {}), ...(s.prompt.poster ? { poster: s.prompt.poster } : {}) } : null,
      startedAt: s.startedAt, endsAt: s.endsAt, total: s.players.length,
      answered: Object.keys(s.answers).length, voted: Object.keys(s.votes).length,
      scores: s.total,
      // Les cartes ne portent jamais leur auteur avant les résultats.
      ...(s.phase === "answers" || s.phase === "vote" ? { cards: s.cards.map((c) => ({ id: c.id, text: c.text })) } : {}),
      ...(s.phase === "results" ? { results: s.results, gain: s.gain } : {}),
    };
    if (role !== "display" && playerId && s.players.includes(playerId)) {
      return {
        ...base, iAnswered: s.answers[playerId] !== undefined, myAnswer: s.answers[playerId] ?? null,
        iVoted: s.votes[playerId] !== undefined, myVote: s.votes[playerId] ?? null,
        mine: s.cards.filter((c) => c.author === playerId).map((c) => c.id),
      };
    }
    return { ...base, answeredIds: s.phase === "action" ? Object.keys(s.answers) : undefined, votedIds: s.phase === "vote" ? Object.keys(s.votes) : undefined };
  },

  isFinished: (s) => s.finished,
  scores: (s) => s.total,
};
