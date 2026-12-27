import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { t } from "../i18n";
import { Avatar } from "../avatar";
import { QuizView } from "./QuizView";
import { BlindTestView } from "./BlindTestView";
import { WhoIsMostView } from "./WhoIsMostView";
import { UywView } from "./UywView";
import { UndercoverView } from "./UndercoverView";

/** Vue du jeu `demo`. Chaque jeu futur fournira DisplayView / HostView / PlayerView. */
export function GameView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  if (view.game?.id === "quiz") return <QuizView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "blindtest") return <BlindTestView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "whoismost") return <WhoIsMostView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "undercover") return <UndercoverView view={view} big={big} timerSlot={timerSlot} />;
  if (view.game?.id === "uyw") return <UywView view={view} big={big} timerSlot={timerSlot} />;
  const g = view.game?.view as { round: number; rounds: number; buzzed: string | null; secret?: number; canBuzz?: boolean } | undefined;
  if (!g) return null;
  const name = (id: string | null) => view.players.find((p) => p.playerId === id)?.pseudo ?? "—";
  const role = view.you.role;
  return (
    <div className={`grid h-full w-full content-center text-center ${big ? "gap-[3vmin]" : "gap-4"}`}>
      <p className={big ? "text-[clamp(1.5rem,4vmin,3.5rem)] opacity-80" : "text-xl"}>Manche {g.round}/{g.rounds}</p>
      {g.secret !== undefined && <p className={big ? "text-[clamp(1rem,2.5vmin,2rem)] opacity-60" : "text-sm opacity-60"}>Réponse : {g.secret}</p>}
      <p className={`font-extrabold ${big ? "text-[clamp(2.5rem,10vmin,9rem)] leading-tight" : "text-3xl"}`}>{g.buzzed ? `${name(g.buzzed)} a buzzé` : "…"}</p>
      {role === "player" && (
        <button disabled={!g.canBuzz} onClick={() => conn.send({ t: "play.act", name: "buzz" })}
          className="h-40 rounded-[36px] bg-pink font-display text-4xl font-extrabold text-ink shadow-[0_6px_0_#B8326B] disabled:opacity-40">{t.buzz}</button>
      )}
      {role === "host" && (
        <div className="flex flex-wrap justify-center gap-3">
          <button onClick={() => conn.send({ t: "host.cmd", name: "validate" })} className="btn-lime px-5 py-3">{t.validate}</button>
          <button onClick={() => conn.send({ t: "host.cmd", name: "reject" })} className="btn-danger px-5 py-3">{t.reject}</button>
          <button onClick={() => conn.send({ t: "host.cmd", name: "skip" })} className="btn-ghost px-5 py-3">{t.skip}</button>
        </div>
      )}
    </div>
  );
}

export function Scoreboard({ view, big }: { view: RoomView; big?: boolean }) {
  const live = view.game?.scores ?? {};
  const total = (p: { playerId: string; score: number }) => p.score + (live[p.playerId] ?? 0);
  const sorted = [...view.players].sort((a, b) => total(b) - total(a));
  return (
    <ul className="grid gap-2">
      {sorted.map((p) => (
        <li key={p.playerId} className={`flex items-center justify-between rounded-full bg-card px-5 ${big ? "py-3 text-[clamp(1.1rem,2.6vmin,2rem)]" : "py-2"} ${p.present ? "" : "opacity-50"}`}>
          <span className="flex min-w-0 items-center gap-2 font-bold"><Avatar seed={p.avatar} size={big ? 44 : 28} /> {p.pseudo}{!p.present && ` (${t.absent})`}</span>
          <b className="font-display text-xl font-extrabold">{total(p)}</b>
        </li>
      ))}
    </ul>
  );
}
