import type { GameEvent, PlayerInfo, RoomView } from "@canape/core";
import { ROLES, werewolfGame as g, type RoleId, type WwState, type WwView } from "@canape/game-werewolf";

/** Scénarios supplémentaires des téléphones de Loup-Garou, joués par le vrai moteur (mêmes principes que `mock-ww.ts`). */
export type WwPhoneScenario = "ww-mayor-run" | "ww-chat-lovers" | "ww-vote-mine" | "ww-night-wolves-pick";
export const WWP_SCENARIOS: { id: WwPhoneScenario; label: string }[] = [
  { id: "ww-mayor-run", label: "Loup-Garou · Maire (candidatures)" }, { id: "ww-chat-lovers", label: "Loup-Garou · chat des amoureux (nuit)" },
  { id: "ww-vote-mine", label: "Loup-Garou · vote (mon vote posé)" }, { id: "ww-night-wolves-pick", label: "Loup-Garou · loups (liste des cibles)" },
];
export const isWwPhone = (s: string): s is WwPhoneScenario => WWP_SCENARIOS.some((x) => x.id === s);

const STEPS = ["heir", "cupid", "sick-rat", "tricky-dwarf", "guard", "seer", "pyromancer", "wolves", "witch", "white-wolf", "necromancer"];

export function buildWwPhone(a: { scenario: WwPhoneScenario; players: PlayerInfo[]; r: () => number; now: number }): { game: NonNullable<RoomView["game"]>; me: string; over: boolean } {
  const n = a.players.length, sc = a.scenario;
  let clk = a.now;
  const ctx = () => ({ now: clk, random: a.r });
  const ids = a.players.map((p) => p.playerId).sort((x, y) => Number(x.slice(1)) - Number(y.slice(1)));
  const w = Math.max(1, Math.round(n / 4));
  const roles: RoleId[] = [...Array<RoleId>(w).fill("wolf"), "seer", "witch", "hunter", "guard", "cupid"];
  while (roles.length < n) roles.push("villager");
  roles.length = n;
  const who = (r: RoleId, k = 0) => ids.filter((_, i) => roles[i] === r)[k]!;
  const wolves = ids.filter((_, i) => roles[i] === "wolf");
  const me = sc === "ww-night-wolves-pick" ? wolves[0]! : sc === "ww-chat-lovers" ? who("villager", 0) : sc === "ww-vote-mine" ? who("villager", 0) : who("guard");
  const ev = (s: WwState, e: GameEvent) => g.reduce(s, e, ctx()).state;
  const as = (s: WwState, p: string, name: string, data?: unknown) => ev(s, { from: "player", playerId: p, name, data } as GameEvent);
  const skip = (s: WwState) => { clk += 1500; return ev(s, { from: "host", name: "skip" }); };
  const until = (s: WwState, f: (x: WwState) => boolean) => { let x = s; for (let i = 0; i < 400 && !f(x); i++) x = skip(x); return x; };
  const toStep = (s: WwState, st: string) => until(s, (x) => x.phase === "night" && x.idx >= 0 && STEPS[x.idx] === st);
  const comp: Record<string, number> = {};
  for (const r of roles) comp[r] = (comp[r] ?? 0) + 1;
  const init = g.initialState({ composition: comp, revealDead: true } as never, a.players.map((p) => ({ playerId: p.playerId, pseudo: p.pseudo, avatar: p.avatar })), ctx());
  let s: WwState = { ...init, roles: Object.fromEntries(ids.map((p, i) => [p, roles[i]!])), potions: {} };
  for (const p of s.players) ROLES[s.roles[p]!]?.setup?.(s, p);
  s = s.players.reduce((y, p) => as(y, p, "ready"), s);
  const alive = (x: WwState) => x.players.filter((p) => !x.dead.includes(p));
  const chat = (x: WwState, p: string, channel: string, text: string) => { clk += 2000; return as(x, p, "chat", { channel, text }); };

  if (sc === "ww-night-wolves-pick") s = toStep(s, "wolves");
  if (sc === "ww-chat-lovers") {
    const mate = who("villager", 1) ?? who("guard");
    s = as(toStep(s, "cupid"), who("cupid"), "act", { id: "cupid", targets: [me, mate] });
    s = toStep(s, "wolves");
    s = chat(s, mate, "lovers", "Je pense que " + (a.players.find((p) => p.playerId === wolves[0])?.pseudo ?? "lui") + " est un loup.");
    s = chat(s, me, "lovers", "Pareil. On vote pour lui ?");
  }
  if (sc === "ww-mayor-run") {
    s = until(s, (x) => x.phase === "mayor");
    for (const p of alive(s).filter((x) => x !== me).slice(0, 2)) s = as(s, p, "run");
  }
  if (sc === "ww-vote-mine") {
    s = until(s, (x) => x.phase === "vote");
    const al = alive(s).filter((p) => p !== me);
    s = as(s, al[1] ?? al[0]!, "vote", { target: al[0], reason: "suspect" });
    s = as(s, al[2] ?? al[0]!, "vote", { target: al[0] });
    s = as(s, al[3] ?? al[0]!, "vote", { target: al[1] });
    s = as(s, me, "vote", { target: al[0] });
  }
  const v = g.view(s, "player", me) as WwView;
  const d = a.now - 5000 - v.startedAt;
  return { game: { id: "werewolf", view: { ...v, startedAt: v.startedAt + d, endsAt: v.endsAt ? v.endsAt + d : 0 }, scores: {} }, me, over: s.phase === "done" };
}
