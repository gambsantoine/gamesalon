import { useEffect, useState } from "react";
import type { RoomView } from "@canape/core";
import { conn } from "../net";
import { t, tx } from "../i18n";
import { Avatar } from "../avatar";
import { Button, SecretCard, PlayerList, useLayout } from "../ds";
import { WaitPanel } from "../ds/quiz";
import { HostActions } from "../ds/host";
import { PhaseTimer as Chrono } from "../ds/phase";
import { Lead, Rows, Scene, Slot, Steps, Sub, TextEntry, type RowItem } from "../ds/undercover";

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

function PhaseTimer({ g, part }: { g: UndercoverViewData; part?: "head" | "bar" }) {
  if (g.endsAt <= 0) return null;
  return <Chrono endsAt={g.endsAt} totalMs={g.endsAt - g.startedAt} tone={g.phase === "clues" || g.phase === "vote" ? "active" : "passive"} part={part} />;
}

/** Les indices d'un joueur, tous tours confondus. */
const cluesOf = (g: UndercoverViewData, id: string) => g.clues.map((c) => c[id]).filter((c): c is string => !!c);
const hasClues = (g: UndercoverViewData) => g.clues.some((c) => Object.keys(c).length);

/** Joueurs avec leurs indices ; `mark` marque (✓) ceux qui ont agi, `focus` entoure le joueur en cours. */
function roster(view: RoomView, g: UndercoverViewData, ids: string[], o: { mark?: Set<string>; focus?: string | null; onPick?: (id: string) => void } = {}): RowItem[] {
  return ids.flatMap((id) => {
    const p = player(view, id);
    return p ? [{ id, avatar: p.avatar, name: p.pseudo, tags: cluesOf(g, id).map((text) => ({ text })), tick: o.mark?.has(id), on: id === o.focus, dim: !!o.mark && !o.mark.has(id) && id !== o.focus, onClick: o.onPick && (() => o.onPick!(id)) }] : [];
  });
}

function Reveal({ view, g }: { view: RoomView; g: UndercoverViewData }) {
  const e = g.eliminated;
  const wide = useLayout() === "wide";
  if (!e) return null;
  const p = player(view, e.playerId);
  const votes = Object.entries(g.tally ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <>
      {p && <Avatar seed={p.avatar} size={wide ? 96 : 72} />}
      <Lead title={fill(tx.out, { name: p?.pseudo ?? "?" })}>
        <p className="ds-t-title ds-balance" style={{ margin: 0, color: e.role === "civil" ? "var(--ds-lime)" : "var(--ds-pink-soft)" }}>{fill(tx.wasRole, { role: roleName(e.role) })}</p>
        {e.word && <Sub>{fill(tx.wordWas, { word: e.word })}</Sub>}
      </Lead>
      {votes.length > 0 && <p className="ds-sub ds-t-body ds-balance" style={{ margin: 0 }}>{votes.map(([id, n]) => `${player(view, id)?.pseudo ?? "?"} : ${fill(tx.votesIn, { n })}`).join(" · ")}</p>}
      {g.phase === "guess" && g.guessing && <Sub>{fill(tx.guessing, { name: player(view, g.guessing)?.pseudo ?? "?" })}</Sub>}
    </>
  );
}

/** Fin de partie : le camp vainqueur (civils, undercover ou Mister White) et le rôle de chacun, sans classement. */
export function UndercoverResults({ view, tv }: { view: RoomView; tv?: boolean }) {
  const g = dataOf(view);
  if (!g?.roles) return null;
  return <section className="res" data-solo="true"><Done view={view} g={g} tv={tv} /></section>;
}

function Done({ view, g, tv }: { view: RoomView; g: UndercoverViewData; tv?: boolean }) {
  const title = g.winner === "civils" ? tx.winCivils : g.winner === "infiltres" ? tx.winInf : g.winner === "white" ? tx.winWhite : tx.winNone;
  const items = view.players.filter((p) => g.roles?.[p.playerId]).map((p) => ({ id: p.playerId, avatar: p.avatar, name: p.pseudo, tags: [{ text: roleName(g.roles![p.playerId]!), tone: g.roles![p.playerId] === "civil" ? "lime" as const : "pink" as const }] }));
  return (
    <>
      <Lead title={title} tone={g.winner === "civils" ? "lime" : "pink"}>{g.words && <Sub>{fill(tx.words, { a: g.words.civil, b: g.words.undercover })}</Sub>}</Lead>
      <Rows items={items} autoScroll={tv} />
    </>
  );
}

