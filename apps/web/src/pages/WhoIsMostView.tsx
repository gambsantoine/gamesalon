import { useEffect, useState } from "react";
import type { RoomView } from "@canape/core";
import { conn } from "../net";
import { t, tw } from "../i18n";
import { Avatar } from "../avatar";
import { Timer } from "../Timer";
import { Button, Prompt, Screen } from "../ds";
import { OptionCard, OptionCards, Pill, Pills, TextField } from "../ds/form";
import { PlayerTile, RankList, RankRow, TileGrid } from "../ds/who";
import { PhoneWait } from "./QuizView";

/** Ce que « Qui est le plus… ? » envoie à chaque rôle (voir `whoIsMostGame.view`). Jamais les votes individuels. */
export interface WhoViewData {
  phase: "vote" | "results" | "done";
  index: number; mode: "kids" | "normal" | "spicy"; question: string;
  startedAt: number; endsAt: number; voteSeconds: number; allowSkip: boolean;
  skips: number; voted: number; total: number; candidates: string[]; selfVote?: boolean;
  top?: { rank: number; playerId: string; votes: number }[];
  publicVotes?: boolean; voters?: Record<string, string[]>;
  iVoted?: boolean; myVote?: string | null; iSkipped?: boolean;
  votedIds?: string[];
}

const dataOf = (view: RoomView) => view.game?.view as WhoViewData | undefined;
const MEDAL = ["#FFD23D", "#C9D1E8", "#E49B5B"];
const nameOf = (view: RoomView, id: string) => view.players.find((p) => p.playerId === id);
const votesLabel = (n: number) => (n === 1 ? tw.votesOne : tw.votesMany).replace("{n}", String(n));
const countLabel = (g: WhoViewData) => tw.waitVotes.replace("{n}", String(g.voted)).replace("{total}", String(g.total));
const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };

/** Texte d'état (barre du bas de l'écran principal, annonces). */
export function whoStatus(view: RoomView): string | null {
  const g = dataOf(view);
  if (!g) return null;
  if (g.phase === "vote") return countLabel(g);
  if (g.phase === "results") return tw.statusResults;
  return null;
}

/** Chrono du vote (rien si sans limite de temps) ou du résultat. */
function WhoTimer({ g, variant }: { g: WhoViewData; variant: "ring" | "bar" }) {
  if (g.phase === "done" || (g.phase === "vote" && g.endsAt <= 0)) return null;
  const total = g.phase === "results" ? Math.max(1, g.endsAt - g.startedAt) : g.voteSeconds * 1000;
  return <Timer endsAt={g.endsAt} totalMs={total} active tone={g.phase === "vote" ? "active" : "passive"} variant={variant} size="max(44px, calc(64 * var(--s)))" />;
}

/**
 * Tous les écrans du vote, tous les rôles : le rôle décide quoi montrer (voter, observer, résultats), la disposition comment.
 * Grand écran (`big`) : cadre `Screen` (code, chrono, repère) ; téléphone : le cadre est celui de l'application.
 */
