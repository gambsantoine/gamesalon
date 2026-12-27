import { useEffect, useState } from "react";
import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { tx } from "../i18n";
import { Avatar } from "../avatar";
import { Timer } from "../Timer";
import { fz, u } from "../display";
import { Stage, stagePx } from "../Stage";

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
  return <Timer endsAt={g.endsAt} totalMs={Math.max(1, g.endsAt - g.startedAt)} size={`max(3rem, ${u(64)})`} active tone={g.phase === "clues" || g.phase === "vote" ? "active" : "passive"} variant={variant} />;
}

/** Les indices d'un joueur, tous tours confondus. */
const cluesOf = (g: UndercoverViewData, id: string) => g.clues.map((c) => c[id]).filter((c): c is string => !!c);

/** Tailles relatives communes : TV / desktop (unité `u`) et téléphone (px), même hiérarchie partout. */
const sz = (tv?: boolean) => tv
  ? { av: stagePx(56), name: fz(18), chip: fz(18), pad: u(12), gap: u(12), cardGap: u(14) }
  : { av: 32, name: "15px", chip: "14px", pad: "8px", gap: "10px", cardGap: "8px" };
const fs = (big: boolean | undefined, n: number) => (big ? fz(n) : `${Math.max(13, n * 0.55)}px`);

interface Row { id: string; chips?: { t: string; color?: string }[]; tick?: boolean; on?: boolean; dim?: boolean; onClick?: () => void }

