import type { Ctx } from "@canape/core";
import type { Camp, NightStep, RoleId, WwPrompt } from "../types.js";
import type { Winner, WwState } from "../state.js";

/** Un rôle = un module. Tout est optionnel sauf l'identité : un villageois n'a rien d'autre à déclarer. */
export interface RoleDef {
  id: RoleId;
  camp: Camp;
  /** Variante de ce rôle de base. */
  variantOf?: RoleId;
  /** Étape de nuit où le rôle se réveille. */
  step?: NightStep;
  /** Peut changer son action tant que l'étape dure (loups). */
  revote?: boolean;
  /** Cartes à ajouter à la composition choisie (déjà présentes = rien à ajouter). */
  autoAdd?: (comp: Partial<Record<RoleId, number>>) => Partial<Record<RoleId, number>>;
  /** Initialise l'état propre au porteur (potions…). */
  setup?: (d: WwState, pid: string) => void;
  /** Le porteur a encore quelque chose à faire à son étape (sinon elle se joue comme une étape vide). */
  canAct?: (d: WwState, pid: string) => boolean;
  /** Fragment de vue privée : ce que le joueur doit faire maintenant. */
  prompt?: (d: WwState, pid: string) => WwPrompt | null;
  /** Applique l'action sur le brouillon `d` ; false = action invalide (rien n'est conservé). */
  act?: (d: WwState, pid: string, data: unknown, ctx: Ctx) => boolean;
  immuneToWolves?: (d: WwState, pid: string) => boolean;
  /** Pouvoir à la mort. */
  deathPower?: "hunter";
  /** Lit le chat des loups, anonymisé. */
  spiesWolves?: boolean;
  /** Connaît les amoureux sans l'être (Cupidon). */
  seesLovers?: boolean;
  /** Victoire solitaire : retourne le vainqueur si la condition est remplie. */
  win?: (d: WwState) => Winner | null;
}
