import { useEffect, useState } from "react";
import type { RoomView } from "@canape/core";
import { conn } from "../net";
import { t, tu } from "../i18n";
import { Timer } from "../Timer";
import { Button, ChoiceCard, Choices, PlayerList } from "../ds";
import { Lead, Rows, Scene, Steps, Sub, TextArea, type RowItem } from "../ds/undercover";
import { FinalRanking, resultRows } from "../ds/results";
import { Answers, SceneClip, Split, letter } from "../ds/uyw";

/**
 * « Use Your Words » : chaque jeu se déroule toujours dans le même sens
 *   intro → [ présentation → action des joueurs → réponses → vote → résultats ] × manches → jeu suivant.
 * Cette vue ne connaît aucun jeu en particulier : elle affiche l'énoncé, la saisie, les cartes et les résultats.
 * Rien n'est partagé avec « Le Grand Vote ».
 */
export interface UywViewData {
  phase: "intro" | "prompt" | "action" | "answers" | "vote" | "results" | "done";
  gameIdx: number; games: number; round: number; rounds: number;
  game: { id: string; name: string; emoji: string; tagline: string; rules: string[]; maxAnswer: number } | null;
  prompt: { text: string; video?: string; poster?: string } | null;
  startedAt: number; endsAt: number; total: number; answered: number; voted: number;
  scores: Record<string, number>;
  cards?: { id: string; text: string }[];
  results?: { id: string; text: string; author: string | null; voters: string[]; points: number }[];
  gain?: Record<string, number>;
  // joueur
  iAnswered?: boolean; myAnswer?: string | null; iVoted?: boolean; myVote?: string | null; mine?: string[];
  // écran principal
  answeredIds?: string[]; votedIds?: string[];
}

const dataOf = (view: RoomView) => view.game?.view as UywViewData | undefined;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const nameOf = (view: RoomView, id: string) => view.players.find((p) => p.playerId === id);
const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };
const votesLabel = (n: number) => (n === 0 ? tu.noVote : fill(n === 1 ? tu.votesOne : tu.votesMany, { n }));
const pointsLabel = (n: number) => (n > 0 ? fill(tu.pointsPlus, { n }) : n < 0 ? fill(tu.pointsMinus, { n: -n }) : tu.pointsZero);

/** Texte d'état (barre du bas de l'écran principal). */
export function uywStatus(view: RoomView): string | null {
  const g = dataOf(view);
  if (!g) return null;
  if (g.phase === "action") return fill(tu.statusAction, { n: g.answered, total: g.total });
  if (g.phase === "vote") return fill(tu.statusVote, { n: g.voted, total: g.total });
  if (g.phase === "results") return tu.results;
  return null;
}

const header = (g: UywViewData) => g.game ? `${g.game.emoji} ${g.game.name} · ${fill(tu.round, { n: g.round + 1, total: g.rounds })}` : "";

function PhaseTimer({ g, variant }: { g: UywViewData; variant: "ring" | "pill" | "bar" }) {
  if (g.endsAt <= 0) return null;
  const acting = g.phase === "action" || g.phase === "vote";
  return <Timer endsAt={g.endsAt} totalMs={Math.max(1, g.endsAt - g.startedAt)} size="max(3rem, calc(64 * var(--s)))" active tone={acting ? "active" : "passive"} variant={variant} />;
}

const Scene_ = ({ g }: { g: UywViewData }) => g.prompt ? <SceneClip src={g.prompt.video} poster={g.prompt.poster} label={g.prompt.text} /> : null;

/** Intro du jeu : titre, trois règles, voix off en texte. */
function Intro({ g }: { g: UywViewData }) {
  if (!g.game) return null;
  return (
    <>
      <span className="ds-emoji" aria-hidden>{g.game.emoji}</span>
      <Lead title={g.game.name}><Sub>{fill(tu.game, { n: g.gameIdx + 1, total: g.games })}</Sub><p className="ds-t-sub ds-balance" style={{ margin: 0, color: "var(--ds-lime)" }}>{g.game.tagline}</p></Lead>
      <Steps items={g.game.rules} />
      <Sub>{tu.introVoice}</Sub>
    </>
  );
}

/** Présentation de la scène, avant l'écriture. */
const Watching = ({ g }: { g: UywViewData }) => <><Scene_ g={g} /><Lead title={tu.watchTitle}><Sub>{tu.watchSub}</Sub></Lead></>;

