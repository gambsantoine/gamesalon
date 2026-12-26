import type { Ctx, Effect, GameModule, Player, Role } from "@salon/core";
import bank from "../content/prompts.json";

/** Banque d'amorces (français, tout public). */
export const PROMPTS: string[] = bank.prompts;

export const MIN_PLAYERS = 3;
export const MAX_ANSWER = 80;
export const DEFAULT_ROUNDS = 3;
export const ROUND_CHOICES = [1, 2, 3, 4, 5] as const;
export const DEFAULT_WRITE_SECONDS = 60;
export const WRITE_CHOICES = [45, 60, 90] as const;
/** Vote sur un duel et affichage de la révélation (l'hôte peut passer avant). */
export const VOTE_MS = 20000;
export const REVEAL_MS = 7000;
export const BASE_POINTS = 1000;
export const UNANIMITY_BONUS = 500;

export interface UywConfig {
  rounds?: number;
  writeSeconds?: number;
  /** Banque alternative (tests uniquement : le serveur retire cette option des lancements client). */
  prompts?: string[];
}

export interface UywDuel {
  prompt: string;
  /** Les deux auteurs ; l'ordre est l'ordre d'affichage (tiré au hasard). */
  authors: [string, string];
  answers: Record<string, string>;
  /** votant → 0 | 1 (position de la réponse). Jamais envoyé avant la révélation. */
  votes: Record<string, 0 | 1>;
  points: [number, number];
  bonus: boolean;
}

export type UywPhase = "write" | "vote" | "reveal" | "done";

export interface UywState {
  phase: UywPhase;
  rounds: number;
  round: number;
  writeSeconds: number;
  bank: string[];
  players: string[];
  used: string[];
  duels: UywDuel[];
  /** Ordre de passage des duels complets de la manche. */
  queue: number[];
  pos: number;
  /** Dernier refus de saisie par joueur (pour l'afficher à son auteur). */
  rejected: Record<string, { duel: number; reason: "dup" | "empty"; n: number }>;
  points: Record<string, number>;
  startedAt: number;
  endsAt: number;
  finished: boolean;
}

const wId = (r: number) => `w${r}`;
const vId = (r: number, p: number) => `v${r}.${p}`;
const rId = (r: number, p: number) => `r${r}.${p}`;

/** Nettoie une réponse : texte seulement, espaces réduits, 80 caractères maximum. Vide = refusée. */
export function cleanAnswer(x: unknown): string {
  if (typeof x !== "string") return "";
  const flat = x.slice(0, 1000).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim();
  return Array.from(flat).slice(0, MAX_ANSWER).join("").trim();
}

/** Clé de comparaison pour les doublons : sans accents, casse ni ponctuation. */
export const sameKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function shuffle<T>(a: T[], random: () => number): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const voters = (s: UywState, d: UywDuel) => s.players.filter((p) => !d.authors.includes(p));

/** Amorce inédite (la banque est rejouée seulement si elle est épuisée). */
function takePrompt(s: UywState, used: string[], random: () => number): string {
  const fresh = s.bank.filter((q) => !used.includes(q));
  const pool = fresh.length > 0 ? fresh : s.bank;
  const q = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
  if (fresh.length > 0) used.push(q);
  return q;
}

/** Une manche : les joueurs en anneau, chaque duel oppose deux voisins → chacun écrit exactement 2 réponses. */
function openWrite(s: UywState, ctx: Ctx, round: number): { state: UywState; effects: Effect[] } {
  const order = shuffle(s.players, ctx.random);
  const used = [...s.used];
  const duels: UywDuel[] = order.map((p, i) => {
    const a = p, b = order[(i + 1) % order.length]!;
    const authors: [string, string] = ctx.random() < 0.5 ? [a, b] : [b, a];
    return { prompt: takePrompt(s, used, ctx.random), authors, answers: {}, votes: {}, points: [0, 0] as [number, number], bonus: false };
  }).filter((d) => d.authors[0] !== d.authors[1]);
  const endsAt = ctx.now + s.writeSeconds * 1000;
  return {
    state: { ...s, phase: "write", round, duels, used, queue: [], pos: 0, rejected: {}, startedAt: ctx.now, endsAt },
    effects: [{ type: "timer", id: wId(round), endsAt }],
  };
}

function finish(s: UywState, cancel: string[]): { state: UywState; effects: Effect[] } {
  return { state: { ...s, phase: "done", finished: true, endsAt: 0 }, effects: cancel.map((id) => ({ type: "cancelTimer" as const, id })) };
}

function nextRound(s: UywState, ctx: Ctx, cancel: string[]): { state: UywState; effects: Effect[] } {
  if (s.round + 1 >= s.rounds) return finish(s, cancel);
  const o = openWrite(s, ctx, s.round + 1);
  return { state: o.state, effects: [...cancel.map((id) => ({ type: "cancelTimer" as const, id })), ...o.effects] };
}

