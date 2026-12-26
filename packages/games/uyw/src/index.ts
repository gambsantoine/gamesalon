import type { Ctx, Effect, GameModule, Player, Role } from "@salon/core";
import bank from "../content/prompts.json";

/** Banque d'amorces (français, tout public). */
export const PROMPTS: string[] = bank.prompts.map((p) => p.q);
/**
 * Réponses « de l'ordinateur », PROPRES À CHAQUE AMORCE (côté admin : `pool` de chaque amorce dans content/prompts.json).
 * Tirées au hasard quand un joueur sèche ou n'écrit rien.
 */
/** Dernier recours (amorce sans pool) : réponses neutres qui vont avec presque tout. */
const FALLBACK_POOL = ["Mon cousin Kevin, évidemment", "Un pigeon avec un costume", "Michel, comme d'habitude", "Du fromage, beaucoup de fromage", "Le chat de la voisine"];
export const POOLS: Record<string, string[]> = Object.fromEntries(bank.prompts.map((p) => [p.q, p.pool]));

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
/** Duels (questions) par manche : fixe, quel que soit le nombre de joueurs. */
export const DUELS_PER_ROUND = 4;
/** Annonce de la manche avant l'écriture (l'hôte peut passer). */
export const INTRO_MS = 5000;
/** Avant la première manche : présentation du jeu et de ses règles. */
export const GAME_INTRO_MS = 15000;
/** Réponse de l'ordinateur : son « auteur » ne gagne que la moitié des points ; chaque joueur qui vote pour elle perd la moitié d'une bonne réponse. */
export const COMPUTER_SHARE = 0.5;
export const COMPUTER_VOTE_PENALTY = BASE_POINTS / 2;

export interface UywConfig {
  rounds?: number;
  writeSeconds?: number;
  /** Banque alternative (tests uniquement : le serveur retire cette option des lancements client). */
  prompts?: string[];
  /** Réponses de l'ordinateur pour les amorces sans pool propre, ou banque alternative (tests uniquement). */
  pool?: string[];
  pools?: Record<string, string[]>;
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
  /** Auteurs dont la réponse vient du pool de l'ordinateur (bouton « je sèche » ou temps écoulé). */
  generated: Record<string, boolean>;
  /** Points perdus par les votants de la réponse de l'ordinateur. */
  penalty: Record<string, number>;
}

export type UywPhase = "intro" | "write" | "vote" | "reveal" | "done";

export interface UywState {
  phase: UywPhase;
  rounds: number;
  round: number;
  writeSeconds: number;
  bank: string[];
  /** Pool de repli pour une amorce qui n'en a pas (banque de test). */
  pool: string[];
  pools: Record<string, string[]>;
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

const iId = (r: number) => `i${r}`;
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

/** Une manche : 4 duels. Les joueurs, mélangés, passent à tour de rôle deux par deux (3 joueurs minimum : un duel a toujours au moins un votant). */
function openRound(s: UywState, ctx: Ctx, round: number): { state: UywState; effects: Effect[] } {
  const order = shuffle(s.players, ctx.random);
  const used = [...s.used];
  // Au-delà de 8 joueurs, on ajoute des duels : chacun doit écrire à chaque manche.
  const count = Math.max(DUELS_PER_ROUND, Math.ceil(s.players.length / 2));
  const duels: UywDuel[] = Array.from({ length: count }, (_, i) => {
    const a = order[(2 * i) % order.length]!, b = order[(2 * i + 1) % order.length]!;
    const authors: [string, string] = ctx.random() < 0.5 ? [a, b] : [b, a];
    return { prompt: takePrompt(s, used, ctx.random), authors, answers: {}, votes: {}, points: [0, 0] as [number, number], bonus: false, generated: {}, penalty: {} };
  }).filter((d) => d.authors[0] !== d.authors[1]);
  const endsAt = ctx.now + (round === 0 ? GAME_INTRO_MS : INTRO_MS);
  return {
    state: { ...s, phase: "intro", round, duels, used, queue: [], pos: 0, rejected: {}, startedAt: ctx.now, endsAt },
    effects: [{ type: "timer", id: iId(round), endsAt }],
  };
}

/** Fin de l'annonce : les amorces apparaissent, le chrono d'écriture démarre. */
function openWrite(s: UywState, ctx: Ctx, cancel: string[]): { state: UywState; effects: Effect[] } {
  const endsAt = ctx.now + s.writeSeconds * 1000;
  return {
    state: { ...s, phase: "write", startedAt: ctx.now, endsAt },
    effects: [...cancel.map((id) => ({ type: "cancelTimer" as const, id })), { type: "timer", id: wId(s.round), endsAt }],
  };
}

/** Réponse tirée dans le pool : jamais la même (à la casse près) que celle de l'adversaire. */
function computerAnswer(s: UywState, d: UywDuel, random: () => number): string {
  const taken = Object.values(d.answers).map(sameKey);
  const own = s.pools[d.prompt] ?? s.pool;
  const free = own.filter((x) => !taken.includes(sameKey(x)));
  const from = free.length > 0 ? free : own;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))]!;
}

