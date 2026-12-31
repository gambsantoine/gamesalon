import { awayOf, presentDone, type Ctx, type Effect, type GameModule, type Player, type Role } from "@canape/core";
import kids from "../content/questions/kids.json";
import normal from "../content/questions/normal.json";
import spicy from "../content/questions/spicy.json";

export type WhoMode = "kids" | "normal" | "spicy";
export const MODES: WhoMode[] = ["kids", "normal", "spicy"];
/** Spicy : des catégories que les joueurs peuvent écarter (ex. pas de sexe devant la famille). */
export const SPICY_CATEGORIES: { id: string; label: string; emoji: string; questions: string[] }[] = spicy.categories;
export const CATEGORY_IDS: string[] = SPICY_CATEGORIES.map((c) => c.id);
export const QUESTIONS: Record<WhoMode, string[]> = { kids: kids.questions, normal: normal.questions, spicy: SPICY_CATEGORIES.flatMap((c) => c.questions) };
/** Questions proposées par les joueurs au lobby : taille et nombre maximum (aussi appliqués par le serveur). */
export const CUSTOM_MIN = 8, CUSTOM_MAX = 100;

/** Moins de 3 joueurs : « pas pour soi » force le vote, le jeu n'a pas de sens. */
export const MIN_PLAYERS = 3;
export const DEFAULT_VOTE_SECONDS = 20;
export const VOTE_CHOICES = [10, 20, 30, 0] as const; // 0 = sans limite
/** Affichage du Top 3 avant la question suivante (l'hôte peut passer avant). */
export const RESULTS_MS = 8000;

export interface WhoConfig {
  mode?: WhoMode;
  /** Durée du vote en secondes ; 0 = sans limite (l'hôte clôt à la main ou tout le monde a voté). */
  voteSeconds?: number;
  allowSkip?: boolean;
  /** Au résultat, tout le monde voit qui a voté pour qui (par défaut : anonyme). */
  publicVotes?: boolean;
  /** Spicy seulement : catégories gardées (toutes par défaut ; une liste vide ou inconnue = toutes). */
  categories?: string[];
  /** Questions écrites par les joueurs au lobby : posées en priorité, une question sur trois. */
  custom?: string[];
  /** Banque alternative (tests). */
  questions?: string[];
}

export interface WhoRank { rank: number; playerId: string; votes: number }

export interface WhoState {
  phase: "vote" | "results" | "done";
  mode: WhoMode;
  voteSeconds: number;
  allowSkip: boolean;
  publicVotes: boolean;
  bank: string[];
  /** Questions des joueurs pas encore posées. */
  custom: string[];
  players: string[];
  /** Joueurs absents (déconnectés) : ils ne retardent pas la fin anticipée d'une manche. */
  away?: string[];
  index: number;
  question: string;
  /** Questions déjà posées dans cette partie (pas de répétition tant qu'il en reste d'inédites). */
  used: string[];
  /** votant → candidat. Jamais envoyé à un client. */
  votes: Record<string, string>;
  /** Joueurs qui demandent à passer la question. */
  skips: string[];
  startedAt: number;
  /** 0 : pas de limite de temps. */
  endsAt: number;
  top: WhoRank[];
  finished: boolean;
}

const voteId = (n: number) => `v${n}`;
const resultsId = (n: number) => `r${n}`;

/** candidat → ceux qui ont voté pour lui. */
export function votersOf(votes: Record<string, string>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [voter, target] of Object.entries(votes)) (out[target] ??= []).push(voter);
  return out;
}

/** Classement « olympique » (1, 1, 3) limité aux rangs 1 à 3 : tous les ex æquo restent. */
export function topThree(votes: Record<string, string>): WhoRank[] {
  const count = new Map<string, number>();
  for (const target of Object.values(votes)) count.set(target, (count.get(target) ?? 0) + 1);
  const sorted = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const out: WhoRank[] = [];
  sorted.forEach(([playerId, n], i) => {
    const rank = i > 0 && sorted[i - 1]![1] === n ? out[i - 1]!.rank : i + 1;
    if (rank <= 3) out.push({ rank, playerId, votes: n });
  });
  return out;
}

