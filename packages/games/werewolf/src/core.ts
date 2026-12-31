import type { Ctx, Effect, GameEvent, Player } from "@canape/core";
import { campOf, STEP_ROLES } from "./camps.js";
import { parseOptions } from "./compose.js";
import { roleDef, ROLES, STEP_END } from "./roles/index.js";
import {
  aliveIds, allPresentVoted, CHAT_GAP_MS, CHAT_KEEP, CHAT_MAX, CHAT_PER_NIGHT, DAWN_MS, DEAL_MS, EARLY_MIN, EARLY_SPAN, freshNight, SKIP_GRACE_MS, SLEEP_MS, isAlive, isAway, PACE, QUICK, REVEAL_MS,
  type Line, type Winner, type WwState,
} from "./state.js";
import { NIGHT_STEPS, REASON_MAX, VOTE_REASONS, type ChatChannel, type NightStep, type RoleId, type WwLogEntry, type WwOptions } from "./types.js";

const timerId = (seq: number) => `s${seq}`;
const pick = <T>(list: T[], ctx: Ctx): T => list[Math.min(list.length - 1, Math.floor(ctx.random() * list.length))]!;

function shuffle<T>(list: T[], random: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// ── Journal, narration, phases ───────────────────────────────────────────────
function log(d: WwState, kind: WwLogEntry["kind"], key: string, args?: Record<string, string>): void {
  d.log.push({ id: ++d.logId, key, ...(args ? { args } : {}), kind });
  if (d.log.length > 150) d.log.shift();
}
function say(d: WwState, key: string, args?: Record<string, string>): void {
  d.narration = { n: (d.narration?.n ?? 0) + 1, key, ...(args ? { args } : {}) };
}
function enter(d: WwState, ctx: Ctx, phase: WwState["phase"], ms: number): void {
  d.phase = phase; d.seq++; d.startedAt = ctx.now;
  d.endsAt = ms > 0 ? ctx.now + ms : 0; d.due = d.endsAt;
}

export const curStep = (d: WwState): NightStep | null => (d.phase === "night" ? NIGHT_STEPS[d.idx] ?? null : null);
/** Ce joueur doit-il jouer à l'étape en cours ? */
export function canActNow(d: WwState, pid: string): boolean {
  const def = roleDef(d.roles[pid]!);
  return !!def?.act && def.step === curStep(d) && isAlive(d, pid) && (def.canAct?.(d, pid) ?? true);
}
const actors = (d: WwState) => d.players.filter((p) => canActNow(d, p));
/** Acteurs attendus : un absent est passé comme à l'expiration du minuteur (la durée affichée ne change pas). */
const awaited = (d: WwState) => actors(d).filter((p) => !isAway(d, p));

// ── Création ─────────────────────────────────────────────────────────────────
export function newState(config: unknown, players: Player[], ctx: Ctx): WwState {
  const ids = players.map((p) => p.playerId);
  const options: WwOptions = parseOptions(config, ids.length);
  const cards = (Object.entries(options.composition) as [keyof WwOptions["composition"], number][]).flatMap(([r, k]) => Array<typeof r>(k).fill(r));
  const shuffled = shuffle(cards, ctx.random);
  const d: WwState = {
    options, players: ids, roles: Object.fromEntries(ids.map((p, i) => [p, shuffled[i]!])), dead: [], mayor: null, lovers: null,
    phase: "deal", day: 0, plan: NIGHT_STEPS.filter((st) => STEP_ROLES[st] === "always" || (STEP_ROLES[st] as RoleId[]).some((r) => options.composition[r])), idx: -1, seq: 0, startedAt: ctx.now, endsAt: 0, due: 0, minAt: 0, night: freshNight(), guardLast: null,
    potions: {}, infos: {}, ready: [], away: [], votes: {}, lastVotes: {}, candidates: [], powers: [], then: "day",
    chats: { wolves: [], dead: [] }, chatId: 0, chatAt: {}, chatCount: {},
    alias: Object.fromEntries(shuffle(ids, ctx.random).map((p, i) => [p, `anon${i + 1}`])),
    log: [], logId: 0, narration: null, winner: null, finished: false,
  };
  for (const p of ids) roleDef(d.roles[p]!)?.setup?.(d, p);
  enter(d, ctx, "deal", DEAL_MS);
  say(d, "ww.say.deal");
  return d;
}

// ── Nuit ─────────────────────────────────────────────────────────────────────
function startNight(d: WwState, ctx: Ctx): void {
  d.day++; d.idx = -1; d.night = freshNight();
  d.chats.wolves = []; d.chatCount = {}; d.votes = {};
  log(d, "phase", "ww.log.night", { n: String(d.day) });
  say(d, "ww.say.night");
  nextStep(d, ctx);
}

/** L'Héritier et Cupidon n'agissent que la première nuit : leur étape saute ensuite (règle connue, rien à cacher). */
const stepActive = (d: WwState, step: NightStep) => (step === "heir" || step === "cupid" ? d.day === 1 : true);
/** Une étape dont tous les détenteurs sont morts (rôles révélés à leur mort, donc rien à cacher) n'est pas jouée. Sans révélation, elle dure comme les autres. */
const stepHasLiving = (d: WwState, step: NightStep) => {
  const roles = STEP_ROLES[step];
  return !d.options.revealDead || roles === "always" || d.players.some((p) => isAlive(d, p) && roles.includes(d.roles[p]!));
};

/**
 * Anti-fuite : chaque étape dure `PACE.step`, que le rôle existe, soit mort ou n'ait plus rien à faire.
 * Elle finit plus tôt seulement quand tous ses acteurs ont joué, et jamais avant `minAt` (tiré au sort à chaque étape, même sans acteur) :
 * une étape sans acteur dure donc exactement comme une étape où tout le monde a joué vite.
 */
function nextStep(d: WwState, ctx: Ctx): void {
  do d.idx++; while (d.idx < NIGHT_STEPS.length && !(d.plan.includes(NIGHT_STEPS[d.idx]!) && stepActive(d, NIGHT_STEPS[d.idx]!) && stepHasLiving(d, NIGHT_STEPS[d.idx]!)));
  if (d.idx >= NIGHT_STEPS.length) return dawn(d, ctx);
  const ms = PACE[d.options.pace].step;
  enter(d, ctx, "night", ms);
  d.minAt = ctx.now + Math.floor(ms * (EARLY_MIN + EARLY_SPAN * ctx.random()));
  d.night.done = []; d.night.closing = false;
  say(d, `ww.say.wake.${NIGHT_STEPS[d.idx]!}`);
  d.due = awaited(d).length ? d.endsAt : d.minAt;
}

/** Annonce la fin du tour du rôle (« se rendort »), puis l'étape suivante démarre après SLEEP_MS. */
function closeStep(d: WwState, ctx: Ctx): void {
  d.night.closing = true;
  d.due = ctx.now + SLEEP_MS;
  say(d, `ww.say.sleep.${curStep(d)!}`);
}

function endStep(d: WwState, ctx: Ctx): void {
  STEP_END[curStep(d)!]?.(d, ctx);
  nextStep(d, ctx);
}

function afterAct(d: WwState, ctx: Ctx): void {
  if (!awaited(d).every((p) => d.night.done.includes(p))) return;
  if (ctx.now >= d.minAt) closeStep(d, ctx);
  else d.due = d.minAt;
}

function dawn(d: WwState, ctx: Ctx): void {
  enter(d, ctx, "dawn", DAWN_MS);
  d.then = "day";
  say(d, "ww.say.dawn");
  log(d, "phase", "ww.log.dawn", { n: String(d.day) });
  const dying: { who: string; cause: string }[] = [];
  for (const a of d.night.attacks) {
    if (dying.some((x) => x.who === a.who) || !isAlive(d, a.who)) continue;
    if (a.by === "wolves" && (d.night.saves.includes(a.who) || roleDef(d.roles[a.who]!)?.immuneToWolves?.(d, a.who))) continue;
    dying.push({ who: a.who, cause: a.by === "wolves" ? "wolves" : "poison" });
  }
  if (!dying.length) log(d, "info", "ww.log.noDeath");
  dieAll(d, dying);
  for (const a of d.night.announce) log(d, "info", a.key, a.args);
}

// ── Morts, pouvoirs ──────────────────────────────────────────────────────────
function dieAll(d: WwState, list: { who: string; cause: string }[]): void {
  const queue = [...list];
  while (queue.length) {
    const { who, cause } = queue.shift()!;
    if (!isAlive(d, who)) continue;
    d.dead.push(who);
    log(d, "death", "ww.log.death", { player: who, cause, ...(d.options.revealDead ? { role: d.roles[who]! } : {}) });
    if (d.mayor === who) { d.mayor = null; d.powers.push({ id: "mayor-successor", who }); }
    if (roleDef(d.roles[who]!)?.deathPower === "hunter") d.powers.push({ id: "hunter", who });
    if (d.lovers?.includes(who)) {
      const other = d.lovers.find((p) => p !== who)!;
      if (isAlive(d, other)) { log(d, "death", "ww.log.lovers", { a: who, b: other }); queue.push({ who: other, cause: "grief" }); }
    }
  }
}

/** Pouvoirs en attente, puis fin de partie éventuelle, puis suite (jour ou nuit). */
function settle(d: WwState, ctx: Ctx): void {
  while (d.powers.length && !aliveIds(d).length) d.powers.shift();
  const p = d.powers[0];
  if (p) {
    enter(d, ctx, "power", PACE[d.options.pace].power);
    say(d, p.id === "hunter" ? "ww.say.hunter" : "ww.say.mayorSuccessor");
    log(d, "info", p.id === "hunter" ? "ww.log.hunterDies" : "ww.log.mayorDies", { player: p.who });
    return;
  }
  const w = checkWinner(d);
  if (w !== undefined) return finish(d, ctx, w);
  if (d.then === "night") return startNight(d, ctx);
  d.day === 2 ? startMayor(d, ctx) : startDay(d, ctx);
}

function resolvePower(d: WwState, ctx: Ctx, target: string | null): void {
  const p = d.powers.shift()!;
  if (target) {
    if (p.id === "hunter") {
      log(d, "death", "ww.log.hunterShoots", { player: target });
      dieAll(d, [{ who: target, cause: "hunter" }]);
    } else {
      d.mayor = target;
      log(d, "mayor", "ww.log.mayor", { player: target });
    }
  }
  settle(d, ctx);
}

// ── Jour ─────────────────────────────────────────────────────────────────────
function startMayor(d: WwState, ctx: Ctx): void {
  enter(d, ctx, "mayor", PACE[d.options.pace].mayor);
  d.votes = {}; d.candidates = [];
  say(d, "ww.say.mayor");
  log(d, "mayor", "ww.log.mayorElection");
}

function closeMayor(d: WwState, ctx: Ctx): void {
  const tally: Record<string, number> = {};
  for (const [v, t] of Object.entries(d.votes)) if (isAlive(d, v) && d.candidates.includes(t)) tally[t] = (tally[t] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(tally));
  const tied = Object.keys(tally).filter((p) => tally[p] === max);
  if (tied.length) { d.mayor = pick(tied, ctx); log(d, "mayor", "ww.log.mayor", { player: d.mayor }); }
  else log(d, "mayor", "ww.log.noMayor");
  d.candidates = []; d.votes = {};
  startDay(d, ctx);
}

function startDay(d: WwState, ctx: Ctx): void {
  enter(d, ctx, "day", PACE[d.options.pace].day);
  say(d, "ww.say.day");
  log(d, "phase", "ww.log.day", { n: String(d.day) });
}

function startVote(d: WwState, ctx: Ctx): void {
  enter(d, ctx, "vote", PACE[d.options.pace].vote);
  d.votes = {};
  say(d, "ww.say.vote");
}

/** Plus de voix = exécuté. Égalité : le Maire tranche (sa voix compte comme les autres) ; sans Maire, personne ne meurt. */
function closeVote(d: WwState, ctx: Ctx): void {
  const tally: Record<string, number> = {};
  for (const [v, t] of Object.entries(d.votes)) if (isAlive(d, v) && isAlive(d, t)) tally[t] = (tally[t] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(tally));
  const tied = Object.keys(tally).filter((p) => tally[p] === max);
  let chosen: string | null = null;
  if (tied.length === 1) chosen = tied[0]!;
  else if (tied.length > 1 && d.mayor && isAlive(d, d.mayor)) {
    const mv = d.votes[d.mayor];
    chosen = mv && tied.includes(mv) ? mv : pick(tied, ctx);
  }
  enter(d, ctx, "reveal", REVEAL_MS);
  d.then = "night";
  d.lastVotes = d.votes;
  d.votes = {};
  if (chosen) {
    log(d, "vote", "ww.log.voteResult", { player: chosen, votes: String(max), ...(d.options.revealDead ? { role: d.roles[chosen]! } : {}) });
    dieAll(d, [{ who: chosen, cause: "vote" }]);
  } else log(d, "vote", tied.length ? "ww.log.voteTie" : "ww.log.voteNone");
}

// ── Fin ──────────────────────────────────────────────────────────────────────
/** undefined = la partie continue ; null = personne ne gagne (tous morts). */
function checkWinner(d: WwState): Winner | null | undefined {
  const al = aliveIds(d);
  if (!al.length) return null;
  const wolves = al.filter((p) => campOf(d.roles[p]!) === "wolves");
  const solos = al.filter((p) => campOf(d.roles[p]!) === "solo");
  for (const p of al) {
    const won = roleDef(d.roles[p]!)?.win?.(d);
    if (won) return won;
  }
  if (d.lovers && al.length === 2 && d.lovers.every((p) => al.includes(p)) && campOf(d.roles[d.lovers[0]]!) !== campOf(d.roles[d.lovers[1]]!)) return { camp: "lovers", players: [...d.lovers] };
  const ofCamp = (c: string) => d.players.filter((p) => campOf(d.roles[p]!) === c);
  if (!wolves.length && !solos.length) return { camp: "village", players: ofCamp("village") };
  if (!al.some((p) => campOf(d.roles[p]!) !== "wolves")) return { camp: "wolves", players: ofCamp("wolves") };
  return undefined;
}

function finish(d: WwState, ctx: Ctx, winner: Winner | null): void {
  enter(d, ctx, "done", 0);
  d.winner = winner; d.finished = true;
  log(d, "phase", "ww.log.end", { camp: winner?.camp ?? "none" });
  say(d, `ww.say.end.${winner?.camp ?? "none"}`);
}

// ── Chat ─────────────────────────────────────────────────────────────────────
export function cleanChat(raw: unknown, max = CHAT_MAX): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();
  return t || null;
}

