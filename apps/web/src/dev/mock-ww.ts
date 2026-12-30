import type { GameEvent, PlayerInfo, RoomView } from "@canape/core";
import { ROLES, werewolfGame as g, type RoleId, type WwState, type WwView } from "@canape/game-werewolf";
import type { TextMode } from "./mock";

/**
 * Écrans simulés de Loup-Garou : chaque scénario joue le VRAI moteur (graine fixe, événements de test) puis prend `view(...)`,
 * donc le contrat testé est le contrat réel. Taille de la partie : paramètre `n` de l'URL (5 à 20, défaut 12).
 */
export type WwScenario =
  | "ww-deal" | "ww-night-wait" | "ww-night-cupid" | "ww-night-seer" | "ww-night-wolves" | "ww-night-witch" | "ww-night-guard" | "ww-night-littlegirl"
  | "ww-dawn" | "ww-dawn-hidden" | "ww-mayor" | "ww-day" | "ww-vote" | "ww-vote-reason" | "ww-hunter" | "ww-dead" | "ww-done";

export const WW_SCENARIOS: { id: WwScenario; label: string }[] = [
  { id: "ww-deal", label: "Loup-Garou · carte" }, { id: "ww-night-wait", label: "Loup-Garou · nuit (attente)" }, { id: "ww-night-cupid", label: "Loup-Garou · nuit Cupidon" },
  { id: "ww-night-seer", label: "Loup-Garou · nuit Voyante" }, { id: "ww-night-wolves", label: "Loup-Garou · nuit des loups (chat)" }, { id: "ww-night-witch", label: "Loup-Garou · nuit Sorcière" },
  { id: "ww-night-guard", label: "Loup-Garou · nuit Garde" }, { id: "ww-night-littlegirl", label: "Loup-Garou · nuit Petite Fille (chat anonyme)" },
  { id: "ww-dawn", label: "Loup-Garou · aube (2 morts)" }, { id: "ww-dawn-hidden", label: "Loup-Garou · aube (rôles cachés)" }, { id: "ww-mayor", label: "Loup-Garou · élection du Maire" },
  { id: "ww-day", label: "Loup-Garou · jour" }, { id: "ww-vote", label: "Loup-Garou · vote public" }, { id: "ww-vote-reason", label: "Loup-Garou · vote (raison obligatoire)" },
  { id: "ww-hunter", label: "Loup-Garou · pouvoir du Chasseur" }, { id: "ww-dead", label: "Loup-Garou · joueur mort" }, { id: "ww-done", label: "Loup-Garou · fin" },
];

export const wwGameId = (s: string): "werewolf" | null => (s.startsWith("ww-") && !s.startsWith("ww-pick-") ? "werewolf" : null);
/** Nombre de joueurs demandé (`?n=`), borné à 6-24. */
export const wwCount = (search = typeof location !== "undefined" ? location.search : ""): number => Math.min(24, Math.max(6, Number(new URLSearchParams(search).get("n")) || 12));

const SPECIALS: RoleId[] = ["seer", "witch", "hunter", "guard", "cupid", "little-girl", "red-hood"];
/** Distribution : loups d'abord, puis les rôles utiles ; `need` remplace un villageois s'il manque (6 joueurs). */
function cast(n: number, need: RoleId | null): RoleId[] {
  const w = Math.max(1, Math.round(n / 4));
  const list: RoleId[] = [...Array<RoleId>(w).fill("wolf"), ...SPECIALS.slice(0, Math.max(0, n - w - 1))];
  while (list.length < n) list.push("villager");
  if (need && !list.includes(need)) list[n - 1] = need;
  return list;
}

