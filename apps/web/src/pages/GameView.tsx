import type { RoomView } from "@canape/core";
import { QuizView } from "./QuizView";
import { BlindTestView } from "./BlindTestView";
import { WhoIsMostView } from "./WhoIsMostView";
import { UywView } from "./UywView";
import { UndercoverView } from "./UndercoverView";
import { WerewolfView } from "./WerewolfView";

/** Aiguille vers la vue du jeu en cours. */
export function GameView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  if (view.game?.id === "quiz") return <QuizView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "blindtest") return <BlindTestView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "whoismost") return <WhoIsMostView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "undercover") return <UndercoverView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "uyw") return <UywView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "werewolf") return <WerewolfView view={view} big={big} timerSlot={timerSlot} />;
  return null;
}