/** Saisie du sous-titre (joueur) : zone 0/80 + Envoyer, puis « Réponse envoyée ». Une seule réponse par manche. */
function Writing({ g, remote }: { g: UywViewData; remote?: boolean }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const max = g.game?.maxAnswer ?? 80;
  useEffect(() => { setText(""); setSent(false); }, [g.gameIdx, g.round]); // nouvelle manche : on repart de zéro
  if (g.iAnswered || sent) return <Lead title={tu.sent} tone="lime"><Sub role="status">{tu.sentSub}</Sub>{!remote && <Sub>{fill(tu.wrote, { n: g.answered, total: g.total })}</Sub>}</Lead>;
  const submit = () => {
    if (!text.trim()) return;
    setSent(true); buzz();
    conn.send({ t: "play.act", name: "answer", data: { text } });
  };
  return <><Lead title={tu.writeTitle}><Sub>{tu.writeSub}</Sub></Lead><TextArea value={text} onChange={setText} onSubmit={submit} placeholder={tu.placeholder} send={tu.send} max={max} hint={fill(tu.charsLeft, { n: text.length, max })} /></>;
}

/** Écriture vue de l'écran principal : combien ont écrit, et qui. */
function WritingWatch({ view, g, tv }: { view: RoomView; g: UywViewData; tv: boolean }) {
  const who = new Set(g.answeredIds);
  return (
    <>
      <Lead title={tu.writeTitle}><Sub>{fill(tu.wrote, { n: g.answered, total: g.total })}</Sub></Lead>
      <PlayerList players={view.players} markIds={who} offIds={new Set(view.players.filter((p) => !who.has(p.playerId)).map((p) => p.playerId))} autoScroll={tv} />
    </>
  );
}

/** Réponses lettrées : lecture (phase « réponses »), vote en cours, vote envoyé. `onPick` = joueur qui vote. */
function Voting({ g, read, onPick, picked, tv, remote }: { g: UywViewData; read?: boolean; onPick?: (id: string) => void; picked?: string | null; tv?: boolean; remote?: boolean }) {
  const done = !!picked;
  return (
    <>
      {done ? <Lead title={tu.voted} tone="lime"><Sub role="status">{tu.votedSub}</Sub>{!remote && <Sub>{fill(tu.hasVoted, { n: g.voted, total: g.total })}</Sub>}</Lead>
        : <Lead title={read ? tu.readTitle : tu.voteTitle} tone="lime"><Sub>{read ? tu.readSub : onPick ? tu.voteHint : fill(tu.hasVoted, { n: g.voted, total: g.total })}</Sub></Lead>}
      <Split><Scene_ g={g} /><Answers items={g.cards ?? []} mine={g.mine} picked={picked} onPick={onPick} ownLabel={tu.yours} auto={tv} /></Split>
    </>
  );
}

/** Résultats de la scène : réponses classées par votes, auteur, points, House Censor et pénalités. */
function results(view: RoomView, g: UywViewData): RowItem[] {
  const all = (g.results ?? []).map((r, i) => ({ r, name: `${letter(i)}. ${r.text}` }));
  const ranked = [...all].sort((a, b) => b.r.voters.length - a.r.voters.length);
  const best = ranked[0]?.r.author && ranked[0].r.voters.length > 0 ? ranked[0].r.id : null;
  return ranked.map(({ r, name }) => {
    const a = r.author ? nameOf(view, r.author) : undefined;
    const censorVoters = r.author ? "" : r.voters.map((v) => nameOf(view, v)?.pseudo ?? "?").join(", ");
    return {
      id: r.id, avatar: a?.avatar, name, on: r.id === best,
      tags: [
        ...(r.author ? [{ text: a?.pseudo ?? "?" }] : [{ text: tu.censor, tone: "pink" as const }]),
        { text: votesLabel(r.voters.length) },
        ...(censorVoters ? [{ text: fill(tu.censorVoters, { names: censorVoters }) }] : []),
        { text: pointsLabel(r.points), tone: r.points < 0 ? "pink" as const : "lime" as const },
      ],
    };
  });
}

function Results({ view, g, tv, mine }: { view: RoomView; g: UywViewData; tv: boolean; mine?: boolean }) {
  const me = view.you.playerId ?? "";
  return (
    <>
      <Lead title={tu.results} tone="lime">{mine && g.gain && <Sub>{fill(tu.yourGain, { n: g.gain[me] ?? 0, rank: Object.values(g.scores).filter((x) => x > (g.scores[me] ?? 0)).length + 1, total: g.total })}</Sub>}</Lead>
      <Rows items={results(view, g)} autoScroll={tv} />
    </>
  );
}