export function canWrite(d: WwState, pid: string, ch: ChatChannel): boolean {
  if (!d.players.includes(pid)) return false;
  const alive = isAlive(d, pid);
  if (ch === "dead") return !alive;
  return alive && campOf(d.roles[pid]!) === "wolves" && curStep(d) === "wolves";
}

function chat(d: WwState, ctx: Ctx, pid: string, ch: unknown, text: string | null): boolean {
  if ((ch !== "wolves" && ch !== "dead") || !text || !canWrite(d, pid, ch)) return false;
  const last = d.chatAt[pid];
  if ((last !== undefined && ctx.now - last < CHAT_GAP_MS) || (d.chatCount[pid] ?? 0) >= CHAT_PER_NIGHT) return false;
  d.chats[ch].push({ id: ++d.chatId, from: pid, text, at: ctx.now });
  if (d.chats[ch].length > CHAT_KEEP) d.chats[ch].shift();
  d.chatAt[pid] = ctx.now; d.chatCount[pid] = (d.chatCount[pid] ?? 0) + 1;
  return true;
}

// ── Événements ───────────────────────────────────────────────────────────────
function advance(d: WwState, ctx: Ctx): void {
  switch (d.phase) {
    case "deal": return startNight(d, ctx);
    case "night": return d.night.closing ? endStep(d, ctx) : closeStep(d, ctx);
    case "dawn": case "reveal": return settle(d, ctx);
    case "mayor": return closeMayor(d, ctx);
    case "day": return startVote(d, ctx);
    case "vote": return closeVote(d, ctx);
    case "power": return resolvePower(d, ctx, null);
  }
}

