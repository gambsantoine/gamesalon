import { useEffect, useState } from "react";
import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { t, tx } from "../i18n";
import { Avatar } from "../avatar";
import { Timer } from "../Timer";
import { Button, SecretCard, PlayerList, useLayout } from "../ds";
import { Lead, Rows, Scene, SelectField, Slot, Steps, Sub, TextEntry, type RowItem } from "../ds/undercover";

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

function PhaseTimer({ g, variant }: { g: UndercoverViewData; variant: "ring" | "bar" }) {
  if (g.endsAt <= 0) return null;
  return <Timer endsAt={g.endsAt} totalMs={Math.max(1, g.endsAt - g.startedAt)} size="max(3rem, calc(64 * var(--s)))" active tone={g.phase === "clues" || g.phase === "vote" ? "active" : "passive"} variant={variant} />;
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

/** Fin de partie pour le classement commun : vainqueur, mots et rôle de chacun (le jeu passe en « résultats » dès qu'il se termine). */
export function undercoverEnd(view: RoomView): { headline: React.ReactNode; tags: Record<string, string> } | null {
  const g = view.game?.view as UndercoverViewData | undefined;
  if (view.game?.id !== "undercover" || !g?.roles) return null;
  const title = g.winner === "civils" ? tx.winCivils : g.winner === "infiltres" ? tx.winInf : g.winner === "white" ? tx.winWhite : tx.winNone;
  const tags = Object.fromEntries(Object.entries(g.roles).map(([id, r]) => [id, roleName(r)]));
  return { headline: <><b className="ds-display" style={{ color: g.winner === "civils" ? "var(--ds-lime)" : "var(--ds-pink-soft)" }}>{title}</b>{g.words && <span>{fill(tx.words, { a: g.words.civil, b: g.words.undercover })}</span>}</>, tags };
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
function OneShot({ name, placeholder, max = 24, oneWord }: { name: string; placeholder: string; max?: number; oneWord?: boolean }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <Sub role="status">{tx.voted}</Sub>;
  // Un indice = un seul mot : le serveur refuse sans rien dire un indice avec espace, donc on prévient ici et on n'envoie pas.
  const spaced = !!oneWord && /\s/.test(text.trim());
  const submit = () => {
    if (!text.trim() || spaced) return;
    if (!oneWord) setSent(true); // indice : l'écran change au tour suivant ; refusé par le serveur (ex. mot secret), il reste modifiable
    buzz();
    conn.send({ t: "play.act", name, data: { text: text.trim() } });
  };
  return <>
    <TextEntry value={text} onChange={setText} onSubmit={submit} placeholder={placeholder} send={tx.send} max={max} />
    {spaced && <Sub role="status">{tx.oneWordOnly}</Sub>}
  </>;
}

/** Cadre commun : `Screen` (grand écran) ou scène téléphone ; même contenu dedans. */
function Frame({ view, g, screen, foot, children }: { view: RoomView; g: UndercoverViewData; screen: boolean; foot?: React.ReactNode; children: React.ReactNode }) {
  const done = g.phase === "done";
  return (
    <Scene screen={screen} code={view.code} roomLabel={t.roomLabel} title={done ? (screen ? tx.gameOver : undefined) : header(g)} corners={view.you.role === "host" ? 2 : 1} foot={foot}
      ring={done ? undefined : <PhaseTimer g={g} variant="ring" />} bar={g.phase === "clues" || g.phase === "vote" ? <PhaseTimer g={g} variant="bar" /> : undefined}>{children}</Scene>
  );
}

/** Joueur qui agit : téléphone, ou PC / distanciel quand c'est son tour (`remote`). Seul lui voit son mot. */
function Play({ view, g, remote }: { view: RoomView; g: UndercoverViewData; remote?: boolean }) {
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
    <Lead title={tx.look} tone="lime"><Sub>{tx.lookSub}</Sub></Lead>
    <Steps items={tx.intro} />
    {count(fill(tx.seenWait, { n: g.readyCount, total: g.total }))}
  </>;
  else if (g.phase === "clues") body = <>
    {g.myTurn
      ? <><Lead title={tx.yourTurn} tone="lime"><Sub>{tx.yourTurnSub}</Sub></Lead><OneShot key={`${g.round}.${g.turn}`} name="clue" placeholder={tx.cluePlaceholder} oneWord /></>
      : <Lead title={g.speaker ? fill(tx.turnOf, { name: player(view, g.speaker)?.pseudo ?? "?" }) : ""}><Sub>{tx.waitTurn}</Sub></Lead>}
    {hasClues(g) && <Rows items={roster(view, g, g.order, { focus: g.speaker })} />}
  </>;
  else if (g.phase === "discussion") body = <><Lead title={tx.discuss} tone="lime"><Sub>{tx.discussSub}</Sub></Lead>{hasClues(g) && <Rows items={roster(view, g, g.order)} />}</>;
  else if (g.phase === "vote") body = !alive ? <Lead title={tx.spectator} /> : (g.iVoted || pick)
    ? <Lead title={tx.voted} tone="lime">{count(fill(tx.voteCount, { n: g.voted, total: g.alive.length }))}</Lead>
    : <>
      <Lead title={tx.voteTitle}>{g.candidates && <Sub>{tx.revote}</Sub>}<Sub>{tx.voteAnon}</Sub></Lead>
      {remote
        ? <Rows items={roster(view, g, candidates, { onPick: vote })} />
        : <>
          <SelectField value={sel} onChange={setSel} label={tx.voteTitle}>
            <option value="">{tx.votePick}</option>
            {candidates.map((id) => <option key={id} value={id}>{player(view, id)?.pseudo ?? "?"}</option>)}
          </SelectField>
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
  return <Frame view={view} g={g} screen={!!remote} foot={foot}>{body}</Frame>;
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
  else if (g.phase === "vote") body = <><Lead title={tx.voteTitle}>{g.candidates && <Sub>{tx.revote}</Sub>}<Sub>{tx.voteAnon}</Sub></Lead><Rows items={roster(view, g, g.candidates ?? g.alive, { mark: who(g.votedIds) })} autoScroll={tv} /></>;
  else if (g.phase === "reveal" || g.phase === "guess") body = <Reveal view={view} g={g} />;
  else body = <Done view={view} g={g} tv={tv} />;
  return <Frame view={view} g={g} screen>{body}</Frame>;
}

/** `big` = écran principal (TV, PC, distanciel) ; sinon téléphone. */
export function UndercoverView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  if (!big) return <Play view={view} g={g} />;
  // Joueur sur grand écran (PC, tablette, distanciel, hôte qui joue) : il agit ici, sa TV ne montre aucun secret.
  const mustAct = g.me !== undefined && ((g.phase === "roles" && !g.iReady) || g.myTurn || (g.phase === "vote" && g.me.alive && !g.iVoted) || g.iGuess);
  return mustAct ? <Play view={view} g={g} remote /> : <Watch view={view} g={g} />;
}

/** Boutons de l'hôte pendant la partie : passer à la phase suivante, terminer. */
export function UndercoverHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  return (
    <>
      <Button onClick={cmd("skip")} style={order}>{g.phase === "roles" ? tx.skipRoles : tx.skip} ›</Button>
      <Button variant="ghost" onClick={cmd("end")} style={order}>{tx.endGame}</Button>
    </>
  );
}