interface Args { scenario: WwScenario; role: string; players: PlayerInfo[]; r: () => number; now: number; mode: TextMode }
const NEED: Partial<Record<WwScenario, RoleId>> = { "ww-night-cupid": "cupid", "ww-night-guard": "guard", "ww-night-littlegirl": "little-girl" };
/** Scénario → rôle du joueur simulé (le reste est la vue de la télé). */
const ME: Record<WwScenario, RoleId> = {
  "ww-deal": "seer", "ww-night-wait": "villager", "ww-night-cupid": "cupid", "ww-night-seer": "seer", "ww-night-wolves": "wolf", "ww-night-witch": "witch", "ww-night-guard": "guard",
  "ww-night-littlegirl": "little-girl", "ww-dawn": "witch", "ww-dawn-hidden": "witch", "ww-mayor": "seer", "ww-day": "witch", "ww-vote": "witch", "ww-vote-reason": "witch",
  "ww-hunter": "hunter", "ww-dead": "villager", "ww-done": "witch",
};

export function buildWw(a: Args): { game: NonNullable<RoomView["game"]>; me: string; over: boolean } {
  const n = a.players.length, sc = a.scenario;
  let clk = a.now;
  const ctx = () => ({ now: clk, random: a.r });
  const roles = cast(n, NEED[sc] ?? null);
  const ids = a.players.map((p) => p.playerId).sort((x, y) => Number(x.slice(1)) - Number(y.slice(1)));
  const who = (r: RoleId, k = 0) => ids.filter((_, i) => roles[i] === r)[k]!;
  const wolves = ids.filter((_, i) => roles[i] === "wolf");
  const villagers = ids.filter((_, i) => roles[i] !== "wolf");
  const me = who(ME[sc]);
  const ev = (s: WwState, e: GameEvent) => g.reduce(s, e, ctx()).state;
  const as = (s: WwState, p: string, name: string, data?: unknown) => ev(s, { from: "player", playerId: p, name, data } as GameEvent);
  const skip = (s: WwState) => { clk += 1500; return ev(s, { from: "host", name: "skip" }); };
  const until = (s: WwState, f: (x: WwState) => boolean) => { let x = s; for (let i = 0; i < 400 && !f(x); i++) x = skip(x); return x; };
  const toStep = (s: WwState, st: string) => until(s, (x) => x.phase === "night" && x.idx >= 0 && stepName(x) === st);
  const stepName = (x: WwState) => ["heir", "cupid", "sick-rat", "tricky-dwarf", "guard", "seer", "pyromancer", "wolves", "witch", "white-wolf", "necromancer"][x.idx];
  const phase = (s: WwState, p: WwState["phase"]) => until(s, (x) => x.phase === p);
  const comp: Record<string, number> = {};
  for (const r of roles) comp[r] = (comp[r] ?? 0) + 1;
  const init = g.initialState({ composition: comp, revealDead: sc !== "ww-dawn-hidden" } as never, a.players.map((p) => ({ playerId: p.playerId, pseudo: p.pseudo, avatar: p.avatar })), ctx());
  let s: WwState = { ...init, roles: Object.fromEntries(ids.map((p, i) => [p, roles[i]!])), potions: {} };
  for (const p of s.players) ROLES[s.roles[p]!]?.setup?.(s, p);
  const ready = (x: WwState, except: string[] = []) => x.players.filter((p) => !except.includes(p)).reduce((y, p) => as(y, p, "ready"), x);
  const chat = (x: WwState, p: string, channel: string, text: string) => { clk += 2000; return as(x, p, "chat", { channel, text }); };
  const wolfChat = (x: WwState) => {
    const w1 = wolves[1] ?? wolves[0]!;
    const target = villagers[villagers.length - 1]!;
    x = as(x, w1, "act", { id: "wolves", targets: [target] });
    x = chat(x, w1, "wolves", "On prend " + (a.players.find((p) => p.playerId === target)?.pseudo ?? "lui") + " ?");
    return chat(x, wolves[0]!, "wolves", "D'accord, vite !");
  };
  /** Nuit 1 jouée : les loups dévorent le dernier villageois, la Sorcière empoisonne un autre joueur ; s'arrête à l'aube. */
  const night1 = (x: WwState, victim: string, poison: string | null) => {
    x = toStep(ready(x), "wolves");
    x = as(x, wolves[0]!, "act", { id: "wolves", targets: [victim] });
    x = toStep(x, "witch");
    if (poison) x = as(x, who("witch"), "act", { id: "witch", choice: "death", targets: [poison] });
    return phase(x, "dawn");
  };
  const victim = who("villager", 0) ?? villagers[villagers.length - 1]!;
  const poison = villagers.find((p) => p !== victim && p !== who("witch") && p !== who("hunter")) ?? null;
  const toDay = (x: WwState) => phase(night1(x, victim, poison), "day");
  const toMayor = (x: WwState) => {
    x = toDay(x); x = phase(x, "vote"); x = phase(x, "reveal"); x = phase(x, "night"); x = phase(x, "dawn");
    return phase(x, "mayor");
  };
  const alive = (x: WwState) => x.players.filter((p) => !x.dead.includes(p));
  const voteAs = (x: WwState, voter: string, target: string, reason?: string) => as(x, voter, "vote", { target, ...(reason ? { reason } : {}) });

  switch (sc) {
    case "ww-deal": s = ready(s, [me, ...ids.slice(-Math.floor(n / 3))]); break;
    case "ww-night-wait": s = toStep(ready(s), "guard"); break;
    case "ww-night-cupid": s = toStep(ready(s), "cupid"); break;
    case "ww-night-seer": s = toStep(ready(s), "seer"); break;
    case "ww-night-guard": s = toStep(ready(s), "guard"); break;
    case "ww-night-wolves": case "ww-night-littlegirl": s = wolfChat(toStep(ready(s), "wolves")); break;
    case "ww-night-witch": s = toStep(as(toStep(ready(s), "wolves"), wolves[0]!, "act", { id: "wolves", targets: [victim] }), "witch"); break;
    case "ww-dawn": case "ww-dawn-hidden": s = night1(s, victim, poison); break;
    case "ww-mayor": {
      s = toMayor(s);
      const al = alive(s).filter((p) => p !== me);
      for (const p of al.slice(0, 2)) s = as(s, p, "run");
      break;
    }
    case "ww-day": s = phase(toMayor(s), "day"); break;
    case "ww-vote": case "ww-vote-reason": {
      s = phase(toDay(s), "vote");
      if (sc === "ww-vote") {
        const al = alive(s).filter((p) => p !== me), A = al[0]!, B = al[1] ?? al[0]!;
        s = voteAs(s, al[2] ?? B, A, "suspect");
        s = voteAs(s, al[1] ?? A, A);
        s = voteAs(s, A, B, "Il m'a accusé sans preuve");
        if (al[3]) s = voteAs(s, al[3], A, "flip");
        if (al[4]) s = voteAs(s, al[4], B);
      }
      break;
    }
    case "ww-hunter": {
      s = toStep(ready(s), "wolves");
      s = as(s, wolves[0]!, "act", { id: "wolves", targets: [who("hunter")] });
      s = phase(phase(s, "dawn"), "power");
      break;
    }
    case "ww-dead": s = toDay(s); s = chat(s, victim, "dead", "Je suis mort trop tôt…"); s = chat(s, poison ?? victim, "dead", "Moi aussi !"); break;
    case "ww-done": {
      // Les loups sauf un sont tombés (raccourci de test) ; le dernier est voté par tous les autres.
      s = toDay(s);
      s = { ...s, dead: [...new Set([...s.dead, ...wolves.slice(1)])] };
      s = phase(s, "vote");
      const last = wolves[0]!;
      for (const p of alive(s).filter((x) => x !== last)) s = voteAs(s, p, last, "suspect");
      s = voteAs(s, last, alive(s).find((x) => x !== last)!, "accused");
      s = phase(s, "done");
      break;
    }
  }

  const playing = a.role !== "tv" && a.role !== "host";
  const v = (playing ? g.view(s, "player", me) : g.view(s, a.role === "tv" ? "display" : "host")) as WwView;
  // Les horloges du moteur sont celles du scénario : on recale la phase en cours sur « commencée il y a 5 s ».
  const d = a.now - 5000 - v.startedAt;
  const view: WwView = { ...v, startedAt: v.startedAt + d, endsAt: v.endsAt ? v.endsAt + d : 0 };
  return { game: { id: "werewolf", view, scores: {} }, me, over: s.phase === "done" };
}
