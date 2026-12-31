import type { RoomView } from "@canape/core";
import { suggestComposition, type Composition } from "@canape/game-werewolf";
import { wwFlat, type WwView } from "../ds/ww-pick";

/** Écrans simulés de l'assistant de l'hôte de Loup-Garou (choix du jeu, cartes, erreurs, réglages, lancement). Taille : `?n=` (6 à 20). */
export type WwPickScenario = "ww-pick-game" | "ww-pick-cards" | "ww-pick-cards-error" | "ww-pick-settings" | "ww-pick-recap";
export const WWP_SCENARIOS: { id: WwPickScenario; label: string }[] = [
  { id: "ww-pick-game", label: "Loup-Garou · assistant : choix du jeu" }, { id: "ww-pick-cards", label: "Loup-Garou · assistant : cartes" },
  { id: "ww-pick-cards-error", label: "Loup-Garou · assistant : cartes (erreurs)" }, { id: "ww-pick-settings", label: "Loup-Garou · assistant : réglages" },
  { id: "ww-pick-recap", label: "Loup-Garou · assistant : lancement" },
];
export const isWwPick = (s: string): s is WwPickScenario => s.startsWith("ww-pick-");

/** `choosing` de la room : l'hôte est dans son assistant, la TV le recopie (n = joueurs, hôte compris). */
export function wwPickChoosing(s: WwPickScenario, n: number): NonNullable<RoomView["choosing"]> {
  let composition: Composition = suggestComposition(n);
  if (s === "ww-pick-cards-error") { const { seer: _s, ...rest } = composition; composition = { ...rest, "aura-seer": 1, "blue-hood": 1 }; }
  if (s === "ww-pick-settings") composition = { ...composition, wolf: Math.max(1, (composition.wolf ?? 1) - 1), "chatty-wolf": 1 }; // montre « Pénalité des leurres »
  const v: WwView = s === "ww-pick-settings" ? "settings" : s === "ww-pick-recap" ? "recap" : "cards";
  const opts = { composition, revealDead: true, pace: "normal" as const, voice: "long" as const, music: true, decoyPenalty: "block" as const };
  return s === "ww-pick-game" ? { step: "game", game: "werewolf" } : { step: s === "ww-pick-cards" || s === "ww-pick-cards-error" ? "theme" : "settings", game: "werewolf", theme: "", opts: wwFlat(opts, v) };
}
