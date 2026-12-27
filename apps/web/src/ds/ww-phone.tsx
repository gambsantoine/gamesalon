import type { RoomView } from "@salon/core";
import type { WwView } from "@salon/game-werewolf";
import { ww } from "../ww/text";
import "./ww-phone.css";

/** Téléphone d'un joueur (ou hôte qui joue). Contenu provisoire : phase + données, à remplacer. */
export function WwPhone({ view, g }: { view: RoomView; g: WwView; big?: boolean; timerSlot?: HTMLElement | null }) {
  return (
    <div className="ww-phone">
      <h1 className="ds-t-title">{ww(`ww.phase.${g.phase}`)} · {view.code}</h1>
      <details><summary>Données</summary><pre>{JSON.stringify(g, null, 1)}</pre></details>
    </div>
  );
}
