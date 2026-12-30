import type { RoleId, WwLogEntry, WwPhase, WwPublic } from "@canape/game-werewolf";
import { ww } from "./text";

/** Logique pure de la télé de Loup-Garou (placement, votants, morts de la nuit, sons) : testée dans `tv-logic.test.ts`. */

/** Rapport largeur/hauteur supposé de l'ovale à l'écran (sert à répartir les sièges à distances égales le long de la courbe). */
const RATIO = 1.8;
/** Position du siège i sur l'ovale, de -1 à 1 (0 = centre) : premier siège en haut, sens horaire, sièges espacés régulièrement le long de l'ovale (pas par angle : trop serrés sur les côtés). */
export function ovalPos(i: number, n: number): { x: number; y: number } {
  const steps = 720, top = -Math.PI / 2;
  const len = (t: number) => Math.hypot(RATIO * Math.sin(t), Math.cos(t));
  const cum = [0];
  for (let k = 1; k <= steps; k++) cum.push(cum[k - 1]! + len(top + (2 * Math.PI * (k - 0.5)) / steps) * ((2 * Math.PI) / steps));
  const want = (cum[steps]! * (((i % n) + n) % n)) / Math.max(1, n);
  let k = 0;
  while (k < steps - 1 && cum[k + 1]! < want) k++;
  const t = top + (2 * Math.PI * (k + (want - cum[k]!) / (cum[k + 1]! - cum[k]!))) / steps;
  return { x: Math.cos(t), y: Math.sin(t) };
}

/** Taille des sièges selon le nombre de joueurs (jamais de débordement de 6 à 20). */
export type SeatSize = "lg" | "md" | "sm" | "xs" | "xxs";
export const seatSize = (n: number): SeatSize => (n <= 8 ? "lg" : n <= 12 ? "md" : n <= 16 ? "sm" : n <= 20 ? "xs" : "xxs");

/** Pastilles de votants sous un joueur : 4 au plus jusqu'à 12 joueurs, 3 au-delà, puis « +N ». */
export function foldVoters(ids: string[], players: number): { shown: string[]; more: number } {
  const max = players <= 12 ? 4 : 3;
  return { shown: ids.slice(0, max), more: Math.max(0, ids.length - max) };
}

/** Joueurs en tête du vote (égalité : tous), vide s'il n'y a aucun vote. */
export function leaders(votes: Record<string, string[]> | undefined): string[] {
  const top = Math.max(0, ...Object.values(votes ?? {}).map((v) => v.length));
  return top ? Object.entries(votes!).filter(([, v]) => v.length === top).map(([id]) => id) : [];
}

/** Morts annoncés à l'aube : entrées « mort » du journal depuis la dernière aube. */
export function nightDeaths(log: WwLogEntry[]): { id: string; role?: RoleId }[] {
  const from = log.map((l) => l.key).lastIndexOf("ww.log.dawn");
  return log.slice(from + 1).filter((l) => l.kind === "death" && l.args?.player).map((l) => ({ id: l.args!.player!, ...(l.args!.role ? { role: l.args!.role as RoleId } : {}) }));
}

/** Ambiance sonore de fond : la nuit (et la distribution) sombre, le reste plus clair. */
export const ambienceOf = (phase: WwPhase): "night" | "day" => (phase === "night" || phase === "deal" ? "night" : "day");

export interface TvSnap { phase: WwPhase; step: string | null; deaths: number; votes: number }
export const snapOfWw = (g: Pick<WwPublic, "phase" | "step" | "log">): TvSnap => ({
  phase: g.phase, step: g.step, deaths: g.log.filter((l) => l.kind === "death").length, votes: g.log.filter((l) => l.kind === "vote").length,
});

export type WwSound = "night" | "howl" | "dawn" | "death" | "vote";
/** Effets à jouer entre deux états (jamais au premier rendu) : hurlement au réveil des loups, aube, mort, vote. */
export function wwCues(prev: TvSnap | null, next: TvSnap): WwSound[] {
  if (!prev) return [];
  const out: WwSound[] = [];
  if (next.phase === "night" && prev.phase !== "night") out.push("night");
  if (next.step === "wolves" && prev.step !== "wolves") out.push("howl");
  if (next.phase === "dawn" && prev.phase !== "dawn") out.push("dawn");
  if (next.deaths > prev.deaths) out.push("death");
  if (next.votes > prev.votes) out.push("vote");
  return out;
}

// ── Textes de l'écran (titre, phrase du centre, barre d'état) ───────────────

const voix = (n: number) => `${n} voix`;
type Names = (id: string) => string;

/** Repère de l'en-tête : « Jour 2 · Vote ». */
export function headTitle(g: Pick<WwPublic, "phase" | "day">): string {
  switch (g.phase) {
    case "night": return `Nuit ${g.day}`;
    case "day": return `Jour ${g.day} · Discussion`;
    case "vote": return `Jour ${g.day} · Vote`;
    case "reveal": return `Jour ${g.day} · Résultat du vote`;
    case "mayor": return `Jour ${g.day} · ${ww("ww.phase.mayor")}`;
    case "dawn": return `Aube · jour ${g.day}`;
    case "deal": return `Loup-Garou · Distribution`;
    default: return ww(`ww.phase.${g.phase}`);
  }
}

/** Phrase du narrateur (la même que celle que la voix prononce) ; à défaut, le nom de la phase. */
export const narrationText = (g: Pick<WwPublic, "narration" | "phase">, name: Names): string =>
  g.narration ? ww(g.narration.key, g.narration.args, name) : ww(`ww.phase.${g.phase}`);

const HINTS: Partial<Record<WwPhase, string>> = {
  day: "Qui est un loup ? Discutez à voix haute : le vote suit.",
  mayor: "Les candidats se présentent, puis chacun vote sur son téléphone.",
  vote: "Chaque vote est annoncé avec sa raison.",
};
export const hintText = (phase: WwPhase): string | undefined => HINTS[phase];

/** Barre d'état du bas. La nuit : l'étape seulement si le moteur la donne publiquement, sinon « La nuit… ». */
export function statusLine(g: WwPublic, name: Names): string {
  const alive = g.seats.filter((s) => s.alive).length;
  const tally = Object.entries(g.votes ?? {}).map(([id, v]) => ({ id, n: v.length })).sort((a, b) => b.n - a.n);
  switch (g.phase) {
    case "deal": return `${g.progress?.done ?? 0}/${g.progress?.total ?? g.seats.length} ont vu leur carte`;
    case "night": return g.step ? `${ww(`ww.step.${g.step}`)}…` : "La nuit…";
    case "dawn": return "Annonce des morts de la nuit";
    case "mayor": return `${g.candidates?.length ? `Candidats : ${g.candidates.map(name).join(", ")} · ` : ""}${g.progress?.done ?? 0}/${g.progress?.total ?? alive} ont voté`;
    case "day": return `Discussion en cours · ${alive} joueurs en vie`;
    case "vote": return `Vote en cours · ${g.progress?.done ?? 0}/${g.progress?.total ?? alive} ont voté${tally[0] ? ` · ${name(tally[0].id)} en tête (${voix(tally[0].n)})` : ""}`;
    case "reveal": return tally.length ? tally.slice(0, 3).map((t) => `${name(t.id)} : ${voix(t.n)}`).join(" · ") : "Aucun vote";
    case "power": return "Dernier souffle";
    default: return g.winner ? `Victoire : ${ww(`ww.win.${g.winner.camp}`)} · ${alive} survivants` : "Fin de la partie";
  }
}