function openVote(s: UywState, ctx: Ctx, pos: number, cancel: string[]): { state: UywState; effects: Effect[] } {
  const endsAt = ctx.now + VOTE_MS;
  return {
    state: { ...s, phase: "vote", pos, startedAt: ctx.now, endsAt },
    effects: [...cancel.map((id) => ({ type: "cancelTimer" as const, id })), { type: "timer", id: vId(s.round, pos), endsAt }],
  };
}

function closeWrite(s: UywState, ctx: Ctx): { state: UywState; effects: Effect[] } {
  const queue = s.duels.map((d, i) => ({ d, i })).filter(({ d }) => d.authors.every((a) => d.answers[a] !== undefined) && voters(s, d).length > 0).map(({ i }) => i);
  const next = { ...s, queue };
  const cancel = [wId(s.round)];
  return queue.length === 0 ? nextRound(next, ctx, cancel) : openVote(next, ctx, 0, cancel);
}

function closeVote(s: UywState, ctx: Ctx): { state: UywState; effects: Effect[] } {
  const idx = s.queue[s.pos]!;
  const d = s.duels[idx]!;
  const cast = Object.values(d.votes);
  const n0 = cast.filter((v) => v === 0).length, n1 = cast.length - n0;
  const pts = (n: number) => (cast.length > 0 ? Math.round((BASE_POINTS * n) / cast.length) : 0);
  const bonus = cast.length >= 2 && (n0 === 0 || n1 === 0);
  const points: [number, number] = [pts(n0) + (bonus && n0 > 0 ? UNANIMITY_BONUS : 0), pts(n1) + (bonus && n1 > 0 ? UNANIMITY_BONUS : 0)];
  const total = { ...s.points };
  d.authors.forEach((a, k) => { total[a] = (total[a] ?? 0) + points[k]!; });
  const duels = s.duels.map((x, i) => (i === idx ? { ...x, points, bonus } : x));
  const endsAt = ctx.now + REVEAL_MS;
  return {
    state: { ...s, phase: "reveal", duels, points: total, startedAt: ctx.now, endsAt },
    effects: [{ type: "cancelTimer", id: vId(s.round, s.pos) }, { type: "timer", id: rId(s.round, s.pos), endsAt }],
  };
}

function afterReveal(s: UywState, ctx: Ctx): { state: UywState; effects: Effect[] } {
  const cancel = [rId(s.round, s.pos)];
  return s.pos + 1 < s.queue.length ? openVote(s, ctx, s.pos + 1, cancel) : nextRound(s, ctx, cancel);
}

const timerFor = (s: UywState): Effect[] => {
  if (s.phase === "write") return [{ type: "timer", id: wId(s.round), endsAt: s.endsAt }];
  if (s.phase === "vote") return [{ type: "timer", id: vId(s.round, s.pos), endsAt: s.endsAt }];
  if (s.phase === "reveal") return [{ type: "timer", id: rId(s.round, s.pos), endsAt: s.endsAt }];
  return [];
};