/** Banque d'un mode : en Spicy, seulement les catégories choisies. */
export function bankFor(mode: WhoMode, categories?: string[]): string[] {
  if (mode !== "spicy") return QUESTIONS[mode];
  const keep = categories?.filter((c) => CATEGORY_IDS.includes(c));
  const chosen = keep && keep.length > 0 ? SPICY_CATEGORIES.filter((c) => keep.includes(c.id)) : SPICY_CATEGORIES;
  return chosen.flatMap((c) => c.questions);
}

/** Propres questions des joueurs : texte propre, sans doublon, longueur raisonnable, terminé par « ? ». */
export function cleanCustom(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== "string") continue;
    let t = raw.replace(/\s+/g, " ").trim();
    if (t.length < CUSTOM_MIN || t.length > CUSTOM_MAX) continue;
    if (!/[?？]$/.test(t)) t = `${t.replace(/[.!…]+$/, "")} ?`;
    if (!seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); }
  }
  return out;
}

function pick(bank: string[], used: string[], random: () => number): { question: string; used: string[] } {
  const fresh = bank.filter((q) => !used.includes(q));
  const pool = fresh.length > 0 ? fresh : bank; // banque épuisée : on recommence, sans répéter la dernière
  const last = used[used.length - 1];
  const choices = pool.length > 1 && fresh.length === 0 ? pool.filter((q) => q !== last) : pool;
  const question = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]!;
  return { question, used: fresh.length > 0 ? [...used, question] : [question] };
}

/** En Spicy, on peut aussi voter pour soi ; en Kids et Normal, seulement pour les autres. */
const selfVote = (s: WhoState) => s.mode === "spicy";

const voteTimer = (s: WhoState): Effect[] => (s.endsAt > 0 ? [{ type: "timer", id: voteId(s.index), endsAt: s.endsAt }] : []);

function openQuestion(s: WhoState, ctx: Ctx, index: number): { state: WhoState; effects: Effect[] } {
  // Une question sur trois vient des joueurs tant qu'il en reste : elles sont posées avant la fin de la partie.
  const fromPlayers = s.custom.length > 0 && index % 3 === 1;
  const own = fromPlayers ? s.custom[Math.min(s.custom.length - 1, Math.floor(ctx.random() * s.custom.length))]! : undefined;
  const picked = own !== undefined ? { question: own, used: s.used } : pick(s.bank, s.used, ctx.random);
  const { question, used } = picked;
  const next: WhoState = {
    ...s, custom: own !== undefined ? s.custom.filter((q) => q !== own) : s.custom,
    phase: "vote", index, question, used, votes: {}, skips: [], top: [], startedAt: ctx.now,
    endsAt: s.voteSeconds > 0 ? ctx.now + s.voteSeconds * 1000 : 0,
  };
  return { state: next, effects: voteTimer(next) };
}

/** Question suivante tout de suite : annule le minuteur en cours (`cancel`) et arme celui de la nouvelle question. */
function replace(s: WhoState, ctx: Ctx, cancel: string): { state: WhoState; effects: Effect[] } {
  const o = openQuestion(s, ctx, s.index + 1);
  return { state: o.state, effects: [{ type: "cancelTimer", id: cancel }, ...o.effects] };
}

function closeVote(s: WhoState, ctx: Ctx): { state: WhoState; effects: Effect[] } {
  const endsAt = ctx.now + RESULTS_MS;
  return {
    state: { ...s, phase: "results", top: topThree(s.votes), startedAt: ctx.now, endsAt },
    effects: [{ type: "cancelTimer", id: voteId(s.index) }, { type: "timer", id: resultsId(s.index), endsAt }],
  };
}

