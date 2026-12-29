import type { RoomView } from "@canape/core";
import type { WwView } from "@canape/game-werewolf";
import { WwPhone } from "../ds/ww-phone";
import { WwTv } from "../ds/ww-tv";

/** Loup-Garou : télé (ou hôte sans carte) = village partagé ; joueur avec carte = son téléphone. */
export function WerewolfView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = view.game?.view as WwView | undefined;
  if (!g) return null;
  return view.you.role === "display" || !g.me ? <WwTv view={view} g={g} big={big} /> : <WwPhone view={view} g={g} big={big} timerSlot={timerSlot} />;
}