/** Raison d'un vote : identifiant rapide (clé `ww.reason.*`) ou texte libre nettoyé. */
function parseReason(raw: unknown): Record<string, string> | null {
  if (typeof raw === "string" && (VOTE_REASONS as readonly string[]).includes(raw)) return { reasonKey: `ww.reason.${raw}` };
  const text = cleanChat(raw, REASON_MAX);
  return text ? { reason: text } : null;
}

/**
 * Vote du jour, public : changeable ou retirable (`target: null`) tant qu'il est ouvert.
 * La raison est obligatoire quand personne d'autre ne vote déjà pour cette cible ; le journal annonce chaque geste.
 */
function dayVote(d: WwState, ctx: Ctx, pid: string, t: unknown, rawReason: unknown): boolean {
  const prev = d.votes[pid];
  if (t === null) {
    if (prev === undefined) return false;
    delete d.votes[pid];
    log(d, "vote", "ww.log.voteWithdraw", { voter: pid, target: prev });
    return true;
  }
  if (typeof t !== "string" || t === pid || t === prev || !isAlive(d, t)) return false;
  const reason = parseReason(rawReason);
  if (!reason && !Object.entries(d.votes).some(([v, x]) => x === t && v !== pid)) return false;
  d.votes[pid] = t;
  log(d, "vote", prev === undefined ? "ww.log.vote" : "ww.log.voteChange", { voter: pid, target: t, ...(prev === undefined ? {} : { from: prev }), ...reason });
  if (allPresentVoted(d)) closeVote(d, ctx);
  return true;
}