/** Liste de joueurs (avatar, pseudo, indices ou rôle) : grille sur grand écran, colonne sur téléphone ; défile si trop longue. */
function Entries({ view, rows, tv }: { view: RoomView; rows: Row[]; tv?: boolean }) {
  const z = sz(tv);
  return (
    <ul className="m-0 grid list-none p-0 text-left" style={{ width: "100%", gap: z.cardGap, gridTemplateColumns: tv ? `repeat(auto-fit, minmax(min(100%, ${u(400)}), 1fr))` : "100%", flex: "0 1 auto", minHeight: 0, overflowY: "auto", alignContent: "start" }}>
      {rows.map((r) => {
        const p = player(view, r.id);
        if (!p) return null;
        const style: React.CSSProperties = { height: "100%", display: "flex", alignItems: r.chips?.length ? "flex-start" : "center", gap: z.gap, width: "100%", boxSizing: "border-box", padding: z.pad, borderRadius: tv ? u(20) : 14, border: `2px solid ${r.on ? "#C6FF3D" : "var(--color-line2)"}`, background: "var(--color-card)", color: "inherit", textAlign: "left", opacity: r.dim ? .45 : 1, minHeight: r.onClick ? 48 : undefined };
        const inner = <>
          <Avatar seed={p.avatar} size={z.av} />
          <span style={{ display: "grid", gap: 4, minWidth: 0, flex: 1 }}>
            <span style={{ ...display, fontSize: z.name, fontWeight: 700, overflowWrap: "anywhere", lineHeight: 1.15 }}>{p.pseudo}{r.tick ? " ✓" : ""}</span>
            {!!r.chips?.length && <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {r.chips.map((c, i) => <span key={i} style={{ fontSize: z.chip, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere", color: c.color, ...(c.color ? null : { background: "var(--color-line)", borderRadius: 12, padding: "2px 10px" }) }}>{c.t}</span>)}
            </span>}
          </span>
        </>;
        return <li key={r.id} style={{ minWidth: 0 }}>{r.onClick ? <button type="button" onClick={r.onClick} style={style}>{inner}</button> : <div style={style}>{inner}</div>}</li>;
      })}
    </ul>
  );
}

/** Joueurs avec leurs indices ; `mark` marque (✓) ceux qui ont agi, `focus` entoure le joueur en cours. */
function Roster({ view, ids, mark, focus, g, tv, onPick }: { view: RoomView; ids: string[]; mark?: Set<string>; focus?: string | null; g: UndercoverViewData; tv?: boolean; onPick?: (id: string) => void }) {
  return <Entries view={view} tv={tv} rows={ids.map((id) => ({ id, chips: cluesOf(g, id).map((t) => ({ t })), tick: mark?.has(id), on: id === focus, dim: !!mark && !mark.has(id) && id !== focus, onClick: onPick && (() => onPick(id)) }))} />;
}

/** Pastilles avatar + pseudo (étape des mots secrets sur l'écran principal) ; la taille s'adapte au nombre de joueurs. */
function Faces({ view, mark }: { view: RoomView; mark: Set<string> }) {
  const n = view.players.length, av = stagePx(n <= 6 ? 88 : n <= 9 ? 72 : 60);
  return (
    <ul className="m-0 flex list-none flex-wrap justify-center p-0" style={{ gap: `${u(14)} ${u(24)}`, flex: "0 1 auto", minHeight: 0, overflowY: "auto", maxWidth: "100%" }}>
      {view.players.map((p) => (
        <li key={p.playerId} style={{ display: "grid", justifyItems: "center", gap: u(6), maxWidth: u(300), opacity: mark.has(p.playerId) ? 1 : .4 }}>
          <Avatar seed={p.avatar} size={av} />
          <span style={{ ...display, fontSize: fz(18), fontWeight: 700, overflowWrap: "anywhere", lineHeight: 1.15 }}>{p.pseudo}{mark.has(p.playerId) ? " ✓" : ""}</span>
        </li>
      ))}
    </ul>
  );
}

function RevealCard({ view, g, big }: { view: RoomView; g: UndercoverViewData; big?: boolean }) {
  const e = g.eliminated;
  if (!e) return null;
  const p = player(view, e.playerId);
  const votes = Object.entries(g.tally ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <div className="grid w-full place-items-center gap-2 text-center" style={{ overflowWrap: "anywhere" }}>
      {p && <Avatar seed={p.avatar} size={big ? stagePx(96) : 64} />}
      <p style={{ ...display, margin: 0, fontSize: fs(big, 40), fontWeight: 800, lineHeight: 1.1 }}>{fill(tx.out, { name: p?.pseudo ?? "?" })}</p>
      <p style={{ ...display, margin: 0, fontSize: fs(big, 36), fontWeight: 800, color: e.role === "civil" ? "#C6FF3D" : "#FF6B8B" }}>{fill(tx.wasRole, { role: roleName(e.role) })}</p>
      {e.word && <p style={{ margin: 0, fontSize: fs(big, 24), color: "#C4BCEE" }}>{fill(tx.wordWas, { word: e.word })}</p>}
      {votes.length > 0 && <p style={{ margin: 0, fontSize: fs(big, 20), color: "#C4BCEE" }}>
        {votes.map(([id, n]) => `${player(view, id)?.pseudo ?? "?"} : ${fill(tx.votesIn, { n })}`).join(" · ")}
      </p>}
      {g.phase === "guess" && g.guessing && <p style={{ ...display, margin: 0, fontSize: fs(big, 28), fontWeight: 700 }}>{fill(tx.guessing, { name: player(view, g.guessing)?.pseudo ?? "?" })}</p>}
    </div>
  );
}

function Done({ view, g, big }: { view: RoomView; g: UndercoverViewData; big?: boolean }) {
  const title = g.winner === "civils" ? tx.winCivils : g.winner === "infiltres" ? tx.winInf : g.winner === "white" ? tx.winWhite : tx.winNone;
  return (
    <>
      <h1 style={{ ...display, margin: 0, fontSize: fs(big, 48), fontWeight: 800, lineHeight: 1.1, flex: "none", color: g.winner === "civils" ? "#C6FF3D" : "#FF6B8B" }}>{title}</h1>
      {g.words && <p style={{ margin: 0, fontSize: fs(big, 22), color: "#C4BCEE", flex: "none" }}>{fill(tx.words, { a: g.words.civil, b: g.words.undercover })}</p>}
      <Entries view={view} tv={big} rows={view.players.filter((p) => g.roles?.[p.playerId]).map((p) => ({ id: p.playerId, chips: [{ t: roleName(g.roles![p.playerId]!), color: g.roles![p.playerId] === "civil" ? "#C6FF3D" : "#FF6B8B" }] }))} />
    </>
  );
}

/** Mot secret : visible seulement tant qu'on maintient le doigt dessus (personne ne le lit par-dessus l'épaule). */
function SecretWord({ g }: { g: UndercoverViewData }) {
  const [show, setShow] = useState(false);
  if (!g.me) return null;
  const hide = () => setShow(false);
  return (
    <button type="button" onPointerDown={() => setShow(true)} onPointerUp={hide} onPointerLeave={hide} onPointerCancel={hide} onContextMenu={(e) => e.preventDefault()}
      aria-label={tx.hold} aria-pressed={show}
      className={`flex min-h-20 w-full flex-none select-none flex-col items-center justify-center gap-0.5 rounded-[1.4rem] border-[3px] px-4 py-3 text-center font-display transition-[transform,box-shadow,border-color] duration-100 ${show ? "border-lime" : "border-[#8B6BFF]"}`}
      style={{ touchAction: "none", background: show ? "#2A2160" : "linear-gradient(180deg,#4B33B8,#33238A)", boxShadow: show ? "0 2px 0 #1B1540" : "0 6px 0 #1B1540", transform: show ? "translateY(4px)" : "none" }}>
      <span className="flex items-center gap-2 text-sm font-bold text-[#E4DEFF]">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
        {show ? tx.yourWord : tx.hold}
      </span>
      <span className="block text-3xl font-extrabold leading-10 tracking-wide text-[#F6F3FF]">{show ? (g.me.word ?? tx.noWord) : "••••••"}</span>
      {show && !g.me.word && <span className="block text-xs font-normal text-[#C4BCEE]">{tx.noWordSub}</span>}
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
        className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line2 bg-card px-3 py-2 text-base text-[#F6F3FF] outline-none focus:border-lime" />
      <button type="submit" disabled={!text.trim()} className="btn-lime min-h-11 px-4 text-base">{tx.send}</button>
    </form>
  );
}

const H2 = "m-0 font-display text-xl font-extrabold leading-tight";
const BTN = "btn-lime min-h-11 px-8 text-base";

function PhoneUndercover({ view, g, remote }: { view: RoomView; g: UndercoverViewData; remote?: boolean }) {
  const [pick, setPick] = useState<string | null>(null);
  const [sel, setSel] = useState("");
  useEffect(() => { setPick(null); setSel(""); }, [g.round, g.candidates?.length]);
  const me = view.you.playerId;
  const isPlayer = g.me !== undefined;
  const alive = g.me?.alive ?? false;
  const vote = (id: string) => { setPick(id); buzz(); conn.send({ t: "play.act", name: "vote", data: { target: id } }); };
  const candidates = (g.candidates ?? g.alive).filter((id) => id !== me);
  const sub = (t: string) => <p className="m-0 text-sm text-soft">{t}</p>;
  const hasClues = g.clues.some((c) => Object.keys(c).length);
  let body: React.ReactNode = null;
  if (g.phase === "roles") body = <>
    <h2 className={`${H2} text-lime`}>{tx.look}</h2>{sub(tx.lookSub)}
    <ol className="m-0 grid list-none gap-1 p-0 text-left text-[13px] text-soft">{tx.intro.map((l, i) => <li key={i}><b className="text-lime">{i + 1}.</b> {l}</li>)}</ol>
    {isPlayer && !g.iReady && <button type="button" className={BTN} onClick={() => conn.send({ t: "play.act", name: "ready" })}>{tx.seen}</button>}
    <p className="m-0 font-bold text-soft">{fill(tx.seenWait, { n: g.readyCount, total: g.total })}</p>
  </>;
  else if (g.phase === "clues") body = <>
    {g.myTurn
      ? <><h2 className={`${H2} text-lime`}>{tx.yourTurn}</h2>{sub(tx.yourTurnSub)}<TextForm key={`${g.round}.${g.turn}`} name="clue" field="text" placeholder={tx.cluePlaceholder} /></>
      : <><h2 className={H2} style={{ overflowWrap: "anywhere" }}>{g.speaker ? fill(tx.turnOf, { name: player(view, g.speaker)?.pseudo ?? "?" }) : ""}</h2>{sub(tx.waitTurn)}</>}
    {hasClues && <Roster view={view} ids={g.order} focus={g.speaker} g={g} />}
  </>;
  else if (g.phase === "discussion") body = <><h2 className={`${H2} text-lime`}>{tx.discuss}</h2>{sub(tx.discussSub)}{hasClues && <Roster view={view} ids={g.order} g={g} />}</>;
  else if (g.phase === "vote") body = !alive ? sub(tx.spectator) : (g.iVoted || pick)
    ? <h2 className={`${H2} text-lime`} role="status">{tx.voted}</h2>
    : <>
      <h2 className={H2}>{tx.voteTitle}</h2>
      {g.candidates && sub(tx.revote)}
      {remote ? <Roster view={view} ids={candidates} g={g} onPick={vote} /> : <>
        <select value={sel} onChange={(e) => setSel(e.target.value)} aria-label={tx.voteTitle}
          className="min-h-11 w-full rounded-xl border-2 border-line2 bg-card px-3 py-2 text-base font-bold text-[#F6F3FF] outline-none focus:border-lime">
          <option value="">{tx.votePick}</option>
          {candidates.map((id) => <option key={id} value={id}>{player(view, id)?.pseudo ?? "?"}</option>)}
        </select>
        <button type="button" disabled={!sel} onClick={() => vote(sel)} className={BTN}>{tx.voteSend}</button>
      </>}
      {sub(tx.voteAnon)}
    </>;
  else if (g.phase === "reveal") body = <RevealCard view={view} g={g} />;
  else if (g.phase === "guess") body = g.iGuess
    ? <><h2 className={`${H2} text-lime`}>{tx.guessTitle}</h2><TextForm name="guess" field="text" placeholder={tx.guessPlaceholder} max={40} /></>
    : <RevealCard view={view} g={g} />;
  else body = <Done view={view} g={g} />;
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      {g.phase !== "done" && !remote && <p className="m-0 flex-none text-sm font-bold text-soft">{header(g)}</p>}
      {(g.phase === "clues" || g.phase === "vote") && !remote && <div className="flex-none"><PhaseTimer g={g} variant="bar" /></div>}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="my-auto flex w-full flex-col items-center gap-3 text-center">{body}</div>
      </div>
      {isPlayer && g.phase !== "done" && <SecretWord g={g} />}
    </div>
  );
}

function BigUndercover({ view, g }: { view: RoomView; g: UndercoverViewData }) {
  const h = (n: number, t: string, color?: string) => <h1 style={{ ...display, margin: 0, fontSize: fz(n), fontWeight: 800, color, lineHeight: 1.1, flex: "none", overflowWrap: "anywhere" }}>{t}</h1>;
  const sub = (t: string) => <p style={{ margin: 0, fontSize: fz(22), color: "#C4BCEE", flex: "none" }}>{t}</p>;
  let body: React.ReactNode;
  if (g.phase === "roles") body = <>{h(44, tx.look)}{sub(tx.lookSub)}
    <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: u(4), maxWidth: u(1100), fontSize: fz(20), color: "#E4DEFF", textAlign: "left", flex: "none" }}>{tx.intro.map((l, i) => <li key={i}><b style={{ color: "#C6FF3D" }}>{i + 1}.</b> {l}</li>)}</ol>
    <Faces view={view} mark={new Set(g.readyIds)} />{h(28, fill(tx.seenWait, { n: g.readyCount, total: g.total }), "#C6FF3D")}</>;
  else if (g.phase === "clues") body = <>{h(40, g.speaker ? fill(tx.turnOf, { name: player(view, g.speaker)?.pseudo ?? "?" }) : "")}<Roster view={view} ids={g.order} focus={g.speaker} g={g} tv /></>;
  else if (g.phase === "discussion") body = <>{h(44, tx.discuss)}{sub(tx.discussSub)}<Roster view={view} ids={g.order} g={g} tv /></>;
  else if (g.phase === "vote") body = <>{h(44, tx.voteTitle)}{g.candidates && sub(tx.revote)}
    <Roster view={view} ids={g.candidates ?? g.alive} mark={new Set(g.votedIds)} g={g} tv />{h(28, `${fill(tx.voteCount, { n: g.voted, total: g.alive.length })} · ${tx.voteAnon}`, "#C6FF3D")}</>;
  else if (g.phase === "reveal" || g.phase === "guess") body = <RevealCard view={view} g={g} big />;
  else body = <Done view={view} g={g} big />;
  return <Stage view={view} label={g.phase === "done" ? tx.gameOver : header(g)} timer={g.phase !== "done" ? <PhaseTimer g={g} variant="ring" /> : undefined}><TvBody>{body}</TvBody></Stage>;
}

/** Contenu centré qui occupe la hauteur restante ; seule la liste (bloc flexible) défile. */
function TvBody({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "safe center", gap: u(20), flex: 1, minHeight: 0, width: "100%" }}>{children}</div>;
}

/** `big` = écran principal ; sinon téléphone. */
export function UndercoverView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  if (!big) return <PhoneUndercover view={view} g={g} />;
  // Joueur sur grand écran (PC, tablette, distanciel, hôte qui joue) : il agit ici, sa TV ne montre aucun secret.
  const mustAct = g.me !== undefined && ((g.phase === "roles" && !g.iReady) || g.myTurn || (g.phase === "vote" && g.me.alive && !g.iVoted) || g.iGuess);
  // Même cadre que la TV (code, chrono, titre) ; le contenu téléphone est agrandi avec la taille de l'écran (zoom, borné).
  const zoom = Math.max(1, Math.min(1.9, innerWidth / 1280, innerHeight / 720));
  return mustAct
    ? <Stage view={view} label={g.phase === "done" ? tx.gameOver : header(g)} timer={g.phase !== "done" ? <PhaseTimer g={g} variant="ring" /> : undefined}>
      <div className="flex min-h-0 w-full max-w-xl flex-1 flex-col" style={{ zoom }}><PhoneUndercover view={view} g={g} remote /></div>
    </Stage>
    : <BigUndercover view={view} g={g} />;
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
