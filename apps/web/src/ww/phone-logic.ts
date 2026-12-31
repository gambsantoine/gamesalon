import { REASON_MAX, type ChatChannel, type VoteReason, type WwMe, type WwView } from "@canape/game-werewolf";

/** Écran du téléphone choisi par la vue seule (une fonction pure : testable sans écran). */
export type PhoneScreen = "none" | "done" | "deal" | "dealWait" | "pick" | "potions" | "guess" | "power" | "vote" | "mayor" | "chat" | "dead" | "night" | "dawn" | "day" | "reveal" | "wait";

/** Canaux de chat ouverts pour ce joueur, dans l'ordre d'affichage. */
export const channelsOf = (me: WwMe): ChatChannel[] => (["wolves", "dead"] as const).filter((c) => !!me.chats[c]);

export function screenOf(g: WwView): PhoneScreen {
  const me = g.me;
  if (!me) return "none";
  if (g.phase === "done") return "done";
  const p = me.prompt;
  if (p?.kind === "power") return "power"; // le Chasseur mort tire : son invite passe avant l'écran du mort
  if (!me.alive) return "dead";
  if (p) {
    // Les loups jouent leur cible dans le chat (marques de cible) ; les autres invites ont leur écran.
    if (p.kind === "pick" && p.id === "wolves") return "chat";
    return p.kind === "ready" ? "deal" : p.kind;
  }
  switch (g.phase) {
    case "deal": return "dealWait";
    case "night": return channelsOf(me).length ? "chat" : "night";
    case "dawn": return "dawn";
    case "day": return "day";
    case "reveal": return "reveal";
    default: return "wait"; // vote ou Maire déjà joué, pouvoir d'un autre
  }
}

/** Sélection de cibles : 1 = remplace, 2 = garde les deux dernières touchées ; retoucher une cible la retire. */
export function togglePick(sel: string[], id: string, count: 1 | 2): string[] {
  if (sel.includes(id)) return sel.filter((x) => x !== id);
  return count === 1 ? [id] : [...sel, id].slice(-count);
}
export const pickReady = (sel: string[], count: 1 | 2, optional: boolean) => sel.length === count || (optional && sel.length === 0);

/** Qui vote contre `target` en dehors de moi ? Vide = ma voix serait la première : raison obligatoire. */
export const needsReason = (votes: Record<string, string[]> | undefined, target: string, me: string) => !(votes?.[target] ?? []).some((v) => v !== me);
export const myVote = (votes: Record<string, string[]> | undefined, me: string): string | null => Object.entries(votes ?? {}).find(([, vs]) => vs.includes(me))?.[0] ?? null;

/** Raison à envoyer : le texte libre (nettoyé, 60 car.) l'emporte sur la raison rapide ; null = pas de raison. */
export function reasonOf(quick: VoteReason | null, text: string): string | null {
  const t = text.replace(/\s+/g, " ").trim().slice(0, REASON_MAX);
  return t || quick;
}
export const reasonOk = (required: boolean, reason: string | null) => !required || !!reason;

/** Événements envoyés au moteur (noms et données exacts de `docs/werewolf.md`). */
export const ev = {
  ready: () => ({ name: "ready" }),
  act: (id: string, targets: string[], choice?: string) => ({ name: "act", data: { id, targets, ...(choice ? { choice } : {}) } }),
  vote: (target: string | null, reason?: string | null) => ({ name: "vote", data: { target, ...(reason ? { reason } : {}) } }),
  run: () => ({ name: "run" }),
  skip: () => ({ name: "skip" }),
  chat: (channel: ChatChannel, text: string) => ({ name: "chat", data: { channel, text } }),
  quick: (channel: ChatChannel, id: string) => ({ name: "quick", data: { channel, id } }),
};

/** Entrées du journal à rappeler sur l'écran d'aube ou de résultat : celles qui suivent la dernière entrée de phase. */
export function recentLog<T extends { key: string; kind: string }>(log: T[], reveal: boolean): T[] {
  const i = log.map((l) => l.kind).lastIndexOf("phase");
  return log.slice(i + 1).filter((l) => (reveal ? /^ww\.log\.(voteResult|voteTie|voteNone|death|hunter|mayor)/.test(l.key) : ["death", "mayor", "info"].includes(l.kind)));
}

/** Délai avant la vibration « il te reste 5 s » : 0 si on est déjà dans les 5 dernières secondes, null si le temps est écoulé ou sans minuteur. */
export const lastCallDelay = (endsAt: number, now: number, lead = 5000): number | null =>
  endsAt > 0 && endsAt > now ? Math.max(0, endsAt - now - lead) : null;
