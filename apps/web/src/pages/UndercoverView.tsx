import { useEffect, useState } from "react";
import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { tx } from "../i18n";
import { Avatar } from "../avatar";
import { Timer } from "../Timer";
import { fz, u } from "../display";
import { Stage } from "../Stage";

/**
 * « Undercover » : un mot secret par joueur, indices à tour de rôle, discussion, vote d'élimination.
 * La TV n'affiche jamais un mot avant la révélation ; le serveur ne l'envoie d'ailleurs pas (voir `view` du moteur).
 */
type UcRole = "civil" | "undercover" | "white";
export interface UndercoverViewData {
  phase: "roles" | "clues" | "discussion" | "vote" | "reveal" | "guess" | "done";
  round: number; total: number; alive: string[]; order: string[]; speaker: string | null; turn: number;
  clues: Record<string, string>[]; readyCount: number; voted: number; candidates: string[] | null;
  startedAt: number; endsAt: number;
  eliminated: { playerId: string; role: UcRole; word: string | null } | null;
  tally?: Record<string, number>; guessing?: string;
  winner?: "civils" | "infiltres" | "white" | null; roles?: Record<string, UcRole>; words?: { civil: string; undercover: string };
  // joueur
  me?: { role: UcRole; word: string | null; alive: boolean }; iReady?: boolean; iVoted?: boolean; myTurn?: boolean; iGuess?: boolean;
  // écran principal
  readyIds?: string[]; votedIds?: string[];
}

const dataOf = (view: RoomView) => view.game?.view as UndercoverViewData | undefined;
const display: React.CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const player = (view: RoomView, id: string) => view.players.find((p) => p.playerId === id);
const roleName = (r: UcRole) => (r === "civil" ? tx.roleCivil : r === "undercover" ? tx.roleUndercover : tx.roleWhite);
const buzz = () => { try { navigator.vibrate?.(25); } catch { /* non supporté */ } };

/** Texte d'état (barre du bas de l'écran principal). */
export function undercoverStatus(view: RoomView): string | null {
  const g = dataOf(view);
  if (!g) return null;
  if (g.phase === "roles") return fill(tx.statusRoles, { n: g.readyCount, total: g.total });
  if (g.phase === "clues") return fill(tx.statusClues, { n: g.turn, total: g.order.length });
  if (g.phase === "vote") return fill(tx.statusVote, { n: g.voted, total: g.alive.length });
  return null;
}

const header = (g: UndercoverViewData) => `🕵️ ${tx.gameName} · ${fill(tx.round, { n: g.round + 1 })}`;

function PhaseTimer({ g, variant }: { g: UndercoverViewData; variant: "ring" | "bar" }) {
  if (g.endsAt <= 0) return null;
  return <Timer endsAt={g.endsAt} totalMs={Math.max(1, g.endsAt - g.startedAt)} active tone={g.phase === "clues" || g.phase === "vote" ? "active" : "passive"} variant={variant} />;
}

/** Les indices d'un joueur, tous tours confondus. */
const cluesOf = (g: UndercoverViewData, id: string) => g.clues.map((c) => c[id]).filter((c): c is string => !!c);

/** Rangée d'avatars ; `mark` colore ceux qui ont agi, `focus` agrandit le joueur en cours. */
function Roster({ view, ids, mark, focus, clues, g }: { view: RoomView; ids: string[]; mark?: Set<string>; focus?: string | null; clues?: boolean; g: UndercoverViewData }) {
  return (
    <ul className="m-0 flex list-none flex-wrap justify-center p-0" style={{ gap: u(22), maxWidth: "100%" }}>
      {ids.map((id) => {
        const p = player(view, id);
        if (!p) return null;
        const on = id === focus, done = mark?.has(id);
        return (
          <li key={id} style={{ display: "grid", justifyItems: "center", gap: u(6), opacity: mark && !done && !on ? .4 : 1, minWidth: u(110) }}>
            <span style={{ outline: on ? "4px solid #C6FF3D" : "none", borderRadius: "50%", transform: on ? "scale(1.25)" : "none", transition: "transform .2s" }}><Avatar seed={p.avatar} size={on ? 84 : 64} /></span>
            <span style={{ ...display, fontSize: fz(22), fontWeight: 700 }}>{p.pseudo}{done ? " ✓" : ""}</span>
            {clues && cluesOf(g, id).map((c, i) => <span key={i} style={{ background: "#2A2160", borderRadius: 999, padding: `${u(4)} ${u(14)}`, fontSize: fz(24), fontWeight: 700 }}>{c}</span>)}
          </li>
        );
      })}
    </ul>
  );
}

