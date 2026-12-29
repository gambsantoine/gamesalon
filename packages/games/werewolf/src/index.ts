import type { Ctx, GameModule, Player } from "@canape/core";
import { MAX_PLAYERS, MIN_PLAYERS } from "./compose.js";
import { newState, reduceEvent, timerFor } from "./core.js";
import type { WwOptions } from "./types.js";
import { view } from "./view.js";
import type { WwState } from "./state.js";

export { MIN_PLAYERS, MAX_PLAYERS } from "./compose.js";
/** Points de salle : camp vainqueur, puis bonus de survie. */
export const POINTS_WIN = 100, POINTS_SURVIVOR = 50;

export const werewolfGame: GameModule<WwOptions, WwState> = {
  id: "werewolf",
  hostPlays: true,
  requiresDisplay: true,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  initialState: (config: WwOptions, players: Player[], ctx: Ctx) => newState(config, players, ctx),
  start: (s) => timerFor(s),
  resume: (s) => timerFor(s),
  reduce: reduceEvent,
  view,
  isFinished: (s) => s.finished,
  scores(s) {
    const out: Record<string, number> = {};
    if (!s.winner) return out;
    for (const p of s.players) {
      const pts = (s.winner.players.includes(p) ? POINTS_WIN : 0) + (s.dead.includes(p) ? 0 : POINTS_SURVIVOR);
      out[p] = pts;
    }
    return out;
  },
  winners: (s) => (s.winner ? s.players.filter((p) => s.winner!.players.includes(p)) : []),
};

export * from "./types.js";
export { suggestComposition, validateComposition, ROLE_LABELS } from "./compose.js";
export type { CompositionCheck, Composition } from "./compose.js";
export { ROLES, roleDef } from "./roles/index.js";
export { campOf, auraOf } from "./camps.js";
export type { WwState } from "./state.js";