/** Saisie à envoyer une fois (indice, mot deviné) : confirmation « envoyé » ensuite. */
function OneShot({ name, placeholder, max = 24, retry }: { name: string; placeholder: string; max?: number; retry?: boolean }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <WaitPanel title={t.sent} sub={t.waitOthers} />;
  const submit = () => {
    if (!text.trim()) return;
    if (!retry) setSent(true); // indice : l'écran change au tour suivant ; refusé par le serveur (ex. mot secret), il reste modifiable
    buzz();
    conn.send({ t: "play.act", name, data: { text: text.trim() } });
  };
  return <TextEntry value={text} onChange={setText} onSubmit={submit} placeholder={placeholder} send={tx.send} max={max} />;
}

/** Cadre commun : `Screen` (grand écran) ou scène téléphone ; même contenu dedans. */
function Frame({ view, g, screen, foot, slot, children }: { view: RoomView; g: UndercoverViewData; screen: boolean; foot?: React.ReactNode; slot?: HTMLElement | null; children: React.ReactNode }) {
  const done = g.phase === "done";
  return (
    <Scene screen={screen} code={view.code} roomLabel={t.roomLabel} title={done ? (screen ? tx.gameOver : undefined) : header(g)} corners={view.you.role === "host" ? 2 : 1} foot={foot}
      slot={slot} timer={done ? undefined : <PhaseTimer g={g} />} bar={g.phase === "clues" || g.phase === "vote" ? <PhaseTimer g={g} part="bar" /> : undefined}>{children}</Scene>
  );
}

/** Joueur qui agit : téléphone, ou PC / distanciel quand c'est son tour (`remote`). Seul lui voit son mot. */
function Play({ view, g, remote, slot }: { view: RoomView; g: UndercoverViewData; remote?: boolean; slot?: HTMLElement | null }) {
  const [pick, setPick] = useState<string | null>(null);
  const [sel, setSel] = useState("");
  useEffect(() => { setPick(null); setSel(""); }, [g.round, g.candidates?.length]);
  const me = view.you.playerId;
  const alive = g.me?.alive ?? false;
  const vote = (id: string) => { setPick(id); buzz(); conn.send({ t: "play.act", name: "vote", data: { target: id } }); };
  const candidates = (g.candidates ?? g.alive).filter((id) => id !== me);
  const count = (s: string) => !remote && <Sub>{s}</Sub>; // sur grand écran la barre d'état du bas donne déjà le compte
  let body: React.ReactNode = null;
  if (g.phase === "roles") body = <>
    <Sub>{tx.lookSub}</Sub>
    <Steps items={tx.intro} />
    {count(fill(tx.seenWait, { n: g.readyCount, total: g.total }))}
  </>;
  else if (g.phase === "clues") body = <>
    {g.myTurn
      ? <><Lead title={tx.yourTurn} tone="lime"><Sub>{tx.yourTurnSub}</Sub></Lead><OneShot key={`${g.round}.${g.turn}`} name="clue" placeholder={tx.cluePlaceholder} retry /></>
      : <Lead title={g.speaker ? fill(tx.turnOf, { name: player(view, g.speaker)?.pseudo ?? "?" }) : ""}><Sub>{tx.waitTurn}</Sub></Lead>}
    {hasClues(g) && <Rows items={roster(view, g, g.order, { focus: g.speaker })} />}
  </>;
  else if (g.phase === "discussion") body = <><Lead title={tx.discuss} tone="lime"><Sub>{tx.discussSub}</Sub></Lead>{hasClues(g) && <Rows items={roster(view, g, g.order)} />}</>;
  else if (g.phase === "vote") body = !alive ? <Lead title={tx.spectator} /> : (g.iVoted || pick)
    ? <WaitPanel title={t.voteSent} sub={[t.voteWait, !remote && fill(t.votedCount, { n: g.voted, total: g.alive.length })].filter(Boolean).join(" ")} />
    : <>
      <Lead title={tx.voteTitle}>{g.candidates && <Sub>{tx.revote}</Sub>}<Sub>{t.voteAnon}</Sub></Lead>
      {remote
        ? <Rows items={roster(view, g, candidates, { onPick: vote })} />
        : <>
          <Rows items={roster(view, g, candidates, { focus: sel || null, onPick: setSel })} />
          <Button disabled={!sel} onClick={() => vote(sel)}>{tx.voteSend}</Button>
        </>}
    </>;
  else if (g.phase === "reveal") body = <Reveal view={view} g={g} />;
  else if (g.phase === "guess") body = g.iGuess
    ? <><Lead title={tx.guessTitle} tone="lime" /><OneShot name="guess" placeholder={tx.guessPlaceholder} max={40} /></>
    : <Reveal view={view} g={g} />;
  else body = <Done view={view} g={g} />;
  // Pied toujours visible : action principale de l'étape (« J'ai vu mon mot ») et carte du mot secret.
  const foot = <>
    {g.phase === "roles" && g.me && !g.iReady && <Button onClick={() => conn.send({ t: "play.act", name: "ready" })}>{tx.seen}</Button>}
    {g.me && g.phase !== "done" && <Slot><SecretCard hold={tx.hold} label={tx.yourWord} value={g.me.word ?? tx.noWord} sub={g.me.word ? undefined : tx.noWordSub} /></Slot>}
  </>;
  return <Frame view={view} g={g} screen={!!remote} foot={foot} slot={slot}>{body}</Frame>;
}