const allReady = (d: WwState) => d.players.every((p) => d.ready.includes(p) || isAway(d, p));

/**
 * Événement serveur « presence » : met à jour les absents puis débloque ce qui n'attendait qu'eux.
 * Si tout le monde est absent (redémarrage, coupure réseau), on n'en tient pas compte.
 */
function presence(d: WwState, ctx: Ctx, data: unknown): boolean {
  const list = (data as { away?: unknown } | undefined)?.away;
  if (!Array.isArray(list)) return false;
  const away = d.players.filter((p) => list.includes(p));
  const next = away.length >= d.players.length ? [] : away;
  if (next.join() === (d.away ?? []).join()) return false;
  d.away = next;
  switch (d.phase) {
    case "deal": if (allReady(d)) startNight(d, ctx); break;
    case "night": {
      const all = awaited(d).every((p) => d.night.done.includes(p));
      if (d.night.closing) break;
      if (!all) d.due = d.endsAt;
      else if (ctx.now >= d.minAt) closeStep(d, ctx);
      else d.due = d.minAt;
      break;
    }
    case "vote": if (allPresentVoted(d)) closeVote(d, ctx); break;
    case "mayor": if (allPresentVoted(d)) closeMayor(d, ctx); break;
  }
  return true;
}

/** Applique un événement joueur sur le brouillon `d` ; false = rejeté. */
function playerEvent(d: WwState, ctx: Ctx, pid: string, name: string, data: Record<string, unknown> | undefined): boolean {
  if (!d.players.includes(pid)) return false;
  const alive = isAlive(d, pid);
  switch (name) {
    case "ready":
      if (d.phase !== "deal" || d.ready.includes(pid)) return false;
      d.ready.push(pid);
      if (allReady(d)) startNight(d, ctx);
      return true;
    case "act": {
      if (d.phase === "power") {
        const p = d.powers[0];
        if (!p || p.who !== pid || data?.id !== p.id) return false;
        const t = (data?.targets as unknown[] | undefined) ?? [];
        if (!Array.isArray(t) || t.length > 1 || (t[0] !== undefined && (typeof t[0] !== "string" || !isAlive(d, t[0])))) return false;
        resolvePower(d, ctx, (t[0] as string | undefined) ?? null);
        return true;
      }
      const step = curStep(d);
      const def = roleDef(d.roles[pid]!);
      if (!step || d.night.closing || !def?.act || data?.id !== step || !canActNow(d, pid) || (d.night.done.includes(pid) && !def.revote)) return false;
      if (!def.act(d, pid, data, ctx)) return false;
      if (!d.night.done.includes(pid)) d.night.done.push(pid);
      afterAct(d, ctx);
      return true;
    }
    case "skip": {
      // Passer son tour : même effet qu'une action « rien », sans cible. Quand tout le monde a joué, 2 s puis « se rendort ».
      if (d.phase !== "night" || d.night.closing || !canActNow(d, pid) || d.night.done.includes(pid)) return false;
      d.night.done.push(pid);
      if (awaited(d).every((p) => d.night.done.includes(p))) d.due = Math.min(d.endsAt || Infinity, Math.max(d.minAt, ctx.now + SKIP_GRACE_MS)); // jamais avant minAt : sinon « se rendort » trahit un rôle vivant
      return true;
    }
    case "run":
      if (d.phase !== "mayor" || !alive || d.candidates.includes(pid)) return false;
      d.candidates.push(pid);
      return true;
    case "vote": {
      const t = data?.target;
      if (!alive) return false;
      if (d.phase === "vote") return dayVote(d, ctx, pid, t, data?.reason);
      if (typeof t !== "string" || d.votes[pid] !== undefined) return false;
      if (d.phase === "mayor") {
        if (!d.candidates.includes(t)) return false;
        d.votes[pid] = t;
        if (allPresentVoted(d)) closeMayor(d, ctx);
        return true;
      }
      return false;
    }
    case "chat": return chat(d, ctx, pid, data?.channel, cleanChat(data?.text));
    case "quick": return chat(d, ctx, pid, data?.channel, typeof data?.id === "string" && QUICK.includes(data.id) ? data.id : null);
    default: return false;
  }
}