export const uywGame: GameModule<UywConfig | undefined, UywState> = {
  id: "uyw",

  initialState(config, players: Player[], ctx) {
    const rounds = ROUND_CHOICES.includes(config?.rounds as 1) ? config!.rounds! : DEFAULT_ROUNDS;
    const writeSeconds = WRITE_CHOICES.includes(config?.writeSeconds as 45) ? config!.writeSeconds! : DEFAULT_WRITE_SECONDS;
    const custom = Array.isArray(config?.prompts) ? config!.prompts.filter((p) => typeof p === "string" && p.trim()) : [];
    const base: UywState = {
      phase: "write", rounds, round: 0, writeSeconds, bank: custom.length > 0 ? custom : PROMPTS, players: players.map((p) => p.playerId),
      used: [], duels: [], queue: [], pos: 0, rejected: {}, points: {}, startedAt: ctx.now, endsAt: 0, finished: false,
    };
    return openWrite(base, ctx, 0).state;
  },

  start: (state) => timerFor(state),
  resume: (state) => timerFor(state),

  reduce(state, event, ctx) {
    if (state.finished) return { state, effects: [] };
    const none = { state, effects: [] as Effect[] };
    const pid = event.playerId;

    if (event.from === "timer") {
      if (state.phase === "write" && event.name === wId(state.round)) return closeWrite(state, ctx);
      if (state.phase === "vote" && event.name === vId(state.round, state.pos)) return closeVote(state, ctx);
      if (state.phase === "reveal" && event.name === rId(state.round, state.pos)) return afterReveal(state, ctx);
      return none;
    }

    if (event.from === "player") {
      if (!pid || !state.players.includes(pid)) return none;
      const data = (event.data ?? {}) as { duel?: unknown; text?: unknown; choice?: unknown };

      if (event.name === "answer" && state.phase === "write") {
        const i = data.duel;
        if (typeof i !== "number" || !Number.isInteger(i)) return none;
        const d = state.duels[i];
        if (!d || !d.authors.includes(pid) || d.answers[pid] !== undefined) return none;
        const text = cleanAnswer(data.text);
        const reject = (reason: "dup" | "empty") => ({ state: { ...state, rejected: { ...state.rejected, [pid]: { duel: i, reason, n: (state.rejected[pid]?.n ?? 0) + 1 } } }, effects: [] as Effect[] });
        if (!text) return reject("empty");
        const other = d.authors.find((a) => a !== pid)!;
        if (d.answers[other] !== undefined && sameKey(d.answers[other]!) === sameKey(text)) return reject("dup");
        const { [pid]: _gone, ...rejected } = state.rejected;
        const duels = state.duels.map((x, k) => (k === i ? { ...x, answers: { ...x.answers, [pid]: text } } : x));
        const next = { ...state, duels, rejected };
        const complete = duels.every((x) => x.authors.every((a) => x.answers[a] !== undefined));
        return complete ? closeWrite(next, ctx) : { state: next, effects: [] };
      }

      if (event.name === "vote" && state.phase === "vote") {
        const idx = state.queue[state.pos]!;
        const d = state.duels[idx]!;
        const choice = data.choice;
        if (choice !== 0 && choice !== 1) return none;
        const c: 0 | 1 = choice;
        if (d.authors.includes(pid) || d.votes[pid] !== undefined) return none;
        const duels = state.duels.map((x, k) => (k === idx ? { ...x, votes: { ...x.votes, [pid]: c } } : x));
        const next = { ...state, duels };
        return Object.keys(duels[idx]!.votes).length >= voters(state, d).length ? closeVote(next, ctx) : { state: next, effects: [] };
      }
      return none;
    }

    // Hôte
    if (event.name === "end") {
      const cancel = state.phase === "write" ? [wId(state.round)] : state.phase === "vote" ? [vId(state.round, state.pos)] : state.phase === "reveal" ? [rId(state.round, state.pos)] : [];
      return finish(state, cancel);
    }
    if (event.name === "skip") {
      if (state.phase === "write") return closeWrite(state, ctx);
      if (state.phase === "vote") return closeVote(state, ctx);
      if (state.phase === "reveal") return afterReveal(state, ctx);
    }
    return none;
  },

  view(state, role: Role, playerId?: string) {
    const base = {
      phase: state.phase, round: state.round, rounds: state.rounds, startedAt: state.startedAt, endsAt: state.endsAt,
      writeSeconds: state.writeSeconds, maxLen: MAX_ANSWER, totals: state.points, players: state.players,
    };
    const finishedIds = state.players.filter((p) => state.duels.filter((d) => d.authors.includes(p)).every((d) => d.answers[p] !== undefined));
    if (state.phase === "write") {
      const expected = state.duels.length * 2;
      const given = state.duels.reduce((n, d) => n + Object.keys(d.answers).length, 0);
      const common = { ...base, expected, given, doneIds: finishedIds };
      if (role !== "player") return common;
      // Un joueur ne voit que ses propres amorces et ses propres réponses.
      const tasks = state.duels.flatMap((d, i) => (playerId && d.authors.includes(playerId) ? [{ duel: i, prompt: d.prompt, mine: d.answers[playerId] ?? null }] : []));
      return { ...common, tasks, rejected: playerId ? state.rejected[playerId] ?? null : null };
    }
    if (state.phase === "vote" || state.phase === "reveal") {
      const idx = state.queue[state.pos]!;
      const d = state.duels[idx]!;
      const head = { ...base, pos: state.pos, count: state.queue.length, prompt: d.prompt, eligible: voters(state, d).length, voted: Object.keys(d.votes).length };
      if (state.phase === "vote") {
        // Réponses anonymes (A / B) : ni auteurs, ni votes de personne.
        const answers = d.authors.map((a) => d.answers[a]!);
        const mine = role === "player" && playerId ? d.authors.includes(playerId) : false;
        if (role === "player") return { ...head, answers, isAuthor: mine, iVoted: !!playerId && d.votes[playerId] !== undefined, myChoice: playerId ? d.votes[playerId] ?? null : null };
        return { ...head, answers, votedIds: Object.keys(d.votes) };
      }
      const counts = [0, 1].map((k) => Object.values(d.votes).filter((v) => v === k).length);
      return {
        ...head, bonus: d.bonus,
        reveal: d.authors.map((a, k) => ({ playerId: a, text: d.answers[a]!, votes: counts[k]!, points: d.points[k]! })),
      };
    }
    // Fin de partie : classement.
    const ranking = [...state.players].sort((a, b) => (state.points[b] ?? 0) - (state.points[a] ?? 0)).map((playerId) => ({ playerId, points: state.points[playerId] ?? 0 }));
    return { ...base, ranking };
  },

  isFinished: (s) => s.finished,
  scores: (s) => ({ ...s.points }),
};
