import { awayOf, presentDone, type Ctx, type Effect, type GameModule, type Player, type Role } from "@canape/core";
import words from "../content/words.json";

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
/** Durées (ms) ; l'hôte peut toujours passer à la suite. */
export const ROLES_MS = 45000, CLUE_MS = 20000, DISCUSSION_MS = 90000, VOTE_MS = 30000, REVEAL_MS = 8000, GUESS_MS = 30000;
export const CLUE_MAX = 24;
/** Points de salle : civils vainqueurs, infiltrés vainqueurs (Undercover et Mr White). */
export const POINTS_CIVIL = 100, POINTS_INFILTRATOR = 150;

export type UcRole = "civil" | "undercover" | "white";
export type Phase = "roles" | "clues" | "discussion" | "vote" | "reveal" | "guess" | "done";
export type Winner = "civils" | "infiltres" | "white";

export interface UcState {
  phase: Phase;
  /** Compteur de phases : un minuteur périmé (autre `step`) est ignoré. */
  step: number;
  players: string[];
  /** Joueurs absents (déconnectés) : ils ne retardent pas la fin anticipée d'une manche. */
  away?: string[];
  roles: Record<string, UcRole>;
  alive: string[];
  /** Les deux mots de la partie ; Mr White n'en a pas. */
  words: { civil: string; undercover: string };
  round: number;
  order: string[];
  turn: number;
  /** Indices par tour de table (round → joueur → mot) ; "" = n'a pas répondu à temps. */
  clues: Record<string, string>[];
  ready: string[];
  /** votant → cible. Jamais envoyé à un client. */
  votes: Record<string, string>;
  /** Après une égalité : seuls ces joueurs peuvent être votés. */
  revote: string[] | null;
  eliminated: string | null;
  tally: Record<string, number>;
  /** Mr White a-t-il déjà tenté de deviner ? */
  guessed: boolean;
  winner: Winner | null;
  startedAt: number;
  endsAt: number;
  finished: boolean;
}

type Res = { state: UcState; effects: Effect[] };
const timerId = (step: number) => `s${step}`;

/** Répartition automatique : 3–5 → 1 Undercover ; 6–8 → 1 + Mr White ; 9–12 → 2 + Mr White. */
export function distribution(n: number): { undercover: number; white: number } {
  return { undercover: n >= 9 ? 2 : 1, white: n >= 6 ? 1 : 0 };
}

/** Sans accents ni casse ni ponctuation : « Éléphant » = « elephant ». */
export const norm = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Un indice = un mot ou une courte expression (« chat noir »), propre, qui n'est pas l'un des deux mots secrets. */
export function cleanClue(raw: unknown, secret: { civil: string; undercover: string }): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\s+/g, " ").trim();
  if (t.length === 0 || t.length > CLUE_MAX) return null;
  const n = norm(t);
  return n && n !== norm(secret.civil) && n !== norm(secret.undercover) ? t : null;
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function enter(s: UcState, ctx: Ctx, phase: Phase, ms: number, patch: Partial<UcState> = {}): Res {
  const step = s.step + 1;
  const next: UcState = { ...s, ...patch, phase, step, startedAt: ctx.now, endsAt: ms > 0 ? ctx.now + ms : 0 };
  return { state: next, effects: [{ type: "cancelTimer", id: timerId(s.step) }, ...(ms > 0 ? [{ type: "timer" as const, id: timerId(step), endsAt: next.endsAt }] : [])] };
}

/** Ordre de parole du tour : au hasard, Mr White jamais en premier (il n'aurait aucun indice à imiter). */
function speakingOrder(s: UcState, ctx: Ctx): string[] {
  const order = shuffle(s.alive, ctx.random);
  if (order.length > 1 && s.roles[order[0]!] === "white") [order[0], order[1]] = [order[1]!, order[0]!];
  return order;
}

function startRound(s: UcState, ctx: Ctx, round: number): Res {
  const base = { ...s, round, alive: s.alive };
  return enter(s, ctx, "clues", CLUE_MS, { round, turn: 0, order: speakingOrder(base, ctx), votes: {}, revote: null, eliminated: null, tally: {}, clues: [...s.clues, {}] });
}

function nextTurn(s: UcState, ctx: Ctx): Res {
  if (s.turn + 1 < s.order.length) return enter(s, ctx, "clues", CLUE_MS, { turn: s.turn + 1 });
  return enter(s, ctx, "discussion", DISCUSSION_MS);
}

const civilsAlive = (s: UcState) => s.alive.filter((p) => s.roles[p] === "civil").length;

