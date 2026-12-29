import type { RoomView } from "@canape/core";
import type { WwView } from "@canape/game-werewolf";
import type { WwScenario } from "./mock-ww";

/** Scénarios supplémentaires de la télé de Loup-Garou : une variante d'un scénario `ww-*` dont on ajuste la vue publique. */
export const WWTV_SCENARIOS = [{ id: "ww-tv-vote-many" as const, label: "Loup-Garou · télé : vote (beaucoup de votants)" }];
export type WwTvScenario = "ww-tv-vote-many";

export const isWwTv = (s: string): s is WwTvScenario => WWTV_SCENARIOS.some((x) => x.id === s);
/** Scénario de base joué par le moteur. */
export const wwTvBase = (_s: WwTvScenario): WwScenario => "ww-vote";

/** Retouche la vue publique : 9 votants contre le premier vivant, 3 contre le deuxième, le reste n'a pas voté. */
export function wwTvPatch(_s: WwTvScenario, game: NonNullable<RoomView["game"]>): NonNullable<RoomView["game"]> {
  const g = game.view as WwView;
  const alive = g.seats.filter((x) => x.alive).map((x) => x.playerId);
  const [a, b] = alive;
  if (!a || !b) return game;
  const rest = alive.slice(2);
  return { ...game, view: { ...g, votes: { [a]: rest.slice(0, 9).concat(b), [b]: rest.slice(9, 12) }, progress: { done: Math.min(rest.length, 13), total: alive.length } } };
}
