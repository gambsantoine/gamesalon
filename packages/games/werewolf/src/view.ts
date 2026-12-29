import type { Role } from "@canape/core";
import { campOf } from "./camps.js";
import { canWrite, curStep } from "./core.js";
import { roleDef } from "./roles/index.js";
import { aliveIds, isAlive, isAway, QUICK, type WwState } from "./state.js";
import type { RoleId, WwChat, WwMe, WwPrompt, WwPublic, WwSeat, WwView } from "./types.js";

/** Vue publique : télé, hôte sans carte, base de toutes les vues. Aucun secret (rôles des vivants, actions de nuit) ; le vote du jour y est public. */
export function publicView(s: WwState): WwPublic {
  const over = s.phase === "done";
  const showDead = s.options.revealDead || over;
  const seats: WwSeat[] = s.players.map((p) => ({
    playerId: p, alive: isAlive(s, p), mayor: s.mayor === p, ...(isAway(s, p) ? { away: true } : {}),
    ...(over || (showDead && !isAlive(s, p)) ? { role: s.roles[p]! } : {}),
  }));
  // Rôles encore en jeu : si les rôles des morts restent cachés, la liste ne bouge pas (sinon elle les trahirait).
  const remaining = { ...s.options.composition };
  if (showDead) for (const p of s.dead) remaining[s.roles[p]!] = (remaining[s.roles[p]!] ?? 1) - 1;
  const voting = s.phase === "vote" || s.phase === "mayor";
  const dayVotes = s.phase === "vote" ? s.votes : s.phase === "reveal" || (s.phase === "power" && s.then === "night") ? s.lastVotes : null;
  let votes: Record<string, string[]> | undefined;
  if (dayVotes) { votes = {}; for (const [v, t] of Object.entries(dayVotes)) (votes[t] ??= []).push(v); }
  const { revealDead, pace, voice, music } = s.options;
  return {
    phase: s.phase, day: s.day, step: curStep(s), nightPlan: s.plan, startedAt: s.startedAt, endsAt: s.endsAt, seats, log: s.log, narration: s.narration,
    composition: s.options.composition, remaining, ...(votes ? { votes } : {}),
    progress: s.phase === "deal" ? { done: s.ready.length, total: s.players.length } : voting ? { done: Object.keys(s.votes).length, total: aliveIds(s).length } : null,
    ...(s.phase === "mayor" ? { candidates: s.candidates } : {}),
    options: { revealDead, pace, voice, music },
    ...(over ? { winner: s.winner ?? undefined, finalRoles: s.roles } : {}),
  };
}

function promptOf(s: WwState, pid: string): WwPrompt | null {
  const alive = isAlive(s, pid);
  switch (s.phase) {
    case "deal": return s.ready.includes(pid) ? null : { kind: "ready" };
    case "night": {
      const def = roleDef(s.roles[pid]!);
      const waiting = !s.night.done.includes(pid) || def?.revote;
      return alive && def?.prompt && def.step === curStep(s) && waiting && (def.canAct?.(s, pid) ?? true) ? def.prompt(s, pid) : null;
    }
    case "mayor": return alive && s.votes[pid] === undefined ? { kind: "mayor", candidates: s.candidates, running: s.candidates.includes(pid) } : null;
    case "vote": return alive ? { kind: "vote", candidates: aliveIds(s).filter((p) => p !== pid), ...(s.votes[pid] !== undefined ? { revote: true } : {}) } : null;
    case "power": return s.powers[0]?.who === pid ? { kind: "power", id: s.powers[0].id, candidates: aliveIds(s) } : null;
    default: return null;
  }
}

function chatsOf(s: WwState, pid: string, role: RoleId): WwMe["chats"] {
  const alive = isAlive(s, pid);
  const out: WwMe["chats"] = {};
  const mk = (ch: "wolves" | "lovers" | "dead", lines = s.chats[ch]): WwChat => ({ lines, quick: QUICK, canWrite: canWrite(s, pid, ch) });
  if (!alive) out.dead = mk("dead");
  if (s.phase === "night") {
    if (campOf(role) === "wolves") out.wolves = mk("wolves");
    else if (alive && roleDef(role)?.spiesWolves && curStep(s) === "wolves")
      out.wolves = { lines: s.chats.wolves.map((l) => ({ ...l, from: s.alias[l.from] ?? "anon" })), quick: [], canWrite: false };
    if (alive && s.lovers?.includes(pid)) out.lovers = mk("lovers");
  }
  return out;
}

/** Vue d'un joueur : la vue publique + sa carte. Un mort ne voit rien de secret sur les vivants. */
function meView(s: WwState, pid: string): WwMe {
  const role = s.roles[pid]!;
  const def = roleDef(role);
  const alive = isAlive(s, pid);
  const prompt = promptOf(s, pid);
  const wolf = campOf(role) === "wolves";
  const step = curStep(s);
  return {
    role, camp: campOf(role), alive,
    wake: prompt && (s.phase === "power" ? `${s.seq}:power` : s.phase === "night" && !s.night.done.includes(pid) ? `${s.day}:${step}` : null),
    prompt,
    info: alive ? s.infos[pid] ?? [] : [],
    marks: {
      wolves: wolf ? s.players.filter((p) => campOf(s.roles[p]!) === "wolves") : [],
      lovers: s.lovers && alive && (s.lovers.includes(pid) || def?.seesLovers) ? [...s.lovers] : [],
      infected: [],
    },
    chats: chatsOf(s, pid, role),
    ...(wolf && alive && step === "wolves" ? { wolfTargets: s.night.wolfVotes } : {}),
    iVoted: (s.phase === "vote" || s.phase === "mayor") && s.votes[pid] !== undefined,
  };
}

export function view(s: WwState, role: Role, playerId?: string): WwView {
  const base = publicView(s);
  return role !== "display" && playerId && s.players.includes(playerId) ? { ...base, me: meView(s, playerId) } : base;
}