export const whoIsMostGame: GameModule<WhoConfig | undefined, WhoState> = {
  id: "whoismost",
  hostPlays: true,

  initialState(config, players: Player[], ctx) {
    const mode: WhoMode = config?.mode && MODES.includes(config.mode) ? config.mode : "normal";
    const bank = config?.questions?.length ? config.questions : bankFor(mode, config?.categories);
    const voteSeconds = config?.voteSeconds !== undefined && VOTE_CHOICES.includes(config.voteSeconds as 0) ? config.voteSeconds : DEFAULT_VOTE_SECONDS;
    const base: WhoState = {
      phase: "vote", mode, voteSeconds, allowSkip: config?.allowSkip !== false, publicVotes: config?.publicVotes === true, bank, custom: cleanCustom(config?.custom), players: players.map((p) => p.playerId),
      index: 0, question: "", used: [], votes: {}, skips: [], startedAt: ctx.now, endsAt: 0, top: [], finished: false,
    };
    return openQuestion(base, ctx, 0).state;
  },

  start: (state) => voteTimer(state),

  resume(state) {
    if (state.phase === "vote") return voteTimer(state);
    if (state.phase === "results") return [{ type: "timer", id: resultsId(state.index), endsAt: state.endsAt }];
    return [];
  },

  reduce(state, event, ctx) {
    if (state.finished) return { state, effects: [] };
    const none = { state, effects: [] as Effect[] };
    const i = state.index;
    const pid = event.playerId;

    if (event.from === "timer" && event.name === "presence") {
      const next = { ...state, away: awayOf(event.data) };
      return state.phase === "vote" && presentDone(next.players, next.away, (p) => next.votes[p] !== undefined) ? closeVote(next, ctx) : { state: next, effects: [] };
    }
    if (event.from === "timer") {
      if (event.name === voteId(i) && state.phase === "vote") return closeVote(state, ctx);
      if (event.name === resultsId(i) && state.phase === "results") return openQuestion(state, ctx, i + 1);
      return none;
    }

    if (event.from === "player") {
      if (state.phase !== "vote" || !pid || !state.players.includes(pid)) return none;
      if (event.name === "vote") {
        const target = (event.data as { target?: unknown } | undefined)?.target;
        if (typeof target !== "string" || !state.players.includes(target) || (target === pid && !selfVote(state)) || state.votes[pid] !== undefined) return none;
        const votes = { ...state.votes, [pid]: target };
        const next = { ...state, votes };
        return presentDone(state.players, state.away, (p) => votes[p] !== undefined) ? closeVote(next, ctx) : { state: next, effects: [] };
      }
      if (event.name === "skip" && state.allowSkip && !state.skips.includes(pid)) {
        const skips = [...state.skips, pid];
        // La majorité des joueurs veut passer : nouvelle question, sans résultats.
        if (skips.length * 2 > state.players.length) return replace(state, ctx, voteId(i));
        return { state: { ...state, skips }, effects: [] };
      }
      return none;
    }

    // Hôte
    if (event.name === "end") return { state: { ...state, phase: "done", finished: true, endsAt: 0 }, effects: [{ type: "cancelTimer", id: voteId(i) }, { type: "cancelTimer", id: resultsId(i) }] };
    if (event.name === "skip") {
      if (state.phase === "vote") return closeVote(state, ctx);
      if (state.phase === "results") return replace(state, ctx, resultsId(i));
    }
    if (event.name === "newquestion" && state.phase === "vote") return replace(state, ctx, voteId(i));
    return none;
  },

  view(state, role: Role, playerId?: string) {
    const base = {
      phase: state.phase, index: state.index, mode: state.mode, question: state.question,
      startedAt: state.startedAt, endsAt: state.endsAt, voteSeconds: state.voteSeconds,
      allowSkip: state.allowSkip, skips: state.skips.length, voted: Object.keys(state.votes).length, total: state.players.length,
      candidates: state.players, selfVote: selfVote(state),
      publicVotes: state.publicVotes,
      ...(state.phase === "results" ? { top: state.top } : {}),
      // Votes publics : seulement une fois le résultat affiché (jamais pendant le vote).
      ...(state.phase === "results" && state.publicVotes ? { voters: votersOf(state.votes) } : {}),
    };
    // L'hôte qui joue reçoit le rôle « host » : il vote comme les autres.
    if (role !== "display" && playerId && state.players.includes(playerId)) {
      // Chacun ne voit que son propre vote ; jamais celui des autres.
      return { ...base, iVoted: state.votes[playerId] !== undefined, myVote: state.votes[playerId] ?? null, iSkipped: state.skips.includes(playerId) };
    }
    // Écran principal et hôte : qui a voté (pas pour qui).
    return { ...base, votedIds: Object.keys(state.votes) };
  },

  isFinished: (s) => s.finished,
  scores: () => ({}),
};