export function WhoIsMostView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  const me = view.you.playerId;
  const [sent, setSent] = useState<string | null>(null); // anti double-appui
  const [choice, setChoice] = useState<string | null>(null); // téléphone, 7 joueurs ou +: on choisit puis on confirme (évite le vote par erreur)
  useEffect(() => { setSent(null); setChoice(null); }, [g?.index]);
  if (!g) return null;
  const wide = !!big;
  const canVote = g.phase === "vote" && g.iVoted === false && !sent;
  const hasVoted = g.phase === "vote" && (g.iVoted === true || !!sent);
  const observer = g.iVoted === undefined;
  const targets = canVote ? g.candidates.filter((id) => g.selfVote || id !== me) : g.candidates;
  const vote = (id: string) => { setSent(id); buzz(); conn.send({ t: "play.act", name: "vote", data: { target: id } }); };
  const confirm = !big && targets.length > 6;
  const skipBtn = canVote && g.allowSkip && (g.iSkipped
    ? <p className="ds-t-small" style={{ margin: 0, color: "var(--ds-soft)" }}>{tw.passed.replace("{n}", String(g.skips)).replace("{total}", String(g.total))}</p>
    : <Button variant="ghost" onClick={() => conn.send({ t: "play.act", name: "skip" })}>{tw.pass}</Button>);

  let body: React.ReactNode, announce = g.question;
  if (g.phase === "results") {
    announce = `${tw.results}. ${g.question}`;
    const top = g.top ?? [];
    body = top.length === 0 ? <p className="ds-t-sub" role="status" style={{ margin: 0, color: "var(--ds-soft)" }}>{tw.nobody}</p> : (
      <RankList label={tw.results}>
        {top.map((r) => {
          const p = nameOf(view, r.playerId);
          return <RankRow key={r.playerId} rank={r.rank} color={MEDAL[r.rank - 1] ?? MEDAL[2]!} avatar={p?.avatar ?? r.playerId} name={p?.pseudo ?? "?"} tag={r.playerId === me ? tw.you : undefined} value={votesLabel(r.votes)} sub={g.voters?.[r.playerId]?.map((v) => nameOf(view, v)?.pseudo ?? "?").join(", ")} />;
        })}
      </RankList>
    );
  } else if (hasVoted) {
    announce = tw.voted;
    body = (
      <div className="who-done">
        <Avatar seed={nameOf(view, g.myVote ?? sent ?? "")?.avatar ?? "x"} size={72} />
        <h2 className="ds-t-title" style={{ margin: 0, color: "var(--ds-lime)" }}>{tw.voted}</h2>
        <p className="ds-t-body" style={{ margin: 0, color: "var(--ds-soft)" }}>{tw.votedSub}</p>
        {!wide && <p className="ds-t-body" style={{ margin: 0, fontWeight: 700 }}>{countLabel(g)}</p>}
      </div>
    );
  } else if (observer && !wide) {
    body = <PhoneWait />;
  } else if (g.phase === "vote") {
    const done = new Set(g.votedIds ?? []);
    body = (
      <>
        <p className="ds-t-sub" style={{ margin: 0, color: canVote ? "var(--ds-lime)" : "var(--ds-soft)" }}>{canVote ? tw.voteFor : tw.anonymous}</p>
        <TileGrid n={targets.length} autoScroll={view.you.role === "display"} label={countLabel(g)}>
          {targets.map((id) => {
            const p = nameOf(view, id);
            return <PlayerTile key={id} avatar={p?.avatar ?? id} name={p?.pseudo ?? "?"} tag={id === me ? tw.you : undefined} done={done.has(id) || choice === id} dim={!!g.votedIds && !done.has(id)} onClick={canVote ? () => (confirm ? setChoice(id) : vote(id)) : undefined} />;
          })}
        </TileGrid>
        {canVote && confirm && <Button disabled={!choice} onClick={() => choice && vote(choice)}>{tw.confirmVote}</Button>}
      </>
    );
  }
  const content = (
    <>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {!wide && canVote && <WhoTimer g={g} variant="bar" />}
      {!wide && <p className="ds-t-small" style={{ margin: 0, color: "var(--ds-soft)", fontWeight: 700 }}>{tw.question} {g.index + 1}</p>}
      <Prompt text={g.question} />
      {body}
      {skipBtn}
    </>
  );
  if (!wide) return <div className="ds-screen"><main className="ds-body">{content}</main></div>;
  return (
    <Screen code={view.code} roomLabel={t.roomLabel} title={`${tw.question} ${g.index + 1} · ${whoModeLabel(g.mode)}`} timer={<WhoTimer g={g} variant="ring" />}>
      {content}
    </Screen>
  );
}

// ---- Réglages avant le lancement (hôte) ----------------------------------------------------------------------------------------------
export interface WhoOptions { mode: "kids" | "normal" | "spicy"; voteSeconds: number; allowSkip: boolean; publicVotes: boolean; categories?: string[] }

/** Catégories du mode Spicy (mêmes identifiants que `content/questions/spicy.json`). */
export const WHO_CATEGORIES = [
  { id: "sexe", label: "Séduction", emoji: "💘" }, { id: "trahison", label: "Trahison", emoji: "🗡️" }, { id: "argent", label: "Argent", emoji: "💸" },
  { id: "alcool", label: "Alcool", emoji: "🍺" }, { id: "caractere", label: "Caractère", emoji: "😤" },
  { id: "intime", label: "Intime", emoji: "🍑" }, { id: "trash", label: "Trash", emoji: "🗑️" }, { id: "discorde", label: "Discorde", emoji: "🔥" }, { id: "con", label: "Les plus cons", emoji: "🤪" },
] as const;
const ALL_CATEGORIES = WHO_CATEGORIES.map((c) => c.id) as string[];

export function useWhoOptions() {
  const [mode, setMode] = useState<WhoOptions["mode"]>("normal");
  const [voteSeconds, setVoteSeconds] = useState(20);
  const [allowSkip, setAllowSkip] = useState(true);
  const [publicVotes, setPublicVotes] = useState(false);
  const [categories, setCategories] = useState<string[]>(ALL_CATEGORIES);
  // Les catégories ne comptent qu'en Spicy ; toutes cochées = pas de filtre.
  const options: WhoOptions = { mode, voteSeconds, allowSkip, publicVotes, ...(mode === "spicy" ? { categories } : {}) };
  return { mode, setMode, voteSeconds, setVoteSeconds, allowSkip, setAllowSkip, publicVotes, setPublicVotes, categories, setCategories, options };
}

export const whoModeLabel = (m: WhoOptions["mode"]) => (m === "kids" ? tw.kids : m === "spicy" ? tw.spicy : tw.normal);

const MODES: { id: WhoOptions["mode"]; name: string; sub: string; emoji: string; color: string }[] = [
  { id: "kids", name: tw.kids, sub: tw.kidsSub, emoji: "🧸", color: "#3DDCFF" },
  { id: "normal", name: tw.normal, sub: tw.normalSub, emoji: "😄", color: "#FFB43D" },
  { id: "spicy", name: tw.spicy, sub: tw.spicySub, emoji: "🌶️", color: "#FF5C9D" },
];

