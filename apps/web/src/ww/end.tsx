import type { ReactNode } from "react";
import type { RoomView } from "@canape/core";
import type { WwView } from "@canape/game-werewolf";
import { ROLE_META } from "./roles";
import { ww } from "./text";

/** Fin de partie pour le classement commun (comme `undercoverEnd`) : camp vainqueur et rôle de chacun. */
export function werewolfEnd(view: RoomView): { headline: ReactNode; tags: Record<string, string> } | null {
  const g = view.game?.view as WwView | undefined;
  if (view.game?.id !== "werewolf" || !g?.finalRoles) return null;
  const camp = g.winner?.camp;
  const title = ww(`ww.say.end.${camp ?? "none"}`);
  const tags = Object.fromEntries(Object.entries(g.finalRoles).map(([id, r]) => [id, ROLE_META[r].name]));
  return { headline: <b className="ds-display" style={{ color: camp === "village" ? "var(--ds-lime)" : "var(--ds-pink-soft)" }}>{title}</b>, tags };
}
