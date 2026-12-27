import type { GameModule, Player } from "../index.js";

export interface FakeState {
  players: string[];
  scores: Record<string, number>;
  /** Réservé à l'hôte et à la TV tant que le tour n'est pas révélé. */
  secret: number;
  buzzed: string | null;
  round: number;
  rounds: number;
  finished: boolean;
}

/** Jeu factice pour les tests (hors API publique) : un buzz par manche, vue différente selon le rôle. */
export const fakeGame: GameModule<{ rounds?: number } | undefined, FakeState> = {
  id: "fake",
  initialState(config, players: Player[], ctx) {
    return {
      players: players.map((p) => p.playerId),
      scores: Object.fromEntries(players.map((p) => [p.playerId, 0])),
      secret: Math.floor(ctx.random() * 100), buzzed: null, round: 1,
      rounds: config?.rounds ?? 3, finished: false,
    };
  },
  reduce(state, event, ctx) {
    if (state.finished) return { state, effects: [] };
    if (event.from === "player" && event.name === "buzz" && event.playerId && state.buzzed === null)
      return { state: { ...state, buzzed: event.playerId }, effects: [{ type: "sound", name: "buzz" }] };
    if (event.from === "host" && event.name === "validate" && state.buzzed) {
      const scores = { ...state.scores, [state.buzzed]: (state.scores[state.buzzed] ?? 0) + 1 };
      return next({ ...state, scores }, ctx.random);
    }
    if (event.from === "host" && event.name === "reject" && state.buzzed) return { state: { ...state, buzzed: null }, effects: [] };
    if (event.from === "host" && event.name === "skip") return next(state, ctx.random);
    return { state, effects: [] };
  },
  view(state, role, playerId) {
    const common = { round: state.round, rounds: state.rounds, buzzed: state.buzzed, scores: state.scores, finished: state.finished };
    if (role === "player") return { ...common, canBuzz: !!playerId && state.buzzed === null && !state.finished };
    return { ...common, secret: state.secret };
  },
  isFinished: (s) => s.finished,
  scores: (s) => s.scores,
};

function next(state: FakeState, random: () => number) {
  const done = state.round >= state.rounds;
  return {
    state: { ...state, buzzed: null, round: done ? state.round : state.round + 1, secret: Math.floor(random() * 100), finished: done },
    effects: [],
  };
}