/** Mode, durée du vote et option « passer ». `full` = plein écran téléphone (la zone défile). */
export function WhoSetup({ o, full, players }: { o: ReturnType<typeof useWhoOptions>; full?: boolean; players?: number }) {
  const cur = o.categories.length ? o.categories : ALL_CATEGORIES;
  return (
    <div className="who-setup" data-full={full ? "true" : undefined}>
      <OptionCards label={tw.mode}>
        {MODES.map((m) => <OptionCard key={m.id} on={o.mode === m.id} color={m.color} emoji={m.emoji} title={m.name} sub={m.sub} onClick={() => o.setMode(m.id)} />)}
      </OptionCards>
      {o.mode === "spicy" && <p role="note" className="ds-t-body" style={{ margin: 0, fontWeight: 700, color: "var(--ds-pink)" }}>{tw.spicyWarn}</p>}
      {o.mode === "spicy" && (
        <div className="who-group">
          <span className="ds-t-body" style={{ fontWeight: 700, color: "var(--ds-soft)" }}>{tw.categories}</span>
          <Pills label={tw.categories}>
            {WHO_CATEGORIES.map((c) => {
              const on = cur.includes(c.id);
              // Au moins une catégorie reste cochée : sinon il n'y aurait plus de question.
              return <Pill key={c.id} on={on} onClick={() => o.setCategories(on ? (cur.length > 1 ? cur.filter((x) => x !== c.id) : cur) : [...cur, c.id])}><span aria-hidden>{c.emoji}</span> {c.label}</Pill>;
            })}
          </Pills>
          <span className="ds-t-small" style={{ color: "var(--ds-soft)" }}>{tw.categoriesHint}</span>
        </div>
      )}
      <div className="who-group">
        <span className="ds-t-body" style={{ fontWeight: 700, color: "var(--ds-soft)" }}>{tw.voteTime}</span>
        <Pills label={tw.voteTime} radio>
          {[10, 20, 30, 0].map((n) => <Pill key={n} radio on={o.voteSeconds === n} onClick={() => o.setVoteSeconds(n)}>{n === 0 ? tw.noLimit : tw.seconds.replace("{n}", String(n))}</Pill>)}
        </Pills>
      </div>
      <label className="who-check-row ds-t-body">
        <input type="checkbox" checked={o.allowSkip} onChange={(e) => o.setAllowSkip(e.target.checked)} />
        {tw.allowSkip}
      </label>
      <label className="who-check-row ds-t-body">
        <input type="checkbox" checked={o.publicVotes} onChange={(e) => o.setPublicVotes(e.target.checked)} />
        {tw.publicVotes}
      </label>
      {players !== undefined && players < 3 && <p role="status" className="ds-t-body" style={{ margin: 0, fontWeight: 700, color: "#FFB43D" }}>{tw.minPlayers}</p>}
    </div>
  );
}

/** Boutons de l'hôte pendant la partie : clore le vote, autre question, question suivante, terminer. */
export function WhoHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  return (
    <>
      <Button style={order} onClick={cmd("skip")}>{g.phase === "vote" ? tw.closeVote : tw.nextQuestion} ›</Button>
      {g.phase === "vote" && <Button variant="ghost" style={order} onClick={cmd("newquestion")}>{tw.otherQuestion}</Button>}
      <Button variant="ghost" style={order} onClick={cmd("end")}>{tw.endGame}</Button>
    </>
  );
}

/** Lobby : chaque joueur peut proposer jusqu'à 2 questions, anonymes, posées pendant la partie. */
export function SuggestBox({ view }: { view: RoomView }) {
  const [text, setText] = useState("");
  const s = view.suggest ?? { mine: 0, total: 0, max: 2 };
  const left = Math.max(0, s.max - s.mine);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 8 || left === 0) return;
    conn.send({ t: "suggest", text: text.trim() });
    setText("");
  };
  const soft = { margin: 0, color: "var(--ds-soft)" };
  return (
    <section aria-label={tw.suggestTitle} className="who-card">
      <p className="ds-t-sub" style={{ margin: 0 }}>💡 {tw.suggestTitle}</p>
      <p className="ds-t-small" style={soft}>{tw.suggestSub}</p>
      {left > 0 ? (
        <form onSubmit={send} style={{ display: "flex", gap: 8 }}>
          <TextField value={text} onChange={(e) => setText(e.target.value)} maxLength={100} minLength={8} placeholder={tw.suggestPlaceholder} aria-label={tw.suggestTitle} style={{ flex: 1 }} />
          <Button type="submit" disabled={text.trim().length < 8}>{tw.suggestSend}</Button>
        </form>
      ) : <p className="ds-t-body" style={{ margin: 0, fontWeight: 700, color: "var(--ds-lime)" }}>{tw.suggestDone}</p>}
      {left > 0 && s.mine > 0 && <p className="ds-t-small" style={soft}>{tw.suggestLeft.replace("{n}", String(left))}</p>}
      {s.total > 0 && <p className="ds-t-small" style={soft}>{tw.suggestCount.replace("{n}", String(s.total))}</p>}
    </section>
  );
}