function finish(s: UywState, cancel: string[]): { state: UywState; effects: Effect[] } {
  return { state: { ...s, phase: "done", finished: true, endsAt: 0 }, effects: cancel.map((id) => ({ type: "cancelTimer" as const, id })) };
}

function nextRound(s: UywState, ctx: Ctx, cancel: string[]): { state: UywState; effects: Effect[] } {
  if (s.round + 1 >= s.rounds) return finish(s, cancel);
  const o = openRound(s, ctx, s.round + 1);
  return { state: o.state, effects: [...cancel.map((id) => ({ type: "cancelTimer" as const, id })), ...o.effects] };
}

function openVote(s: UywState, ctx: Ctx, pos: number, cancel: string[]): { state: UywState; effects: Effect[] } {
  const endsAt = ctx.now + VOTE_MS;
  return {
    state: { ...s, phase: "vote", pos, startedAt: ctx.now, endsAt },
    effects: [...cancel.map((id) => ({ type: "cancelTimer" as const, id })), { type: "timer", id: vId(s.round, pos), endsAt }],
  };
}

function closeWrite(s0: UywState, ctx: Ctx): { state: UywState; effects: Effect[] } {
  // Temps écoulé : celui qui n'a rien écrit reçoit une réponse de l'ordinateur (plus aucun duel sauté).
  const s: UywState = { ...s0, duels: s0.duels.map((d) => {
    const answers = { ...d.answers }, generated = { ...d.generated };
    for (const a of d.authors) if (answers[a] === undefined) { answers[a] = computerAnswer(s0, { ...d, answers }, ctx.random); generated[a] = true; }
    return { ...d, answers, generated };
  }) };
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
  const raw: [number, number] = [pts(n0) + (bonus && n0 > 0 ? UNANIMITY_BONUS : 0), pts(n1) + (bonus && n1 > 0 ? UNANIMITY_BONUS : 0)];
  // Réponse de l'ordinateur : son « auteur » ne touche que la moitié ; ceux qui ont voté pour elle perdent la moitié d'une bonne réponse.
  const points: [number, number] = [0, 1].map((k) => Math.round(raw[k]! * (d.generated[d.authors[k]!] ? COMPUTER_SHARE : 1))) as [number, number];
  const penalty: Record<string, number> = {};
  for (const [voter, v] of Object.entries(d.votes)) if (d.generated[d.authors[v]!]) penalty[voter] = COMPUTER_VOTE_PENALTY;
  const total = { ...s.points };
  d.authors.forEach((a, k) => { total[a] = (total[a] ?? 0) + points[k]!; });
  for (const [voter, lost] of Object.entries(penalty)) total[voter] = Math.max(0, (total[voter] ?? 0) - lost);
  const duels = s.duels.map((x, i) => (i === idx ? { ...x, points, bonus, penalty } : x));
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
  if (s.phase === "intro") return [{ type: "timer", id: iId(s.round), endsAt: s.endsAt }];
  if (s.phase === "write") return [{ type: "timer", id: wId(s.round), endsAt: s.endsAt }];
  if (s.phase === "vote") return [{ type: "timer", id: vId(s.round, s.pos), endsAt: s.endsAt }];
  if (s.phase === "reveal") return [{ type: "timer", id: rId(s.round, s.pos), endsAt: s.endsAt }];
  return [];
};

