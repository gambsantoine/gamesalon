import { awayOf, presentDone, type Ctx, type Effect, type GameModule, type Player, type Role } from "@canape/core";
import { THEMES } from "./themes.js";
import { clipWindow, MAX_SECONDS, MIN_SECONDS, type AudioSource, type BlindTheme, type Track } from "./types.js";

export * from "./types.js";
export { THEMES } from "./themes.js";

/** Une partie : 15 morceaux tirés au hasard dans le thème (ou dans le mélange). */
export const TRACKS_PER_GAME = 15;
export const MAX_POINTS = 1000;
export const SPEED_PENALTY = 500; // répondre à la dernière seconde fait perdre 500 points au plus : score entre 500 et 1000
/** « Écoute ! » : décompte avant le début du morceau (aucun son, aucun choix). */
export const INTRO_MS = 4000;
/** Entre deux morceaux : un seul court délai, sans récapitulatif ni décompte. */
export const NEXT_INTRO_MS = 0; // plus d'attente entre deux morceaux : le suivant démarre directement
/** Écran de résultat : 5 s au plus, puis le morceau suivant démarre tout de suite (l'hôte peut passer avant). */
export const REVEAL_MS = 5000;
/** Récapitulatif des vitesses affiché avant de passer au morceau suivant. */
export const SUMMARY_MS = 3000;
/** Durée de validité d'un jeton audio à partir de l'ouverture du morceau (les relais l'appliquent aussi). */
export const LOAD_MAX_MS = 40_000; // le son n'est toujours pas prêt : on lance quand même
export const AUDIO_TOKEN_TTL_MS = 15 * 60 * 1000;
export const TOKEN_LENGTH = 24;

export interface BlindConfig {
  /** Un thème, ou rien pour mélanger tous les thèmes. */
  themeId?: string;
  count?: number;
  /** Banque alternative (tests). */
  themes?: BlindTheme[];
  /**
   * Distanciel : chaque joueur est son propre écran principal, il reçoit donc aussi l'audio.
   * Réservé au serveur (il pose cette option selon le mode de la room ; le client ne peut pas la fournir).
   */
  selfPlay?: boolean;
  /** Aléa fort fourni par le serveur (≥ 24 caractères hexadécimaux par morceau) pour les jetons audio. */
  tokenSeed?: string;
  /** Passe tout de suite à la révélation dès qu'un joueur trouve le morceau (sinon : l'hôte passe à la main). L'hôte peut le changer en cours de partie. */
  autoSkip?: boolean;
  /** Le serveur signale quand chaque morceau est prêt (évènement `ready`) : le chrono ne démarre pas avant. Posé par le serveur seul. */
  waitAudio?: boolean;
}

interface Answer { choice: number; at: number }