function RevealCard({ view, g, big }: { view: RoomView; g: UndercoverViewData; big?: boolean }) {
  const e = g.eliminated;
  if (!e) return null;
  const p = player(view, e.playerId);
  const fs = (n: number) => (big ? fz(n) : `${n / 2}px`);
  const votes = Object.entries(g.tally ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <div className="grid place-items-center gap-2 text-center">
      {p && <Avatar seed={p.avatar} size={big ? 110 : 72} />}
      <p style={{ ...display, margin: 0, fontSize: fs(44), fontWeight: 800 }}>{fill(tx.out, { name: p?.pseudo ?? "?" })}</p>
      <p style={{ ...display, margin: 0, fontSize: fs(40), fontWeight: 800, color: e.role === "civil" ? "#C6FF3D" : "#FF6B8B" }}>{fill(tx.wasRole, { role: roleName(e.role) })}</p>
      {e.word && <p style={{ margin: 0, fontSize: fs(28), color: "#C4BCEE" }}>{fill(tx.wordWas, { word: e.word })}</p>}
      <p style={{ margin: 0, fontSize: fs(22), color: "#C4BCEE" }}>
        {votes.map(([id, n]) => `${player(view, id)?.pseudo ?? "?"} : ${fill(tx.votesIn, { n })}`).join(" · ")}
      </p>
      {g.phase === "guess" && g.guessing && <p style={{ ...display, margin: 0, fontSize: fs(30), fontWeight: 700 }}>{fill(tx.guessing, { name: player(view, g.guessing)?.pseudo ?? "?" })}</p>}
    </div>
  );
}