/** Vainqueur après une élimination, ou null si la partie continue. */
export function checkWinner(s: UcState): Winner | null {
  const inf = s.alive.length - civilsAlive(s);
  if (inf === 0) return "civils";
  return inf >= civilsAlive(s) ? "infiltres" : null;
}

function finish(s: UcState, ctx: Ctx, winner: Winner | null): Res {
  const r = enter(s, ctx, "done", 0, { winner });
  return { state: { ...r.state, finished: true }, effects: r.effects };
}

/** Dépouille le vote : majorité simple ; égalité → un revote entre ex æquo, puis tirage au sort. */
function closeVote(s: UcState, ctx: Ctx): Res {
  const tally: Record<string, number> = {};
  for (const t of Object.values(s.votes)) tally[t] = (tally[t] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(tally));
  const tied = Object.keys(tally).filter((p) => tally[p] === max);
  if (tied.length === 0) { // personne n'a voté : tirage au sort parmi les vivants
    const pick = s.alive[Math.min(s.alive.length - 1, Math.floor(ctx.random() * s.alive.length))]!;
    return eliminate(s, ctx, pick, {});
  }
  if (tied.length > 1 && s.revote === null) return enter(s, ctx, "vote", VOTE_MS, { votes: {}, revote: tied });
  const pick = tied[Math.min(tied.length - 1, Math.floor(ctx.random() * tied.length))]!;
  return eliminate(s, ctx, pick, tally);
}

function eliminate(s: UcState, ctx: Ctx, who: string, tally: Record<string, number>): Res {
  return enter(s, ctx, "reveal", REVEAL_MS, { eliminated: who, tally, alive: s.alive.filter((p) => p !== who) });
}

/** Après la révélation : Mr White éliminé tente sa chance ; sinon fin de partie ou tour suivant. */
function afterReveal(s: UcState, ctx: Ctx): Res {
  if (s.eliminated && s.roles[s.eliminated] === "white" && !s.guessed) return enter(s, ctx, "guess", GUESS_MS);
  const w = checkWinner(s);
  return w ? finish(s, ctx, w) : startRound(s, ctx, s.round + 1);
}

function advance(s: UcState, ctx: Ctx): Res {
  switch (s.phase) {
    case "roles": return startRound(s, ctx, 0);
    case "clues": return nextTurn(s, ctx); // joueur trop lent : son indice reste vide
    case "discussion": return enter(s, ctx, "vote", VOTE_MS, { votes: {}, revote: null });
    case "vote": return closeVote(s, ctx);
    case "reveal": return afterReveal(s, ctx);
    case "guess": return afterReveal({ ...s, guessed: true }, ctx);
    default: return { state: s, effects: [] };
  }
}

const timerFor = (s: UcState): Effect[] => (s.endsAt > 0 && !s.finished ? [{ type: "timer", id: timerId(s.step), endsAt: s.endsAt }] : []);

