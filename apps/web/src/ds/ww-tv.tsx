import type { RoomView } from "@salon/core";
import type { WwView } from "@salon/game-werewolf";
import { ww } from "../ww/text";
import "./ww-tv.css";

/** Écran partagé (télé, PC de l'hôte sans carte). Contenu provisoire : phase + données, à remplacer. */
export function WwTv({ view, g }: { view: RoomView; g: WwView; big?: boolean }) {
  return (
    <div className="ww-tv">
      <h1 className="ds-t-title">{ww(`ww.phase.${g.phase}`)} · {view.code}</h1>
      <details><summary>Données</summary><pre>{JSON.stringify(g, null, 1)}</pre></details>
    </div>
  );
}
