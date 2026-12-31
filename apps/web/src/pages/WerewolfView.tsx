import type { RoomView } from "@canape/core";
import type { WwView } from "@canape/game-werewolf";
import { WwPhone } from "../ds/ww-phone";
import { WwTv } from "../ds/ww-tv";
import { Button } from "../ds/index";
import { conn } from "../net";

/** Loup-Garou : télé (ou hôte sans carte) = village partagé ; joueur avec carte = son téléphone. */
export function WerewolfView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = view.game?.view as WwView | undefined;
  if (!g) return null;
  return view.you.role === "display" || !g.me ? <WwTv view={view} g={g} big={big} /> : <WwPhone view={view} g={g} big={big} timerSlot={timerSlot} />;
}

/** Passer l'étape en cours : un libellé par phase (le moteur sait quoi faire de `skip` à chaque phase). */
const SKIP_LABEL: Partial<Record<WwView["phase"], string>> = {
  deal: "Lancer la nuit", night: "Passer ce tour", dawn: "Continuer", reveal: "Continuer", mayor: "Clore l’élection", day: "Passer au vote", vote: "Clore le vote", power: "Passer",
};

/** Boutons de l'hôte pendant la partie de Loup-Garou : passer l'étape (tour de nuit, débat, vote…), terminer. */
export function WerewolfHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = view.game?.view as WwView | undefined;
  const label = g && SKIP_LABEL[g.phase];
  if (!g || !label) return null;
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  return (
    <>
      <Button onClick={cmd("skip")} style={order}>{label} ›</Button>
      <Button variant="ghost" onClick={cmd("end")} style={order}>Terminer la partie</Button>
    </>
  );
}