export const undercoverGame: GameModule<undefined, UcState> = {
  id: "undercover",
  hostPlays: true,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,

  initialState(_config, players: Player[], ctx) {
    const ids = players.map((p) => p.playerId);
    const pair = words.pairs[Math.min(words.pairs.length - 1, Math.floor(ctx.random() * words.pairs.length))]!;
    const flip = ctx.random() < 0.5; // quel mot des deux est celui des civils : au hasard
    const { undercover, white } = distribution(ids.length);
    const shuffled = shuffle(ids, ctx.random);
    const roles: Record<string, UcRole> = {};
    shuffled.forEach((id, i) => { roles[id] = i < undercover ? "undercover" : i < undercover + white ? "white" : "civil"; });
    const base: UcState = {
      phase: "roles", step: 0, players: ids, roles, alive: ids,
      words: flip ? { civil: pair.undercover, undercover: pair.civil } : { civil: pair.civil, undercover: pair.undercover },
      round: 0, order: [], turn: 0, clues: [], ready: [], votes: {}, revote: null, eliminated: null, tally: {}, guessed: false, winner: null,
      startedAt: ctx.now, endsAt: 0, finished: false,
    };
    return enter(base, ctx, "roles", ROLES_MS).state;
  },

  start: (s) => timerFor(s),
  resume: (s) => timerFor(s),

  reduce(s, event, ctx) {
    if (s.finished) return { state: s, effects: [] };
    const none: Res = { state: s, effects: [] };
    const pid = event.playerId;
    const data = event.data as Record<string, unknown> | undefined;

    if (event.from === "timer" && event.name === "presence") {
      const next = { ...s, away: awayOf(event.data) };
      if (s.phase === "roles" && presentDone(next.players, next.away, (p) => next.ready.includes(p))) return startRound(next, ctx, 0);
      if (s.phase === "vote" && presentDone(next.alive, next.away, (p) => next.votes[p] !== undefined)) return closeVote(next, ctx);
      return { state: next, effects: [] };
    }
    if (event.from === "timer") return event.name === timerId(s.step) ? advance(s, ctx) : none;

    if (event.from === "player") {
      if (!pid || !s.players.includes(pid)) return none;
      if (event.name === "ready" && s.phase === "roles") {
        if (s.ready.includes(pid)) return none;
        const next = { ...s, ready: [...s.ready, pid] };
        return presentDone(s.players, s.away, (p) => next.ready.includes(p)) ? startRound(next, ctx, 0) : { state: next, effects: [] };
      }
      if (event.name === "clue" && s.phase === "clues" && s.order[s.turn] === pid) {
        const clue = cleanClue(data?.text, s.words);
        if (!clue) return none;
        const clues = s.clues.map((c, i) => (i === s.round ? { ...c, [pid]: clue } : c));
        return nextTurn({ ...s, clues }, ctx);
      }
      if (event.name === "vote" && s.phase === "vote" && s.alive.includes(pid)) {
        const target = data?.target;
        if (typeof target !== "string" || target === pid || !s.alive.includes(target) || (s.revote && !s.revote.includes(target)) || s.votes[pid] !== undefined) return none;
        const next = { ...s, votes: { ...s.votes, [pid]: target } };
        return presentDone(s.alive, s.away, (p) => next.votes[p] !== undefined) ? closeVote(next, ctx) : { state: next, effects: [] };
      }
      if (event.name === "guess" && s.phase === "guess" && pid === s.eliminated && typeof data?.text === "string") {
        const ok = norm(data.text) === norm(s.words.civil);
        return ok ? finish({ ...s, guessed: true }, ctx, "white") : afterReveal({ ...s, guessed: true }, ctx);
      }
      return none;
    }

    // Hôte
    if (event.name === "skip") return advance(s, ctx);
    if (event.name === "end") return finish(s, ctx, null);
    return none;
  },

  view(s, role: Role, playerId?: string) {
    const over = s.phase === "done";
    const revealed = s.eliminated && (s.phase === "reveal" || s.phase === "guess")
      ? { playerId: s.eliminated, role: s.roles[s.eliminated]!, word: s.roles[s.eliminated] === "white" ? null : s.roles[s.eliminated] === "civil" ? s.words.civil : s.words.undercover }
      : null;
    const base = {
      phase: s.phase, round: s.round, total: s.players.length, alive: s.alive,
      order: s.order, speaker: s.phase === "clues" ? s.order[s.turn] ?? null : null, turn: s.turn,
      clues: s.clues, readyCount: s.ready.length, voted: Object.keys(s.votes).length, candidates: s.revote,
      startedAt: s.startedAt, endsAt: s.endsAt, eliminated: revealed,
      ...(s.phase === "reveal" || s.phase === "guess" || over ? { tally: s.tally } : {}),
      ...(s.phase === "guess" ? { guessing: s.eliminated } : {}),
      ...(over ? { winner: s.winner, roles: s.roles, words: s.words } : {}),
    };
    // L'hôte qui joue reçoit le rôle « host » : il a sa carte comme les autres.
    if (role !== "display" && playerId && s.players.includes(playerId)) {
      const r = s.roles[playerId]!;
      return {
        // L'Undercover ne sait pas qu'il l'est (il croit être civil) : seul Mr White connaît son rôle, faute de mot.
        ...base, me: { role: r === "white" ? "white" : "civil", word: r === "white" ? null : r === "civil" ? s.words.civil : s.words.undercover, alive: s.alive.includes(playerId) },
        iReady: s.ready.includes(playerId), iVoted: s.votes[playerId] !== undefined, myTurn: s.phase === "clues" && s.order[s.turn] === playerId,
        iGuess: s.phase === "guess" && s.eliminated === playerId,
      };
    }
    return { ...base, readyIds: s.phase === "roles" ? s.ready : undefined, votedIds: s.phase === "vote" ? Object.keys(s.votes) : undefined };
  },

  isFinished: (s) => s.finished,

  scores(s) {
    const out: Record<string, number> = {};
    if (!s.winner) return out;
    for (const p of s.players) {
      const r = s.roles[p]!;
      out[p] = s.winner === "civils" && r === "civil" ? POINTS_CIVIL
        : s.winner === "infiltres" && r !== "civil" ? POINTS_INFILTRATOR
        : s.winner === "white" && r === "white" ? POINTS_INFILTRATOR : 0;
    }
    return out;
  },
  winners: (s) => s.players.filter((p) => s.winner === "civils" ? s.roles[p] === "civil" : s.winner === "infiltres" ? s.roles[p] !== "civil" : s.winner === "white" && s.roles[p] === "white"),
};