/** Écran principal : TV, ou PC / distanciel quand ce n'est pas à lui d'agir. Aucun mot ni rôle avant la révélation. */
function Watch({ view, g }: { view: RoomView; g: UndercoverViewData }) {
  const tv = view.you.role === "display";
  const who = (ids?: string[]) => new Set(ids);
  let body: React.ReactNode;
  if (g.phase === "roles") {
    const ready = who(g.readyIds);
    body = <>
      <Lead title={tx.look}><Sub>{tx.lookSub}</Sub></Lead>
      <Steps items={tx.intro} />
      <PlayerList players={view.players} markIds={ready} offIds={new Set(view.players.filter((p) => !ready.has(p.playerId)).map((p) => p.playerId))} autoScroll={tv} />
    </>;
  } else if (g.phase === "clues") body = <><Lead title={g.speaker ? fill(tx.turnOf, { name: player(view, g.speaker)?.pseudo ?? "?" }) : ""} /><Rows items={roster(view, g, g.order, { focus: g.speaker })} autoScroll={tv} /></>;
  else if (g.phase === "discussion") body = <><Lead title={tx.discuss}><Sub>{tx.discussSub}</Sub></Lead><Rows items={roster(view, g, g.order)} autoScroll={tv} /></>;
  else if (g.phase === "vote") body = <><Lead title={tx.voteTitle}>{g.candidates && <Sub>{tx.revote}</Sub>}<Sub>{t.voteAnon}</Sub></Lead><Rows items={roster(view, g, g.candidates ?? g.alive, { mark: who(g.votedIds) })} autoScroll={tv} /></>;
  else if (g.phase === "reveal" || g.phase === "guess") body = <Reveal view={view} g={g} />;
  else body = <Done view={view} g={g} tv={tv} />;
  return <Frame view={view} g={g} screen>{body}</Frame>;
}

/** `big` = écran principal (TV, PC, distanciel) ; sinon téléphone. */
export function UndercoverView({ view, big, timerSlot }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  // Téléphone : le chrono (secondes) va dans l'en-tête de la room, comme pour les autres jeux ; la barre reste sous le titre.
  if (!big) return <Play view={view} g={g} slot={timerSlot} />;
  // Joueur sur grand écran (PC, tablette, distanciel, hôte qui joue) : il agit ici, sa TV ne montre aucun secret.
  const mustAct = g.me !== undefined && ((g.phase === "roles" && !g.iReady) || g.myTurn || (g.phase === "vote" && g.me.alive && !g.iVoted) || g.iGuess);
  return mustAct ? <Play view={view} g={g} remote /> : <Watch view={view} g={g} />;
}

/** Boutons de l'hôte pendant la partie : passer à la phase suivante, terminer. */
export function UndercoverHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  return <HostActions wide={wide} skip={g.phase === "roles" ? tx.skipRoles : t.skip} />;
}