/** Cadre commun : `Screen` (grand écran) ou scène téléphone ; même contenu dedans. */
function Frame({ view, g, screen, children }: { view: RoomView; g: UywViewData; screen: boolean; children: React.ReactNode }) {
  const done = g.phase === "done";
  const barOn = (g.phase === "action" && !g.iAnswered) || g.phase === "vote";
  return (
    <Scene screen={screen} code={view.code} roomLabel={t.roomLabel} title={done ? (screen ? tu.finalRanking : undefined) : header(g) || tu.gameName} corners={view.you.role === "host" ? 2 : 1}
      ring={done ? undefined : <PhaseTimer g={g} variant="ring" />} bar={barOn ? <PhaseTimer g={g} variant="bar" /> : undefined}>
      <p className="sr-only" role="status" aria-live="polite">{g.prompt?.text ?? g.game?.name}</p>
      {children}
    </Scene>
  );
}

/** Joueur qui agit : téléphone, ou PC / distanciel (`remote`) quand c'est à lui d'écrire ou de voter. */
function Play({ view, g, remote }: { view: RoomView; g: UywViewData; remote?: boolean }) {
  const isPlayer = g.iAnswered !== undefined;
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [g.gameIdx, g.round]);
  const choose = (id: string) => { setPick(id); buzz(); conn.send({ t: "play.act", name: "vote", data: { card: id } }); };
  let body: React.ReactNode;
  if (g.phase === "intro") body = <Intro g={g} />;
  else if (g.phase === "prompt") body = <Watching g={g} />;
  else if (g.phase === "action") body = <><Scene_ g={g} />{isPlayer ? <Writing g={g} remote={remote} /> : <Lead title={tu.writeTitle}><Sub>{fill(tu.wrote, { n: g.answered, total: g.total })}</Sub></Lead>}</>;
  else if (g.phase === "answers") body = <Voting g={g} read />;
  else if (g.phase === "vote") body = <Voting g={g} onPick={isPlayer && !g.iVoted ? choose : undefined} picked={g.myVote ?? pick} remote={remote} />;
  else if (g.phase === "results") body = <Results view={view} g={g} tv={false} mine />;
  else body = <FinalRanking rows={resultRows(view)} />;
  return <Frame view={view} g={g} screen={!!remote}>{body}</Frame>;
}

/** Écran principal : TV, ou PC / distanciel quand ce n'est pas à lui d'agir. */
function Watch({ view, g }: { view: RoomView; g: UywViewData }) {
  const tv = view.you.role === "display";
  let body: React.ReactNode;
  if (g.phase === "intro") body = <Intro g={g} />;
  else if (g.phase === "prompt") body = <Watching g={g} />;
  else if (g.phase === "action") body = <><Scene_ g={g} /><WritingWatch view={view} g={g} tv={tv} /></>;
  else if (g.phase === "answers") body = <Voting g={g} read tv={tv} />;
  else if (g.phase === "vote") body = <Voting g={g} tv={tv} />;
  else if (g.phase === "results") body = <Results view={view} g={g} tv={tv} />;
  else body = <FinalRanking rows={resultRows(view)} auto={tv} />;
  return <Frame view={view} g={g} screen>{body}</Frame>;
}

/** `big` = écran principal (TV, PC, distanciel) ; sinon téléphone. */
export function UywView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  if (!big) return <Play view={view} g={g} />;
  // Joueur sur grand écran (PC, tablette, distanciel) : il écrit et vote ici.
  const mustAct = view.you.role !== "display" && g.iAnswered !== undefined && ((g.phase === "action" && !g.iAnswered) || (g.phase === "vote" && !g.iVoted));
  return mustAct ? <Play view={view} g={g} remote /> : <Watch view={view} g={g} />;
}

/** Boutons de l'hôte pendant la partie : passer à la phase suivante, terminer. */
export function UywHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  const label = { intro: tu.startNow, prompt: tu.skip, action: tu.closeWrite, answers: tu.toVote, vote: tu.closeVote, results: tu.next }[g.phase];
  return (
    <>
      <Button onClick={cmd("skip")} style={order}>{label} ›</Button>
      <Button variant="ghost" onClick={cmd("end")} style={order}>{tu.endGame}</Button>
    </>
  );
}
