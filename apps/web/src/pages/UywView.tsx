import { useEffect, useState } from "react";
import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { t, tu } from "../i18n";
import { Timer } from "../Timer";
import { Button, ChoiceCard, Choices, PlayerList } from "../ds";
import { Blank, Clip, Headline, Lead, Rows, Scene, Steps, Sub, TextArea, type RowItem } from "../ds/undercover";

/**
 * « Use Your Words » : chaque jeu se déroule toujours dans le même sens
 *   intro → [ présentation → action des joueurs → réponses → vote → résultats ] × manches → jeu suivant.
 * Cette vue ne connaît aucun jeu en particulier : elle affiche l'énoncé, la saisie, les cartes et les résultats.
 * Rien n'est partagé avec « Le Grand Vote ».
 */
export interface UywViewData {
  phase: "intro" | "prompt" | "action" | "answers" | "vote" | "results" | "done";
  gameIdx: number; games: number; round: number; rounds: number;
  game: { id: string; name: string; emoji: string; tagline: string; rules: string[]; maxAnswer: number; introVideo?: string } | null;
  prompt: { text: string; before?: string; after?: string; image?: string; video?: string } | null;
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
const fill = (s: string, v: Record<string, number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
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

/** Vidéo : la séquence de la manche est toujours muette ; la vidéo d'explication a une voix (retombe en muet si le navigateur refuse le son). */
function Video({ src, voice }: { src: string; voice?: boolean }) {
  return <video key={src} src={src} autoPlay playsInline muted={!voice} loop={!voice} controls={false} aria-hidden={!voice}
    onLoadedData={(e) => { const v = e.currentTarget; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); }} />;
}

/** L'énoncé de la manche : début + zone à remplir (ou la réponse, si on la donne) + fin. Sans sous-titre, le texte brut. */
function PromptText({ g }: { g: UywViewData }) {
  const p = g.prompt;
  if (!p) return null;
  const text = p.text;
  return (
    <>
      {(p.video || p.image) && <Clip>{p.video ? <Video src={p.video} /> : <img src={p.image} alt="" />}</Clip>}
      <Headline text={text}>
        {p.before === undefined ? text : <>{p.before && <>{p.before} </>}<Blank />{p.after && <> {p.after}</>}</>}
      </Headline>
    </>
  );
}

const cards = (g: UywViewData, onPick?: (id: string) => void, picked?: string | null) => {
  const mine = new Set(g.mine ?? []);
  return (
    <Choices>
      {(g.cards ?? []).map((c) => {
        const own = mine.has(c.id);
        return <ChoiceCard key={c.id} text={own ? `${c.text} (${tu.yours})` : c.text} state={picked === c.id ? "picked" : "idle"} onClick={onPick && !own && !picked ? () => onPick(c.id) : undefined} />;
      })}
    </Choices>
  );
};

function results(view: RoomView, g: UywViewData): RowItem[] {
  return (g.results ?? []).map((r) => {
    const a = r.author ? nameOf(view, r.author) : undefined;
    return { id: r.id, avatar: a?.avatar, name: r.text, tags: [{ text: `${a ? a.pseudo : tu.decoy} · ${votesLabel(r.voters.length)}` }, { text: pointsLabel(r.points), tone: r.points < 0 ? "pink" : "lime" }] };
  });
}

function ranking(view: RoomView, g: UywViewData): RowItem[] {
  return Object.entries(g.scores).sort((a, b) => b[1] - a[1]).map(([id, pts], i) => {
    const p = nameOf(view, id);
    return { id, avatar: p?.avatar ?? id, name: `${i + 1}. ${p?.pseudo ?? "?"}${id === view.you.playerId ? ` (${tu.you})` : ""}`, tags: [{ text: String(pts), tone: "lime" as const }] };
  });
}

/** Saisie de la réponse (joueur). Une seule réponse par manche. */
function AnswerBox({ g, remote }: { g: UywViewData; remote?: boolean }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const max = g.game?.maxAnswer ?? 60;
  useEffect(() => { setText(""); setSent(false); }, [g.gameIdx, g.round]); // nouvelle manche : on repart de zéro
  if (g.iAnswered || sent) return <Lead title={tu.sent} tone="lime"><Sub>{tu.sentSub}</Sub>{!remote && <Sub>{fill(tu.answered, { n: g.answered, total: g.total })}</Sub>}</Lead>;
  const submit = () => {
    if (!text.trim()) return;
    setSent(true); buzz();
    conn.send({ t: "play.act", name: "answer", data: { text } });
  };
  return <TextArea value={text} onChange={setText} onSubmit={submit} placeholder={tu.placeholder} send={tu.send} max={max} hint={fill(tu.charsLeft, { n: max - text.length })} />;
}

function Intro({ g }: { g: UywViewData }) {
  if (!g.game) return null;
  return (
    <>
      {g.game.introVideo ? <Clip><Video src={g.game.introVideo} voice /></Clip> : <span className="ds-emoji" aria-hidden>{g.game.emoji}</span>}
      <Lead title={g.game.name}><Sub>{fill(tu.game, { n: g.gameIdx + 1, total: g.games })}</Sub><p className="ds-t-sub ds-balance" style={{ margin: 0, color: "var(--ds-lime)" }}>{g.game.tagline}</p></Lead>
      <Steps items={g.game.rules} />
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
  const me = view.you.playerId;
  let body: React.ReactNode;
  if (g.phase === "intro") body = <Intro g={g} />;
  else if (g.phase === "prompt") body = <PromptText g={g} />;
  else if (g.phase === "action") body = <><PromptText g={g} />{isPlayer && <AnswerBox g={g} remote={remote} />}</>;
  else if (g.phase === "answers") body = <><Lead title={tu.answersTitle} tone="lime"><Sub>{tu.answersSub}</Sub></Lead><PromptText g={g} />{cards(g)}</>;
  else if (g.phase === "vote") {
    const done = g.iVoted || pick;
    body = <><PromptText g={g} />{done
      ? <Lead title={tu.voted} tone="lime"><Sub role="status">{tu.votedSub}</Sub>{!remote && <Sub>{fill(tu.waitVotes, { n: g.voted, total: g.total })}</Sub>}</Lead>
      : <><Sub>{tu.voteTitle} · {tu.voteHint}</Sub>{cards(g, isPlayer ? choose : undefined, g.myVote ?? pick)}</>}</>;
  } else if (g.phase === "results") body = <>
    <Lead title={tu.results} tone="lime">{me && g.gain && <Sub>{fill(tu.yourGain, { n: g.gain[me] ?? 0 })}</Sub>}</Lead>
    <PromptText g={g} /><Rows items={results(view, g)} /><Sub>{tu.ranking}</Sub><Rows items={ranking(view, g)} />
  </>;
  else body = <><Lead title={tu.finalRanking} tone="lime" /><Rows items={ranking(view, g)} /></>;
  return <Frame view={view} g={g} screen={!!remote}>{body}</Frame>;
}

/** Écran principal : TV, ou PC / distanciel quand ce n'est pas à lui d'agir. */
function Watch({ view, g }: { view: RoomView; g: UywViewData }) {
  const tv = view.you.role === "display";
  const who = g.phase === "action" ? new Set(g.answeredIds) : g.phase === "vote" ? new Set(g.votedIds) : null;
  let body: React.ReactNode;
  if (g.phase === "intro") body = <Intro g={g} />;
  else if (g.phase === "prompt") body = <PromptText g={g} />;
  else if (g.phase === "action") body = <PromptText g={g} />;
  else if (g.phase === "answers" || g.phase === "vote") body = <><PromptText g={g} />{cards(g)}</>;
  else if (g.phase === "results") body = <><PromptText g={g} /><Rows items={results(view, g)} autoScroll={tv} /></>;
  else body = <><Lead title={tu.finalRanking} /><Rows items={ranking(view, g)} autoScroll={tv} /></>;
  return (
    <Frame view={view} g={g} screen>
      {body}
      {who && <PlayerList players={view.players} markIds={who} offIds={new Set(view.players.filter((p) => !who.has(p.playerId)).map((p) => p.playerId))} autoScroll={tv} />}
    </Frame>
  );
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