function Done({ view, g, big }: { view: RoomView; g: UndercoverViewData; big?: boolean }) {
  const fs = (n: number) => (big ? fz(n) : `${n / 2}px`);
  const title = g.winner === "civils" ? tx.winCivils : g.winner === "infiltres" ? tx.winInf : g.winner === "white" ? tx.winWhite : tx.winNone;
  return (
    <div className="grid place-items-center gap-3 text-center">
      <h1 style={{ ...display, margin: 0, fontSize: fs(60), fontWeight: 800, color: g.winner === "civils" ? "#C6FF3D" : "#FF6B8B" }}>{title}</h1>
      {g.words && <p style={{ margin: 0, fontSize: fs(26), color: "#C4BCEE" }}>{fill(tx.words, { a: g.words.civil, b: g.words.undercover })}</p>}
      <ul className="m-0 flex list-none flex-wrap justify-center p-0" style={{ gap: u(20) }}>
        {view.players.filter((p) => g.roles?.[p.playerId]).map((p) => (
          <li key={p.playerId} style={{ display: "grid", justifyItems: "center", gap: u(4) }}>
            <Avatar seed={p.avatar} size={big ? 64 : 44} />
            <span style={{ ...display, fontSize: fs(22), fontWeight: 700 }}>{p.pseudo}</span>
            <span style={{ fontSize: fs(20), color: g.roles![p.playerId] === "civil" ? "#C6FF3D" : "#FF6B8B" }}>{roleName(g.roles![p.playerId]!)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Mot secret : visible seulement tant qu'on maintient le doigt dessus (personne ne le lit par-dessus l'épaule). */
function SecretWord({ g }: { g: UndercoverViewData }) {
  const [show, setShow] = useState(false);
  if (!g.me) return null;
  const hide = () => setShow(false);
  return (
    <button type="button" onPointerDown={() => setShow(true)} onPointerUp={hide} onPointerLeave={hide} onPointerCancel={hide} onContextMenu={(e) => e.preventDefault()}
      aria-label={tx.hold} className="w-full select-none rounded-[1.25rem] border-2 border-line2 bg-card p-4 text-center" style={{ touchAction: "none" }}>
      <span className="block text-sm font-bold text-soft">{show ? tx.yourWord : tx.hold}</span>
      <span className="block font-display text-3xl font-extrabold" style={{ minHeight: "2.5rem" }}>
        {show ? (g.me.word ?? tx.noWord) : "••••••"}
      </span>
      {show && !g.me.word && <span className="block text-sm text-soft">{tx.noWordSub}</span>}
    </button>
  );
}

function TextForm({ name, field, placeholder, max = 24 }: { name: string; field: string; placeholder: string; max?: number }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <p className="m-0 text-center font-bold text-lime" role="status">{tx.voted}</p>;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSent(true); buzz();
    conn.send({ t: "play.act", name, data: { [field]: text } });
  };
  return (
    <form onSubmit={submit} className="flex w-full gap-2">
      <input value={text} onChange={(e) => setText(e.target.value.slice(0, max))} placeholder={placeholder} aria-label={placeholder} autoFocus maxLength={max} autoCapitalize="none" autoComplete="off"
        className="min-w-0 flex-1 rounded-[1.1rem] border-2 border-line2 bg-card p-3 text-lg text-[#F6F3FF] outline-none focus:border-lime" />
      <button type="submit" disabled={!text.trim()} className="btn-lime min-h-12 px-5 py-2 text-lg">{tx.send}</button>
    </form>
  );
}

function PhoneUndercover({ view, g }: { view: RoomView; g: UndercoverViewData }) {
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [g.round, g.candidates?.length]);
  const me = view.you.playerId;
  const isPlayer = g.me !== undefined;
  const alive = g.me?.alive ?? false;
  const vote = (id: string) => { setPick(id); buzz(); conn.send({ t: "play.act", name: "vote", data: { target: id } }); };
  const candidates = (g.candidates ?? g.alive).filter((id) => id !== me);
  let body: React.ReactNode = null;
  if (g.phase === "roles") body = <>
    <h2 className="m-0 font-display text-2xl font-extrabold text-lime">{tx.look}</h2><p className="m-0 text-soft">{tx.lookSub}</p>
    {isPlayer && !g.iReady && <button type="button" className="btn-lime min-h-12 px-6 py-3 text-lg" onClick={() => conn.send({ t: "play.act", name: "ready" })}>{tx.seen}</button>}
    <p className="m-0 text-center font-bold text-soft">{fill(tx.seenWait, { n: g.readyCount, total: g.total })}</p>
  </>;
  else if (g.phase === "clues") body = g.myTurn
    ? <><h2 className="m-0 font-display text-2xl font-extrabold text-lime">{tx.yourTurn}</h2><p className="m-0 text-soft">{tx.yourTurnSub}</p><TextForm key={`${g.round}.${g.turn}`} name="clue" field="text" placeholder={tx.cluePlaceholder} /></>
    : <p className="m-0 text-center font-display text-xl font-extrabold">{g.speaker ? fill(tx.turnOf, { name: player(view, g.speaker)?.pseudo ?? "?" }) : ""}<span className="block text-sm font-normal text-soft">{tx.waitTurn}</span></p>;
  else if (g.phase === "discussion") body = <><h2 className="m-0 font-display text-2xl font-extrabold text-lime">{tx.discuss}</h2><p className="m-0 text-soft">{tx.discussSub}</p></>;
  else if (g.phase === "vote") body = !alive ? <p className="m-0 text-center text-soft">{tx.spectator}</p> : (g.iVoted || pick)
    ? <p className="m-0 text-center font-display text-2xl font-extrabold text-lime" role="status">{tx.voted}</p>
    : <>
      <h2 className="m-0 font-display text-2xl font-extrabold">{tx.voteTitle}</h2>
      {g.candidates && <p className="m-0 text-sm text-soft">{tx.revote}</p>}
      <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
        {candidates.map((id) => { const p = player(view, id); return p && (
          <li key={id}><button type="button" onClick={() => vote(id)} className="flex min-h-14 w-full items-center gap-2 rounded-[1.1rem] border-2 border-line2 bg-card p-2 text-left font-bold"><Avatar seed={p.avatar} size={36} />{p.pseudo}</button></li>
        ); })}
      </ul>
      <p className="m-0 text-center text-sm text-soft">{tx.voteAnon}</p>
    </>;
  else if (g.phase === "reveal") body = <RevealCard view={view} g={g} />;
  else if (g.phase === "guess") body = g.iGuess
    ? <><h2 className="m-0 font-display text-2xl font-extrabold text-lime">{tx.guessTitle}</h2><TextForm name="guess" field="text" placeholder={tx.guessPlaceholder} max={40} /></>
    : <RevealCard view={view} g={g} />;
  else body = <Done view={view} g={g} />;
  const showClues = g.phase !== "roles" && g.phase !== "done" && g.clues.some((c) => Object.keys(c).length);
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3 overflow-y-auto">
      {g.phase !== "done" && <p className="m-0 text-sm font-bold text-soft">{header(g)}</p>}
      {(g.phase === "clues" || g.phase === "vote") && <PhaseTimer g={g} variant="bar" />}
      {body}
      {showClues && <Roster view={view} ids={g.order} g={g} clues />}
      {isPlayer && g.phase !== "done" && <SecretWord g={g} />}
    </div>
  );
}

function BigUndercover({ view, g }: { view: RoomView; g: UndercoverViewData }) {
  const h = (n: number, t: string, color?: string) => <h1 style={{ ...display, margin: 0, fontSize: fz(n), fontWeight: 800, color }}>{t}</h1>;
  let body: React.ReactNode;
  if (g.phase === "roles") body = <>{h(64, tx.look)}<p style={{ margin: 0, fontSize: fz(28), color: "#C4BCEE" }}>{tx.lookSub}</p>
    <Roster view={view} ids={view.players.map((p) => p.playerId)} mark={new Set(g.readyIds)} g={g} />{h(34, fill(tx.seenWait, { n: g.readyCount, total: g.total }), "#C6FF3D")}</>;
  else if (g.phase === "clues") body = <>{h(40, g.speaker ? fill(tx.turnOf, { name: player(view, g.speaker)?.pseudo ?? "?" }) : "")}<Roster view={view} ids={g.order} focus={g.speaker} clues g={g} /></>;
  else if (g.phase === "discussion") body = <>{h(60, tx.discuss)}<Roster view={view} ids={g.order} clues g={g} /></>;
  else if (g.phase === "vote") body = <>{h(54, tx.voteTitle)}{g.candidates && <p style={{ margin: 0, fontSize: fz(26), color: "#C4BCEE" }}>{tx.revote}</p>}
    <Roster view={view} ids={g.candidates ?? g.alive} mark={new Set(g.votedIds)} g={g} />{h(32, `${fill(tx.voteCount, { n: g.voted, total: g.alive.length })} · ${tx.voteAnon}`, "#C6FF3D")}</>;
  else if (g.phase === "reveal" || g.phase === "guess") body = <RevealCard view={view} g={g} big />;
  else body = <Done view={view} g={g} big />;
  return <Stage view={view} label={g.phase === "done" ? tx.gameOver : header(g)} timer={g.phase !== "done" ? <PhaseTimer g={g} variant="ring" /> : undefined}>{body}</Stage>;
}

/** `big` = écran principal ; sinon téléphone. */
export function UndercoverView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  if (!big) return <PhoneUndercover view={view} g={g} />;
  // Joueur sur grand écran (PC, tablette, distanciel, hôte qui joue) : il agit ici, sa TV ne montre aucun secret.
  const mustAct = g.me !== undefined && ((g.phase === "roles" && !g.iReady) || g.myTurn || (g.phase === "vote" && g.me.alive && !g.iVoted) || g.iGuess);
  return mustAct ? <div className="flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-y-auto pt-10"><PhoneUndercover view={view} g={g} /></div> : <BigUndercover view={view} g={g} />;
}

/** Boutons de l'hôte pendant la partie : passer à la phase suivante, terminer. */
export function UndercoverHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const ghost = wide ? "d-ghost" : "btn-ghost px-5 py-3 text-lg", lime = wide ? "d-lime" : "btn-lime px-5 py-3 text-lg";
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  return (
    <>
      <button type="button" onClick={cmd("skip")} className={lime} style={order}>{g.phase === "roles" ? tx.skipRoles : tx.skip} ›</button>
      <button type="button" onClick={cmd("end")} className={ghost} style={order}>{tx.endGame}</button>
    </>
  );
}