export interface BlindState {
  themeId: string | null;
  selfPlay: boolean;
  tracks: Track[];
  /** Jeton opaque par morceau : la seule chose que le client voit de l'audio (`/api/audio/<jeton>`). */
  tokens: string[];
  index: number;
  /** intro : « Écoute ! » ; listen : audio + choix + chrono ; reveal : bonne réponse et votes ; summary : 3 s de vitesses ; done. */
  phase: "intro" | "listen" | "reveal" | "summary" | "done";
  duration: number;
  /** Ouverture du morceau (début de l'intro) : point de départ de l'expiration du jeton. */
  openedAt: number;
  startedAt: number;
  endsAt: number;
  players: string[];
  /** Joueurs absents (déconnectés) : ils ne retardent pas la fin anticipée d'une manche. */
  away?: string[];
  answers: Record<string, Answer>;
  result: { correct: Record<string, boolean>; gain: Record<string, number> } | null;
  totals: Record<string, number>;
  rights: Record<string, number>;
  /** Saut automatique dès que le morceau est trouvé (réglable par l'hôte pendant la partie). */
  autoSkip: boolean;
  /** Saut au refrain demandé par l'hôte : `n` compte les sauts, `pos` = position dans l'audio (s), `at` = instant du saut. */
  jump: { n: number; pos: number; at: number } | null;
  /** Morceaux sautés faute de source audio (indices). */
  skipped: number[];
  waitAudio: boolean;
  /** Morceaux dont le son est prêt côté serveur (indices). */
  ready: number[];
  finished: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const introId = (i: number) => `i${i}`;
const listenId = (i: number) => `l${i}`;
const summaryId = (i: number) => `s${i}`;
const revealId = (i: number) => `r${i}`;
const durationOf = (t: Track) => clamp(Math.floor(t.seconds), MIN_SECONDS, MAX_SECONDS) * 1000;

function shuffle<T>(arr: T[], random: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

function makeTokens(n: number, seed: string | undefined, random: () => number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const fromSeed = seed && /^[0-9a-f]+$/i.test(seed) && seed.length >= (i + 1) * TOKEN_LENGTH ? seed.slice(i * TOKEN_LENGTH, (i + 1) * TOKEN_LENGTH) : null;
    out.push(fromSeed ?? Array.from({ length: TOKEN_LENGTH }, () => Math.floor(random() * 16).toString(16)).join(""));
  }
  return out;
}

const loading = (s: BlindState) => s.waitAudio && !s.ready.includes(s.index);

function openTrack(state: BlindState, index: number, now: number, introMs = NEXT_INTRO_MS): BlindState {
  const t = state.tracks[index]!;
  const wait = loading({ ...state, index }) ? LOAD_MAX_MS : introMs;
  return { ...state, index, phase: "intro", duration: durationOf(t), openedAt: now, startedAt: now, endsAt: now + wait, answers: {}, result: null, jump: null };
}

function beginListening(state: BlindState, now: number): BlindState {
  return { ...state, phase: "listen", startedAt: now, endsAt: now + state.duration };
}

function reveal(state: BlindState, now: number): BlindState {
  const t = state.tracks[state.index]!;
  const correct: Record<string, boolean> = {};
  const gain: Record<string, number> = {};
  const totals = { ...state.totals };
  const rights = { ...state.rights };
  for (const id of state.players) {
    const a = state.answers[id];
    const ok = !!a && t.correct.includes(a.choice);
    correct[id] = ok;
    if (ok) rights[id] = (rights[id] ?? 0) + 1;
    const ratio = a ? clamp((a.at - state.startedAt) / state.duration, 0, 1) : 1;
    gain[id] = ok ? Math.round(MAX_POINTS - SPEED_PENALTY * ratio) : 0;
    totals[id] = (totals[id] ?? 0) + gain[id]!;
  }
  return { ...state, phase: "reveal", endsAt: now + REVEAL_MS, result: { correct, gain }, totals, rights };
}
/** Entrée en phase résultat : état + minuteur de 5 s (plus `extra`, les minuteurs à annuler). */
function toReveal(state: BlindState, now: number, extra: Effect[] = []): { state: BlindState; effects: Effect[] } {
  const next = reveal(state, now);
  return { state: next, effects: [...extra, { type: "timer", id: revealId(state.index), endsAt: next.endsAt }] };
}

const introEffects = (s: BlindState): Effect[] => [{ type: "timer", id: introId(s.index), endsAt: s.endsAt }];

/** Passe au morceau suivant, ou termine la partie. `extra` = minuteurs à annuler. */
function advance(state: BlindState, now: number, extra: Effect[]): { state: BlindState; effects: Effect[] } {
  if (state.index + 1 >= state.tracks.length) return { state: { ...state, phase: "done", finished: true }, effects: extra };
  // Son pas encore prêt : on patiente sur « Écoute ! » (le chrono ne tourne pas dans le vide).
  const opened = openTrack(state, state.index + 1, now);
  if (loading(opened)) return { state: opened, effects: [...extra, ...introEffects(opened)] };
  // Pas d'attente : on passe directement à l'écoute du morceau suivant.
  const next = beginListening(openTrack(state, state.index + 1, now), now);
  return { state: next, effects: [...extra, { type: "timer", id: listenId(next.index), endsAt: next.endsAt }] };
}

/** Cadrage de l'audio pour le serveur : jamais envoyé aux clients. */
export type AudioLookup =
  | { status: "ok"; index: number; source: AudioSource; title: string; artist: string; cover?: string }
  | { status: "expired" }
  | { status: "invalid" };

/**
 * Le jeton désigne-t-il le morceau en cours, pendant l'écoute ou juste après (révélation, récapitulatif) ?
 * Un jeton d'un morceau précédent ou trop ancien est « expired », tout autre est « invalid ».
 */
export function lookupAudioToken(state: BlindState, token: string, now: number, ttlMs = AUDIO_TOKEN_TTL_MS): AudioLookup {
  const i = state.tokens.indexOf(token);
  if (i < 0 || i > state.index) return { status: "invalid" };
  if (i < state.index || state.phase === "done" || now - state.openedAt > ttlMs) return { status: "expired" };
  if (state.phase === "intro") return { status: "invalid" }; // jamais avant le début de l'écoute
  const t = state.tracks[i]!;
  return { status: "ok", index: i, source: t.source, title: t.title, artist: t.artist, ...(t.cover ? { cover: t.cover } : {}) };
}

/** Morceaux à préparer côté serveur : le courant, puis les suivants. */
export function upcomingSources(state: BlindState, ahead = 2): { index: number; source: AudioSource; title: string; artist: string }[] {
  if (state.finished) return [];
  return state.tracks.slice(state.index, state.index + 1 + ahead).map((t, k) => ({ index: state.index + k, source: t.source, title: t.title, artist: t.artist }));
}

export const blindTestGame: GameModule<BlindConfig | undefined, BlindState> & { start(state: BlindState): Effect[] } = {
  id: "blindtest",

  initialState(config, players: Player[], ctx: Ctx) {
    const themes = config?.themes ?? THEMES;
    const theme = typeof config?.themeId === "string" ? themes.find((t) => t.id === config.themeId) : undefined;
    const pool = theme ? theme.tracks : themes.flatMap((t) => t.tracks);
    if (pool.length === 0) throw new Error("blindtest : aucun morceau disponible");
    const raw = typeof config?.count === "number" && Number.isFinite(config.count) ? config.count : TRACKS_PER_GAME;
    const count = clamp(Math.floor(raw), 1, pool.length);
    const tracks = shuffle(pool, ctx.random).slice(0, count);
    const seed = typeof config?.tokenSeed === "string" ? config.tokenSeed : undefined;
    const base: BlindState = {
      themeId: theme?.id ?? null, selfPlay: config?.selfPlay === true, tracks, tokens: makeTokens(tracks.length, seed, ctx.random),
      index: 0, phase: "intro", duration: durationOf(tracks[0]!), openedAt: ctx.now, startedAt: ctx.now, endsAt: ctx.now + INTRO_MS,
      players: players.map((p) => p.playerId), answers: {}, result: null,
      totals: Object.fromEntries(players.map((p) => [p.playerId, 0])),
      rights: Object.fromEntries(players.map((p) => [p.playerId, 0])), skipped: [], finished: false,
      autoSkip: config?.autoSkip === true, jump: null, waitAudio: config?.waitAudio === true, ready: [],
    };
    return openTrack(base, 0, ctx.now, INTRO_MS); // premier morceau : décompte « Écoute ! »
  },

  start: (state) => introEffects(state),

  resume(state) {
    if (state.phase === "intro") return introEffects(state);
    if (state.phase === "listen") return [{ type: "timer", id: listenId(state.index), endsAt: state.endsAt }];
    if (state.phase === "reveal") return [{ type: "timer", id: revealId(state.index), endsAt: state.endsAt }];
    if (state.phase === "summary") return [{ type: "timer", id: summaryId(state.index), endsAt: state.endsAt }];
    return [];
  },

  reduce(state, event, ctx) {
    if (state.finished) return { state, effects: [] };
    const t = state.tracks[state.index]!;
    const i = state.index;

    if (event.from === "timer" && event.name === "presence") {
      const next = { ...state, away: awayOf(event.data) };
      return state.phase === "listen" && presentDone(next.players, next.away, (p) => !!next.answers[p]) ? toReveal(next, ctx.now, [{ type: "cancelTimer", id: listenId(i) }]) : { state: next, effects: [] };
    }

    if (event.from === "player" && event.name === "answer" && state.phase === "listen" && event.playerId) {
      const id = event.playerId;
      if (!state.players.includes(id) || state.answers[id] || ctx.now > state.endsAt + 500) return { state, effects: [] };
      const raw = (event.data as { choices?: unknown; choice?: unknown } | undefined);
      const picked = Array.isArray(raw?.choices) && raw.choices.length === 1 ? raw.choices[0] : raw?.choice;
      if (typeof picked !== "number" || !Number.isInteger(picked) || picked < 0 || picked >= t.choices.length) return { state, effects: [] };
      const next = { ...state, answers: { ...state.answers, [id]: { choice: picked, at: ctx.now } } };
      // Tout le monde a répondu, ou (saut automatique) quelqu'un a trouvé le morceau : résultat tout de suite.
      if (presentDone(state.players, state.away, (p) => !!next.answers[p]) || (state.autoSkip && t.correct.includes(picked))) return toReveal(next, ctx.now, [{ type: "cancelTimer", id: listenId(i) }]);
      return { state: next, effects: [] };
    }

    // Le serveur a préparé le son d'un morceau (courant ou à venir). Jamais accepté d'un client.
    if (event.from === "timer" && event.name === "ready") {
      const k = (event.data as { index?: unknown } | undefined)?.index;
      if (typeof k !== "number" || state.ready.includes(k)) return { state, effects: [] };
      const marked = { ...state, ready: [...state.ready, k] };
      if (k !== i || state.phase !== "intro" || !loading(state)) return { state: marked, effects: [] };
      // Le premier morceau garde au moins le décompte « Écoute ! » ; les suivants démarrent aussitôt.
      const startAt = i === 0 ? state.openedAt + INTRO_MS : ctx.now;
      if (startAt > ctx.now) {
        const waiting = { ...marked, endsAt: startAt };
        return { state: waiting, effects: introEffects(waiting) };
      }
      const next = beginListening(marked, ctx.now);
      return { state: next, effects: [{ type: "cancelTimer", id: introId(i) }, { type: "timer", id: listenId(i), endsAt: next.endsAt }] };
    }

    // « Écoute ! » terminé : l'audio démarre, les choix apparaissent, le chrono du morceau court.
    if (event.from === "timer" && event.name === introId(i) && state.phase === "intro") {
      const next = beginListening(state, ctx.now);
      return { state: next, effects: [{ type: "timer", id: listenId(i), endsAt: next.endsAt }] };
    }
    if (event.from === "host" && event.name === "skip" && state.phase === "intro") {
      const next = beginListening(state, ctx.now);
      return { state: next, effects: [{ type: "cancelTimer", id: introId(i) }, { type: "timer", id: listenId(i), endsAt: next.endsAt }] };
    }
    // Réglages de l'hôte en cours de partie : saut automatique oui/non, saut au refrain du morceau en cours.
    if (event.from === "host" && event.name === "autoskip") {
      const on = (event.data as { on?: unknown } | undefined)?.on;
      return { state: { ...state, autoSkip: typeof on === "boolean" ? on : !state.autoSkip }, effects: [] };
    }
    if (event.from === "host" && event.name === "chorus" && state.phase === "listen" && t.chorus !== undefined)
      return { state: { ...state, jump: { n: (state.jump?.n ?? 0) + 1, pos: t.chorus, at: ctx.now } }, effects: [] };
    if (event.from === "timer" && event.name === listenId(i) && state.phase === "listen") return toReveal(state, ctx.now);
    if (event.from === "host" && event.name === "skip" && state.phase === "listen")
      return toReveal(state, ctx.now, [{ type: "cancelTimer", id: listenId(i) }]);

    // Fin du résultat (5 s) ou « Suivant » de l'hôte : morceau suivant, sans attente.
    if (state.phase === "reveal" && ((event.from === "timer" && event.name === revealId(i)) || (event.from === "host" && event.name === "next")))
      return advance(state, ctx.now, event.from === "host" ? [{ type: "cancelTimer", id: revealId(i) }] : []);
    if (event.from === "timer" && event.name === summaryId(i) && state.phase === "summary") return advance(state, ctx.now, []);
    // « Passer les résultats » : de la révélation ou du récapitulatif, directement au morceau suivant.
    if (event.from === "host" && event.name === "skip" && state.phase === "summary") return advance(state, ctx.now, [{ type: "cancelTimer", id: summaryId(i) }]);
    if (event.from === "host" && event.name === "skip" && state.phase === "reveal") return advance(state, ctx.now, [{ type: "cancelTimer", id: revealId(i) }]);

    // Source audio introuvable (relais serveur) : le morceau est sauté, sans point pour personne. Jamais accepté d'un client.
    if (event.from === "timer" && event.name === "unavailable" && (state.phase === "intro" || state.phase === "listen")
      && (event.data as { index?: unknown } | undefined)?.index === i) {
      const marked = { ...state, skipped: [...state.skipped, i] };
      return advance(marked, ctx.now, [{ type: "cancelTimer", id: introId(i) }, { type: "cancelTimer", id: listenId(i) }]);
    }
    return { state, effects: [] };
  },

  view(state, role: Role, playerId?: string) {
    const t = state.tracks[state.index]!;
    const intro = state.phase === "intro";
    const revealed = state.phase === "reveal" || state.phase === "summary" || state.phase === "done";
    const question = {
      id: t.id,
      text: t.question ?? (t.ask === "title" ? "Quel est ce morceau ?" : "Qui interprète ce morceau ?"),
      ask: t.ask,
      kind: t.ask === "artist" ? t.kind ?? "l’artiste" : "le titre",
      choices: intro ? [] : t.choices, choiceCount: t.choices.length, multiple: false,
      ...(revealed ? { correct: t.correct } : {}),
    };
    const counts = revealed ? t.choices.map((_, k) => Object.values(state.answers).filter((a) => a.choice === k).length) : undefined;
    const base = {
      index: state.index, total: state.tracks.length, phase: state.phase, seconds: state.duration / 1000, introMs: state.phase === "intro" ? state.endsAt - state.startedAt : INTRO_MS,
      startedAt: state.startedAt, endsAt: state.endsAt, summaryMs: SUMMARY_MS, revealMs: REVEAL_MS, question, themeId: state.themeId,
      answered: Object.keys(state.answers).length, players: state.players.length,
      totals: state.totals, rights: state.rights, finished: state.finished, skipped: state.skipped.length,
      autoSkip: state.autoSkip, hasChorus: t.chorus !== undefined, loading: intro && loading(state),
    };
    // Titre, artiste et pochette : seulement à la révélation. La pochette passe par le relais (jamais d'URL externe).
    const track = revealed ? {
      title: t.title, artist: t.artist,
      cover: t.cover?.startsWith("/") ? t.cover : t.cover || t.source.type === "itunes" || t.source.type === "youtube" ? `/api/audio/${state.tokens[state.index]}/cover` : null, // lien https, iTunes, miniature YouTube : via le relais
    } : undefined;
    // L'audio : écran principal seulement (ou chaque joueur en distanciel), à partir du début de l'écoute et jamais avant.
    const w = clipWindow(t);
    // Saut au refrain : l'audio repart de `pos` à l'instant `at`, et se prolonge pour couvrir le temps qui reste.
    const j = state.jump;
    const audio = state.phase === "listen" && (role === "display" || state.selfPlay)
      ? { audio: j
        ? { src: `/api/audio/${state.tokens[state.index]}`, start: j.pos, end: j.pos + Math.max(1, (state.endsAt - j.at) / 1000), at: j.at, jump: j.n }
        : { src: `/api/audio/${state.tokens[state.index]}`, start: w.start, end: w.end } } : {};
    const speeds = revealed ? state.players.map((id) => {
      const a = state.answers[id];
      return { playerId: id, ms: a ? Math.max(0, a.at - state.startedAt) : null, ok: state.result?.correct[id] ?? false, gain: state.result?.gain[id] ?? 0 };
    }).sort((x, y) => (x.ms ?? Infinity) - (y.ms ?? Infinity)) : undefined;
    const me = playerId && state.players.includes(playerId) ? {
      iAnswered: !!state.answers[playerId], myChoices: state.answers[playerId] ? [state.answers[playerId]!.choice] : [],
      ...(revealed && state.result ? { correct: state.result.correct[playerId] ?? false, gain: state.result.gain[playerId] ?? 0 } : {}),
    } : {};
    const shared = { ...base, ...audio, ...(track ? { track } : {}), ...me, ...(revealed ? { counts, speeds } : {}) };
    if (role === "player") return shared;
    return { ...shared, ...(revealed ? { gains: state.result?.gain } : {}), answeredIds: Object.keys(state.answers) };
  },

  isFinished: (s) => s.finished,
  scores: (s) => s.totals,
};
