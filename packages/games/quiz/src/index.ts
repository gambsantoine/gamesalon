import { awayOf, presentDone, type Ctx, type Effect, type GameModule, type Player, type Role } from "@canape/core";
import { THEMES } from "./themes.js";
import type { Question, Theme } from "./types.js";

export * from "./types.js";
export { THEMES } from "./themes.js";

export const MIN_SECONDS = 5;
export const MAX_SECONDS = 30;
export const DEFAULT_SECONDS = 20;
/** Une partie : 15 questions tirées au hasard dans le thème (ou dans le mélange). */
export const QUESTIONS_PER_GAME = 15;
export const MAX_POINTS = 100;
/** Durée pendant laquelle seuls la question et son image sont affichées, avant les options et le chrono. */
export const INTRO_MS = 5000;
/** Récapitulatif (qui a répondu, à quelle vitesse) affiché avant de passer à la suite. */
export const SUMMARY_MS = 3000;
export const SPEED_PENALTY = 50; // un joueur qui répond à la dernière seconde perd 50 points au plus (une bonne réponse vaut de 50 à 100)
/** Phase résultat : la bonne réponse reste affichée 5 s, puis le récapitulatif démarre tout seul (l'hôte peut passer avant). */
export const REVEAL_MS = 5000;

export interface QuizConfig {
  /** Un thème, ou rien pour mélanger tous les thèmes. */
  themeId?: string;
  count?: number;
  seconds?: number;
  /** Banque alternative (tests, banque fournie). */
  themes?: Theme[];
}

/** Indices cochés (un seul pour une réponse unique) et instant de la réponse. */
interface Answer { choices: number[]; at: number }

export interface QuizState {
  themeId: string | null;
  seconds: number;
  questions: Question[];
  index: number;
  /** intro : question + image seules ; question : options + chrono ; reveal : bonne réponse et votes ; summary : 3 s de récapitulatif des vitesses, puis la suite. */
  phase: "intro" | "question" | "reveal" | "summary" | "done";
  /** Durée du chrono de la question en cours (ms), fixée par la question (JSON) ou, à défaut, par le réglage. */
  duration: number;
  startedAt: number;
  endsAt: number;
  players: string[];
  /** Joueurs absents (déconnectés) : ils ne retardent pas la fin anticipée d'une manche. */
  away?: string[];
  answers: Record<string, Answer>;
  /** Détail du dernier tour, rempli à la révélation. */
  result: { correct: Record<string, boolean>; gain: Record<string, number> } | null;
  totals: Record<string, number>;
  /** Nombre de questions entièrement réussies, par joueur. */
  rights: Record<string, number>;
  finished: boolean;
}

/**
 * Part de la question réussie, entre 0 et 1. Réponse unique : 0 ou 1.
 * Réponse multiple : (bons cochés − mauvais cochés) / nombre de bons, jamais sous 0 ; 1 = tout juste.
 */