export const uywGame: GameModule<UywConfig | undefined, UywState> = {
  id: "uyw",
  hostPlays: true,

  initialState(config, players: Player[], ctx) {
    const rounds = ROUND_CHOICES.includes(config?.rounds as 1) ? config!.rounds! : DEFAULT_ROUNDS;
    const writeSeconds = WRITE_CHOICES.includes(config?.writeSeconds as 45) ? config!.writeSeconds! : DEFAULT_WRITE_SECONDS;
    const custom = Array.isArray(config?.prompts) ? config!.prompts.filter((p) => typeof p === "string" && p.trim()) : [];
    const base: UywState = {
      phase: "write", rounds, round: 0, writeSeconds, bank: custom.length > 0 ? custom : PROMPTS, pool: Array.isArray(config?.pool) && config!.pool.length > 0 ? config!.pool : FALLBACK_POOL, pools: custom.length > 0 ? (config?.pools ?? {}) : POOLS, players: players.map((p) => p.playerId),
      used: [], duels: [], queue: [], pos: 0, rejected: {}, points: {}, startedAt: ctx.now, endsAt: 0, finished: false,
    };
    return openRound(base, ctx, 0).state;
  },

  start: (state) => timerFor(state),
  resume: (state) => timerFor(state),

  reduce(state, event, ctx) {
    if (state.finished) return { state, effects: [] };
    const none = { state, effects: [] as Effect[] };
    const pid = event.playerId;

    if (event.from === "timer") {
      if (state.phase === "intro" && event.name === iId(state.round)) return openWrite(state, ctx, []);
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

      if (event.name === "computer" && state.phase === "write") {
        const i = data.duel;
        if (typeof i !== "number" || !Number.isInteger(i)) return none;
        const d = state.duels[i];
        if (!d || !d.authors.includes(pid) || d.answers[pid] !== undefined) return none;
        const text = computerAnswer(state, d, ctx.random);
        const { [pid]: _gone, ...rejected } = state.rejected;
        const duels = state.duels.map((x, k) => (k === i ? { ...x, answers: { ...x.answers, [pid]: text }, generated: { ...x.generated, [pid]: true } } : x));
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
      const cancel = state.phase === "intro" ? [iId(state.round)] : state.phase === "write" ? [wId(state.round)] : state.phase === "vote" ? [vId(state.round, state.pos)] : state.phase === "reveal" ? [rId(state.round, state.pos)] : [];
      return finish(state, cancel);
    }
    if (event.name === "skip") {
      if (state.phase === "intro") return openWrite(state, ctx, [iId(state.round)]);
      if (state.phase === "write") return closeWrite(state, ctx);
      if (state.phase === "vote") return closeVote(state, ctx);
      if (state.phase === "reveal") return afterReveal(state, ctx);
    }
    return none;
  },

  view(state, role: Role, playerId?: string) {
    // L'hôte qui joue reçoit le rôle « host » : il doit voir ses amorces et pouvoir voter comme les autres.
    const playing = role !== "display" && !!playerId && state.players.includes(playerId);
    const base = {
      phase: state.phase, round: state.round, rounds: state.rounds, startedAt: state.startedAt, endsAt: state.endsAt,
      writeSeconds: state.writeSeconds, maxLen: MAX_ANSWER, totals: state.points, players: state.players,
    };
    const finishedIds = state.players.filter((p) => state.duels.filter((d) => d.authors.includes(p)).every((d) => d.answers[p] !== undefined));
    if (state.phase === "intro") return base; // aucune amorce avant la fin de l'annonce
    if (state.phase === "write") {
      const expected = state.duels.length * 2;
      const given = state.duels.reduce((n, d) => n + Object.keys(d.answers).length, 0);
      const common = { ...base, expected, given, doneIds: finishedIds };
      if (!playing) return common;
      // Un joueur ne voit que ses propres amorces et ses propres réponses.
      const tasks = state.duels.flatMap((d, i) => (d.authors.includes(playerId!) ? [{ duel: i, prompt: d.prompt, mine: d.answers[playerId] ?? null, generated: !!d.generated[playerId] }] : []));
      return { ...common, tasks, rejected: state.rejected[playerId!] ?? null };
    }
    if (state.phase === "vote" || state.phase === "reveal") {
      const idx = state.queue[state.pos]!;
      const d = state.duels[idx]!;
      const head = { ...base, pos: state.pos, count: state.queue.length, prompt: d.prompt, eligible: voters(state, d).length, voted: Object.keys(d.votes).length };
      if (state.phase === "vote") {
        // Réponses anonymes (A / B) : ni auteurs, ni votes de personne.
        const answers = d.authors.map((a) => d.answers[a]!);
        if (playing) return { ...head, answers, isAuthor: d.authors.includes(playerId!), iVoted: d.votes[playerId!] !== undefined, myChoice: d.votes[playerId!] ?? null };
        return { ...head, answers, votedIds: Object.keys(d.votes) };
      }
      const counts = [0, 1].map((k) => Object.values(d.votes).filter((v) => v === k).length);
      return {
        ...head, bonus: d.bonus,
        reveal: d.authors.map((a, k) => ({ playerId: a, text: d.answers[a]!, votes: counts[k]!, points: d.points[k]!, generated: !!d.generated[a] })),
        penalties: Object.entries(d.penalty).map(([playerId, points]) => ({ playerId, points: -points })),
      };
    }
    // Fin de partie : classement.
    const ranking = [...state.players].sort((a, b) => (state.points[b] ?? 0) - (state.points[a] ?? 0)).map((playerId) => ({ playerId, points: state.points[playerId] ?? 0 }));
    return { ...base, ranking };
  },

  isFinished: (s) => s.finished,
  scores: (s) => ({ ...s.points }),
};