export const timerFor = (s: WwState): Effect[] => (s.due > 0 && !s.finished ? [{ type: "timer", id: timerId(s.seq), endsAt: s.due }] : []);

function effectsBetween(a: WwState, b: WwState): Effect[] {
  if (b.seq !== a.seq) return [...(a.due > 0 ? [{ type: "cancelTimer" as const, id: timerId(a.seq) }] : []), ...timerFor(b)];
  return b.due !== a.due ? timerFor(b) : [];
}

export function reduceEvent(s: WwState, event: GameEvent, ctx: Ctx): { state: WwState; effects: Effect[] } {
  const none = { state: s, effects: [] };
  if (s.finished) return none;
  const d = structuredClone(s);
  let ok = false;
  if (event.from === "timer") {
    if (event.name === "presence") ok = presence(d, ctx, event.data);
    else if ((ok = event.name === timerId(s.seq))) advance(d, ctx);
  } else if (event.from === "player") {
    ok = !!event.playerId && playerEvent(d, ctx, event.playerId, event.name, event.data as Record<string, unknown> | undefined);
  } else if (event.name === "skip") { advance(d, ctx); ok = true; }
  else if (event.name === "end") { finish(d, ctx, null); ok = true; }
  return ok ? { state: d, effects: effectsBetween(s, d) } : none;
}

export { ROLES };
export type { Line };