export function success(q: Question, a: Answer | undefined): number {
  if (!a) return 0;
  const right = a.choices.filter((c) => q.correct.includes(c)).length;
  const wrong = a.choices.length - right;
  if (!q.multiple) return right === 1 && wrong === 0 ? 1 : 0;
  return Math.max(0, (right - wrong) / q.correct.length);
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const timerId = (i: number) => `q${i}`;
const introId = (i: number) => `i${i}`;
const summaryId = (i: number) => `s${i}`;
const revealId = (i: number) => `r${i}`;
/** Chrono d'une question : son champ `seconds` (JSON) sinon le réglage de la partie, toujours entre 5 et 30 s. */
const durationOf = (q: Question, fallback: number) => clamp(Math.floor(q.seconds ?? fallback), MIN_SECONDS, MAX_SECONDS) * 1000;

function shuffle<T>(arr: T[], random: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/** Ouvre une question : 5 s de lecture (question + image), puis les options apparaissent et le chrono démarre. */
function openQuestion(state: QuizState, index: number, now: number): QuizState {
  const q = state.questions[index]!;
  return { ...state, index, phase: "intro", duration: durationOf(q, state.seconds), startedAt: now, endsAt: now + INTRO_MS, answers: {}, result: null };
}

function beginTimer(state: QuizState, now: number): QuizState {
  return { ...state, phase: "question", startedAt: now, endsAt: now + state.duration };
}

function reveal(state: QuizState, now: number): QuizState {
  const q = state.questions[state.index]!;
  const correct: Record<string, boolean> = {};
  const gain: Record<string, number> = {};
  const totals = { ...state.totals };
  const rights = { ...state.rights };
  const span = state.duration;
  for (const id of state.players) {
    const a = state.answers[id];
    const part = success(q, a);
    const ok = part === 1;
    correct[id] = ok;
    if (ok) rights[id] = (rights[id] ?? 0) + 1;
    const ratio = a ? clamp((a.at - state.startedAt) / span, 0, 1) : 1;
    gain[id] = Math.round(part * (MAX_POINTS - SPEED_PENALTY * ratio));
    totals[id] = (totals[id] ?? 0) + gain[id]!;
  }
  return { ...state, phase: "reveal", endsAt: now + REVEAL_MS, result: { correct, gain }, totals, rights };
}
/** Entrée en phase résultat : état + minuteur de 5 s (plus `extra`, les minuteurs à annuler). */
function toReveal(state: QuizState, now: number, extra: Effect[] = []): { state: QuizState; effects: Effect[] } {
  const next = reveal(state, now);
  return { state: next, effects: [...extra, { type: "timer", id: revealId(state.index), endsAt: next.endsAt }] };
}

/** Minuteur de la phase de lecture ; celui du chrono est lancé quand elle se termine. */
function introEffects(state: QuizState): Effect[] {
  return [{ type: "timer", id: introId(state.index), endsAt: state.endsAt }];
}

export const quizGame: GameModule<QuizConfig | undefined, QuizState> & { start(state: QuizState): Effect[] } = {
  id: "quiz",

  initialState(config, players: Player[], ctx: Ctx) {
    const themes = config?.themes ?? THEMES;
    const theme = typeof config?.themeId === "string" ? themes.find((t) => t.id === config.themeId) : undefined;
    const pool = (theme ? theme.questions : themes.flatMap((t) => t.questions));
    if (pool.length === 0) throw new Error("quiz : aucune question disponible");
    // Réglages venus du client : toute valeur non numérique retombe sur le défaut.
    const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
    // Pas de réglage côté hôte : une partie fait 15 questions tirées au hasard (`count` reste possible pour les tests).
    const count = clamp(Math.floor(num(config?.count, QUESTIONS_PER_GAME)), 1, pool.length);
    const seconds = clamp(Math.floor(num(config?.seconds, DEFAULT_SECONDS)), MIN_SECONDS, MAX_SECONDS);
    const base: QuizState = {
      themeId: theme?.id ?? null, seconds, questions: shuffle(pool, ctx.random).slice(0, count), index: 0,
      phase: "intro", duration: seconds * 1000, startedAt: ctx.now, endsAt: ctx.now + INTRO_MS,
      players: players.map((p) => p.playerId), answers: {}, result: null,
      totals: Object.fromEntries(players.map((p) => [p.playerId, 0])),
      rights: Object.fromEntries(players.map((p) => [p.playerId, 0])), finished: false,
    };
    return openQuestion(base, 0, ctx.now);
  },

  /** La première question démarre dès le lancement : le noyau lance son minuteur. */
  start: (state) => introEffects(state),

  /** Redémarrage du serveur : on réarme le minuteur de la phase en cours (lecture ou chrono). */
  resume(state) {
    if (state.phase === "intro") return introEffects(state);
    if (state.phase === "question") return [{ type: "timer", id: timerId(state.index), endsAt: state.endsAt }];
    if (state.phase === "reveal") return [{ type: "timer", id: revealId(state.index), endsAt: state.endsAt }];
    if (state.phase === "summary") return [{ type: "timer", id: summaryId(state.index), endsAt: state.endsAt }];
    return [];
  },

  reduce(state, event, ctx) {
    if (state.finished) return { state, effects: [] };
    if (event.from === "timer" && event.name === "presence") {
      const next = { ...state, away: awayOf(event.data) };
      return state.phase === "question" && presentDone(next.players, next.away, (p) => !!next.answers[p]) ? toReveal(next, ctx.now, [{ type: "cancelTimer", id: timerId(state.index) }]) : { state: next, effects: [] };
    }
    const q = state.questions[state.index]!;

    if (event.from === "player" && event.name === "answer" && state.phase === "question" && event.playerId) {
      const id = event.playerId;
      if (!state.players.includes(id) || state.answers[id] || ctx.now > state.endsAt + 500) return { state, effects: [] };
      const raw = (event.data as { choices?: unknown } | undefined)?.choices;
      const picked = Array.isArray(raw) ? [...new Set(raw.filter((c): c is number => Number.isInteger(c) && c >= 0 && c < q.choices.length))] : [];
      if (picked.length === 0 || (!q.multiple && picked.length !== 1)) return { state, effects: [] };
      const a: Answer = { choices: picked, at: ctx.now };
      const next = { ...state, answers: { ...state.answers, [id]: a } };
      // Fin anticipée quand tous ont répondu (QZ-05).
      if (presentDone(state.players, state.away, (p) => !!next.answers[p])) return toReveal(next, ctx.now, [{ type: "cancelTimer", id: timerId(state.index) }]);
      return { state: next, effects: [] };
    }

    // Fin de la lecture : les options apparaissent et le chrono défini par la question démarre.
    if (event.from === "timer" && event.name === introId(state.index) && state.phase === "intro") {
      const next = beginTimer(state, ctx.now);
      return { state: next, effects: [{ type: "timer", id: timerId(state.index), endsAt: next.endsAt }] };
    }
    if (event.from === "host" && event.name === "skip" && state.phase === "intro") {
      const next = beginTimer(state, ctx.now);
      return { state: next, effects: [{ type: "cancelTimer", id: introId(state.index) }, { type: "timer", id: timerId(state.index), endsAt: next.endsAt }] };
    }

    if (event.from === "timer" && event.name === timerId(state.index) && state.phase === "question")
      return toReveal(state, ctx.now);

    if (event.from === "host" && event.name === "skip" && state.phase === "question")
      return toReveal(state, ctx.now, [{ type: "cancelTimer", id: timerId(state.index) }]);

    // « Suivant » : 3 s de récapitulatif des vitesses, puis la question suivante (ou la fin).
    // Fin du résultat (5 s écoulées) ou « Question suivante » de l'hôte : récapitulatif de 3 s.
    if (((event.from === "host" && event.name === "next") || (event.from === "timer" && event.name === revealId(state.index))) && state.phase === "reveal") {
      const next: QuizState = { ...state, phase: "summary", endsAt: ctx.now + SUMMARY_MS };
      const cancel: Effect[] = event.from === "host" ? [{ type: "cancelTimer", id: revealId(state.index) }] : [];
      return { state: next, effects: [...cancel, { type: "timer", id: summaryId(state.index), endsAt: next.endsAt }] };
    }
    const advance = (extra: Effect[]) => {
      if (state.index + 1 >= state.questions.length) return { state: { ...state, phase: "done" as const, finished: true }, effects: extra };
      const next = openQuestion(state, state.index + 1, ctx.now);
      return { state: next, effects: [...extra, ...introEffects(next)] };
    };
    if (event.from === "timer" && event.name === summaryId(state.index) && state.phase === "summary") return advance([]);
    // L'hôte peut sauter la partie résultats entre deux questions : bonne réponse / récapitulatif → question suivante tout de suite.
    if (event.from === "host" && event.name === "skip" && state.phase === "summary") return advance([{ type: "cancelTimer", id: summaryId(state.index) }]);
    if (event.from === "host" && event.name === "skip" && state.phase === "reveal") return advance([{ type: "cancelTimer", id: revealId(state.index) }]);
    return { state, effects: [] };
  },

  view(state, role: Role, playerId?: string) {
    const q = state.questions[state.index]!;
    const intro = state.phase === "intro";
    const revealed = state.phase === "reveal" || state.phase === "summary" || state.phase === "done";
    // Jamais les bonnes réponses avant la révélation, pour aucun rôle.
    const question = { id: q.id, text: q.text, image: q.image, choices: intro ? [] : q.choices, choiceCount: q.choices.length, multiple: !!q.multiple, ...(revealed ? { correct: q.correct, ...(q.explication ? { explication: q.explication } : {}) } : {}) };
    // Nombre de votants par option, uniquement à la révélation.
    const counts = revealed ? q.choices.map((_, i) => Object.values(state.answers).filter((a) => a.choices.includes(i)).length) : undefined;
    const base = {
      index: state.index, total: state.questions.length, phase: state.phase, seconds: state.duration / 1000, introMs: INTRO_MS,
      startedAt: state.startedAt, endsAt: state.endsAt, summaryMs: SUMMARY_MS, revealMs: REVEAL_MS, question, themeId: state.themeId,
      answered: Object.keys(state.answers).length, players: state.players.length,
      totals: state.totals, rights: state.rights, finished: state.finished,
    };
    // Vitesse de réponse (ms après l'apparition des options), des plus rapides aux non-répondants ; à la révélation seulement.
    const speeds = revealed ? state.players.map((id) => {
      const a = state.answers[id];
      return { playerId: id, ms: a ? Math.max(0, a.at - state.startedAt) : null, ok: state.result?.correct[id] ?? false, gain: state.result?.gain[id] ?? 0 };
    }).sort((x, y) => (x.ms ?? Infinity) - (y.ms ?? Infinity)) : undefined;
    const me = playerId && state.players.includes(playerId) ? {
      iAnswered: !!state.answers[playerId], myChoices: state.answers[playerId]?.choices ?? [],
      ...(revealed && state.result ? { correct: state.result.correct[playerId] ?? false, gain: state.result.gain[playerId] ?? 0 } : {}),
    } : {};
    if (role === "player") return { ...base, ...me, ...(revealed ? { counts, speeds } : {}) };
    // Écran principal et hôte : même projection, plus la liste de ceux qui ont répondu.
    // Un hôte qui joue aussi (mode TV) reçoit en plus ses propres réponses (`me`).
    return { ...base, ...me, ...(revealed ? { counts, speeds, gains: state.result?.gain } : {}), answeredIds: Object.keys(state.answers) };
  },

  isFinished: (s) => s.finished,
  scores: (s) => s.totals,
};
