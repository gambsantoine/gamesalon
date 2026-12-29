import { expect } from "vitest";
import type { Ctx, GameEvent, Player } from "@canape/core";
import { ROLES, werewolfGame as g } from "./index.js";
import type { WwState } from "./state.js";
import { NIGHT_STEPS, type NightStep, type RoleId, type WwView } from "./types.js";

// ── Outils ───────────────────────────────────────────────────────────────────
export const players = (n: number): Player[] => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, pseudo: `P${i}`, avatar: "av:1" }));
let now = 1000;
export const clock = () => now;
export const ctx = (): Ctx => ({ now, random: () => 0.37 });
/** Partie dont les rôles sont fixés : p0 = list[0], p1 = list[1]… */
export function make(list: RoleId[], opts: Record<string, unknown> = {}): WwState {
  const composition: Record<string, number> = {};
  for (const r of list) composition[r] = (composition[r] ?? 0) + 1;
  now = 1000;
  const s = g.initialState({ composition, ...opts } as never, players(list.length), ctx());
  const fixed: WwState = { ...s, roles: Object.fromEntries(list.map((r, i) => [`p${i}`, r])), potions: {} };
  for (const p of fixed.players) ROLES[fixed.roles[p]!]?.setup?.(fixed, p);
  return fixed;
}
export const as = (s: WwState, pid: string, name: string, data?: unknown) => g.reduce(s, { from: "player", playerId: pid, name, data } as GameEvent, ctx()).state;
export const host = (s: WwState, name: string) => g.reduce(s, { from: "host", name }, ctx()).state;
/** Laisse arriver l'échéance du minuteur en cours. */
export const fire = (s: WwState) => { now = Math.max(now, s.due); return g.reduce(s, { from: "timer", name: `s${s.seq}` }, ctx()).state; };
export const until = (s: WwState, pred: (s: WwState) => boolean) => { let x = s; for (let i = 0; i < 400 && !pred(x); i++) x = fire(x); expect(pred(x)).toBe(true); return x; };
export const step = (s: WwState): NightStep | null => (s.phase === "night" ? NIGHT_STEPS[s.idx]! : null);
export const toStep = (s: WwState, st: NightStep) => until(s, (x) => step(x) === st);
export const toPhase = (s: WwState, ph: WwState["phase"]) => until(s, (x) => x.phase === ph);
export const start = (s: WwState) => s.players.reduce((x, p) => as(x, p, "ready"), s);
/** Joue une nuit entière : `plays[étape]` agit au début de l'étape, puis le temps passe. */
export function night(s: WwState, plays: Partial<Record<NightStep, (s: WwState) => WwState>> = {}): WwState {
  let x = s.phase === "deal" ? start(s) : s;
  while (x.phase === "night") {
    const seq = x.seq;
    const play = plays[step(x)!];
    if (play) x = play(x);
    if (x.seq === seq) x = fire(x);
  }
  return x;
}
export const pv = (s: WwState, pid: string) => g.view(s, "player", pid) as WwView;
export const tv = (s: WwState) => g.view(s, "display") as WwView;
export const wolvesKill = (t: string) => (s: WwState) => as(s, "p0", "act", { id: "wolves", targets: [t] });
export const log = (s: WwState, key: string) => tv(s).log.filter((l) => l.key === key);
export const dead = (s: WwState) => s.dead;
export const vote = (s: WwState, who: string[], target: string) => who.reduce((x, p) => as(x, p, "vote", { target, reason: "suspect" }), s);

export const CAST: RoleId[] = ["wolf", "seer", "witch", "hunter", "guard", "cupid", "little-girl", "red-hood", "villager"]; // p0..p8

