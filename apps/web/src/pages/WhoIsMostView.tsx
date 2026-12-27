import { useEffect, useState } from "react";
import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { tw } from "../i18n";
import { Avatar } from "../avatar";
import { Timer } from "../Timer";
import { fz, u } from "../display";
import { Stage, stagePx } from "../Stage";
import { PhoneWait } from "./QuizView";

/** Ce que « Qui est le plus… ? » envoie à chaque rôle (voir `whoIsMostGame.view`). Jamais les votes individuels. */
export interface WhoViewData {
  phase: "vote" | "results" | "done";
  index: number; mode: "kids" | "normal" | "spicy"; question: string;
  startedAt: number; endsAt: number; voteSeconds: number; allowSkip: boolean;
  skips: number; voted: number; total: number; candidates: string[]; selfVote?: boolean;
  top?: { rank: number; playerId: string; votes: number }[];
  iVoted?: boolean; myVote?: string | null; iSkipped?: boolean;
  votedIds?: string[];
}

const dataOf = (view: RoomView) => view.game?.view as WhoViewData | undefined;
const display: React.CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
const MEDAL = ["#FFD23D", "#C9D1E8", "#E49B5B"];
const nameOf = (view: RoomView, id: string) => view.players.find((p) => p.playerId === id);
const votesLabel = (n: number) => (n === 1 ? tw.votesOne : tw.votesMany).replace("{n}", String(n));
/** Au-delà, les tuiles ne tiennent plus sur un téléphone : liste déroulante. */
const SELECT_ABOVE = 6;
const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };

/** Texte d'état (barre du bas de l'écran principal, annonces). */
export function whoStatus(view: RoomView): string | null {
  const g = dataOf(view);
  if (!g) return null;
  if (g.phase === "vote") return tw.waitVotes.replace("{n}", String(g.voted)).replace("{total}", String(g.total));
  if (g.phase === "results") return tw.statusResults;
  return null;
}

function WhoTimer({ g, variant }: { g: WhoViewData; variant: "ring" | "pill" | "bar" }) {
  if (g.phase === "vote" && g.endsAt <= 0) return null; // sans limite de temps
  const total = g.phase === "results" ? Math.max(1, g.endsAt - g.startedAt) : g.voteSeconds * 1000;
  return <Timer endsAt={g.endsAt} totalMs={total} active={g.phase !== "done"} tone={g.phase === "vote" ? "active" : "passive"} variant={variant} />;
}

/** Taille d'une question selon sa longueur (100 car. max) : grande si courte, jamais rognée si longue. */
const qSize = (q: string, steps: [number, number, number]) => (q.length <= 45 ? steps[0] : q.length <= 75 ? steps[1] : steps[2]);
const wrap: React.CSSProperties = { overflowWrap: "anywhere" };

/** Top 3 : rang, joueur et nombre de votes. `big` = écran principal (tailles en u), sinon téléphone. */
function TopList({ view, g, big }: { view: RoomView; g: WhoViewData; big?: boolean }) {
  const top = g.top ?? [];
  if (top.length === 0) return <p className="font-display text-2xl font-extrabold text-soft" role="status">{tw.nobody}</p>;
  const medal = (rank: number): React.CSSProperties => big
    ? { ...display, width: u(48), height: u(48), fontSize: fz(26), background: MEDAL[rank - 1] }
    : { ...display, width: "2rem", height: "2rem", background: MEDAL[rank - 1] };
  return (
    <ol className="m-0 flex w-full list-none flex-col items-stretch p-0" style={{ maxWidth: big ? u(860) : undefined, gap: big ? u(12) : ".6rem" }} aria-label={tw.results}>
      {top.map((r) => {
        const p = nameOf(view, r.playerId);
        const mine = r.playerId === view.you.playerId;
        const votes = <span className="font-display font-extrabold text-lime" style={{ ...display, fontSize: big ? fz(28) : "1rem", whiteSpace: "nowrap" }}>{votesLabel(r.votes)}</span>;
        return (
          <li key={r.playerId} className="flex items-center rounded-[1.25rem] bg-card text-left" style={{ borderLeft: `.5rem solid ${MEDAL[r.rank - 1]}`, gap: big ? u(16) : ".6rem", padding: big ? `${u(10)} ${u(18)}` : ".5rem .7rem" }}>
            <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-display font-extrabold text-ink" style={medal(r.rank)}>{r.rank}</span>
            <Avatar seed={p?.avatar ?? r.playerId} size={big ? stagePx(56) : 40} />
            <span className="min-w-0 flex-1 font-display font-extrabold leading-tight" style={{ ...display, ...wrap, fontSize: big ? fz(30) : "1.05rem" }}>
              {p?.pseudo ?? "?"}{mine && <span className="ml-2 font-bold text-soft" style={{ fontSize: ".7em" }}>({tw.you})</span>}
              {!big && <span className="block">{votes}</span>}
            </span>
            {big && votes}
          </li>
        );
      })}
    </ol>
  );
}

function PhoneWho({ view, g }: { view: RoomView; g: WhoViewData }) {
  const me = view.you.playerId;
  const isPlayer = g.iVoted !== undefined;
  const [sent, setSent] = useState<string | null>(null); // anti double-appui
  const open = isPlayer && g.phase === "vote" && !g.iVoted && !sent;
  const [choice, setChoice] = useState("");
  // Nouvelle question sur le même écran : on repart de zéro.
  useEffect(() => { setSent(null); setChoice(""); }, [g.index]);
  const targets = g.candidates.filter((id) => g.selfVote || id !== me);
  const counter = `${tw.question} ${g.index + 1}`;
  const pickTarget = (id: string) => {
    if (!open) return;
    setSent(id); buzz();
    conn.send({ t: "play.act", name: "vote", data: { target: id } });
  };
  const qFont = ["1.6rem", "1.4rem", "1.15rem"][[45, 75].filter((n) => g.question.length > n).length];
  const header = <><p className="m-0 text-sm font-bold text-soft">{counter}</p><h1 className="m-0 font-display font-extrabold leading-[1.15]" style={{ ...wrap, fontSize: qFont }}>{g.question}</h1></>;
  let body: React.ReactNode, announce = g.question;
  if (g.phase === "results") {
    announce = `${tw.results}. ${g.question}`;
    body = <><p className="m-0 font-display text-lg font-extrabold text-lime">{tw.results}</p><TopList view={view} g={g} /></>;
  } else if (!isPlayer) {
    body = <PhoneWait />;
  } else if (g.iVoted || sent) {
    announce = tw.voted;
    body = (
      <div className="my-auto flex flex-col items-center gap-2 py-3 text-center">
        <Avatar seed={nameOf(view, g.myVote ?? sent ?? "")?.avatar ?? "x"} size={72} />
        <h2 className="m-0 font-display text-2xl font-extrabold text-lime">{tw.voted}</h2>
        <p className="m-0 text-base text-soft">{tw.votedSub}</p>
        <p className="m-0 font-bold">{tw.waitVotes.replace("{n}", String(g.voted)).replace("{total}", String(g.total))}</p>
      </div>
    );
  } else if (g.candidates.length > SELECT_ABOVE) {
    body = (
      <div className="flex flex-col gap-2.5">
        <label htmlFor="who-target" className="text-sm text-soft">{tw.voteFor}</label>
        <div className="flex items-center gap-2.5">
          {choice && <Avatar seed={nameOf(view, choice)?.avatar ?? choice} size={48} />}
          <select id="who-target" value={choice} onChange={(e) => setChoice(e.target.value)} className="min-h-12 w-full min-w-0 rounded-[1.1rem] border-2 border-line2 bg-card px-3 text-base font-bold text-[#F6F3FF] outline-none focus:border-lime">
            <option value="" disabled>{tw.choose}</option>
            {targets.map((id) => <option key={id} value={id}>{nameOf(view, id)?.pseudo ?? "?"}{id === me ? ` (${tw.you})` : ""}</option>)}
          </select>
        </div>
        <button type="button" disabled={!open || !choice} onClick={() => pickTarget(choice)} className="btn-lime min-h-12 px-6 py-2.5 text-lg">{tw.confirmVote}</button>
      </div>
    );
  } else {
    body = (
      <>
        <p className="m-0 text-sm text-soft">{tw.voteFor}</p>
        <div className={`grid content-start gap-2 ${targets.length <= 4 ? "grid-cols-1" : "grid-cols-2"}`} role="group" aria-label={tw.voteFor}>
          {targets.map((id) => {
            const p = nameOf(view, id);
            return (
              <button key={id} type="button" disabled={!open} onClick={() => pickTarget(id)} className="flex min-h-[3.25rem] items-center gap-2 rounded-[1rem] bg-card px-2 py-1.5 text-left font-bold active:scale-[.98] disabled:opacity-50">
                <Avatar seed={p?.avatar ?? id} size={36} />
                <span className="min-w-0 flex-1 font-display text-base font-extrabold leading-tight" style={wrap}>{p?.pseudo ?? "?"}{id === me && <span className="ml-1 text-xs font-bold text-soft">({tw.you})</span>}</span>
              </button>
            );
          })}
        </div>
      </>
    );
  }
  const canSkip = open && g.allowSkip;
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-2.5">
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {g.phase === "vote" && open && <WhoTimer g={g} variant="bar" />}
      {header}
      {body}
      {canSkip && (g.iSkipped
        ? <p className="m-0 text-center text-sm text-soft">{tw.passed.replace("{n}", String(g.skips)).replace("{total}", String(g.total))}</p>
        : <button type="button" className="btn-ghost shrink-0 self-center px-5 py-2" onClick={() => conn.send({ t: "play.act", name: "skip" })}>{tw.pass}</button>)}
    </div>
  );
}

/** Écran principal (TV) et joueur sur grand écran (PC, tablette, distanciel) : même mise en page, les tuiles sont cliquables pour qui vote. */
function BigWho({ view, g }: { view: RoomView; g: WhoViewData }) {
  const me = view.you.playerId;
  const voted = new Set(g.votedIds ?? []);
  const [sent, setSent] = useState<string | null>(null); // anti double-clic
  useEffect(() => setSent(null), [g.index]);
  const canVote = view.you.role !== "display" && g.phase === "vote" && g.iVoted === false && !sent;
  const timed = g.phase === "results" || g.endsAt > 0;
  const ring = timed && g.phase !== "done" ? <Timer endsAt={g.endsAt} totalMs={g.phase === "results" ? Math.max(1, g.endsAt - g.startedAt) : g.voteSeconds * 1000} active tone={g.phase === "vote" ? "active" : "passive"} variant="ring" size={`max(3rem, ${u(72)})`} /> : null;
  const count = tw.waitVotes.replace("{n}", String(g.voted)).replace("{total}", String(g.total));
  const targets = canVote ? g.candidates.filter((id) => g.selfVote || id !== me) : g.candidates;
  const n = targets.length;
  const cols = n <= 4 ? n : n <= 9 ? 3 : n <= 16 ? 4 : 6;
  const av = n <= 8 ? 64 : n <= 16 ? 48 : 40;
  const q = g.question;
  const vote = (id: string) => { setSent(id); buzz(); conn.send({ t: "play.act", name: "vote", data: { target: id } }); };
  return (
    <Stage view={view} label={`${tw.question} ${g.index + 1} · ${whoModeLabel(g.mode)}`} timer={ring}>
      <p className="sr-only" role="status" aria-live="polite">{g.phase === "vote" ? q : `${tw.results}. ${q}`}</p>
      <h1 style={{ ...display, ...wrap, margin: 0, maxWidth: u(1100), fontSize: fz(g.phase === "vote" ? qSize(q, [64, 52, 42]) - (n > 12 ? 10 : 0) : qSize(q, [48, 40, 34])), lineHeight: 1.1, fontWeight: 800, letterSpacing: "-.02em" }}>{q}</h1>
      {g.phase === "vote" && (
        <>
          <ul className="m-0 grid w-full list-none p-0" style={{ gap: u(10), maxWidth: u(cols * 360), gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} aria-label={count}>
            {targets.map((id) => {
              const p = nameOf(view, id);
              const done = voted.has(id);
              const body = (
                <>
                  <span className="relative shrink-0"><Avatar seed={p?.avatar ?? id} size={stagePx(av)} />{done && <span aria-hidden className="absolute -right-1 -top-1 grid place-items-center rounded-full bg-lime font-extrabold text-ink" style={{ width: u(26), height: u(26), fontSize: fz(16) }}>✓</span>}</span>
                  <span className="min-w-0 flex-1 text-left font-display font-extrabold leading-tight" style={{ ...display, ...wrap, fontSize: fz(n <= 8 ? 24 : n <= 16 ? 20 : 18) }}>{p?.pseudo ?? "?"}{id === me && <span className="ml-1 font-bold text-soft" style={{ fontSize: ".7em" }}>({tw.you})</span>}</span>
                </>
              );
              const cls = "flex h-full w-full items-center rounded-[1.1rem] bg-card";
              const st = { gap: u(10), padding: `${u(6)} ${u(12)}`, minHeight: "2.75rem", alignContent: "center", opacity: g.votedIds && !done ? .6 : 1 };
              return <li key={id}>{canVote ? <button type="button" onClick={() => vote(id)} className={`${cls} active:scale-[.98] hover:bg-[#2d2470]`} style={st}>{body}</button> : <div className={cls} style={st}>{body}</div>}</li>;
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <p style={{ ...display, margin: 0, fontSize: fz(22), fontWeight: 800, color: "#C6FF3D" }}>{canVote ? tw.voteFor : g.iVoted !== undefined ? tw.voted : `${count} · ${tw.anonymous}`}</p>
            {canVote && g.allowSkip && <button type="button" className="btn-ghost shrink-0 px-5 py-2" onClick={() => conn.send({ t: "play.act", name: "skip" })}>{tw.pass}</button>}
          </div>
        </>
      )}
      {g.phase === "results" && <TopList view={view} g={g} big />}
    </Stage>
  );
}

/** `big` = écran principal ; sinon téléphone. */
export function WhoIsMostView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  return big ? <BigWho view={view} g={g} /> : <PhoneWho view={view} g={g} />;
}

// ---- Réglages avant le lancement (hôte) ----------------------------------------------------------------------------------------------
export interface WhoOptions { mode: "kids" | "normal" | "spicy"; voteSeconds: number; allowSkip: boolean; categories?: string[] }

/** Catégories du mode Spicy (mêmes identifiants que `content/questions/spicy.json`). */
export const WHO_CATEGORIES = [
  { id: "sexe", label: "Séduction", emoji: "💘" }, { id: "trahison", label: "Trahison", emoji: "🗡️" }, { id: "argent", label: "Argent", emoji: "💸" },
  { id: "alcool", label: "Alcool", emoji: "🍺" }, { id: "caractere", label: "Caractère", emoji: "😤" },
] as const;
const ALL_CATEGORIES = WHO_CATEGORIES.map((c) => c.id) as string[];

export function useWhoOptions() {
  const [mode, setMode] = useState<WhoOptions["mode"]>("normal");
  const [voteSeconds, setVoteSeconds] = useState(20);
  const [allowSkip, setAllowSkip] = useState(true);
  const [categories, setCategories] = useState<string[]>(ALL_CATEGORIES);
  // Les catégories ne comptent qu'en Spicy ; toutes cochées = pas de filtre.
  const options: WhoOptions = { mode, voteSeconds, allowSkip, ...(mode === "spicy" ? { categories } : {}) };
  return { mode, setMode, voteSeconds, setVoteSeconds, allowSkip, setAllowSkip, categories, setCategories, options };
}

export const whoModeLabel = (m: WhoOptions["mode"]) => (m === "kids" ? tw.kids : m === "spicy" ? tw.spicy : tw.normal);

const MODES: { id: WhoOptions["mode"]; name: string; sub: string; emoji: string; color: string }[] = [
  { id: "kids", name: tw.kids, sub: tw.kidsSub, emoji: "🧸", color: "#3DDCFF" },
  { id: "normal", name: tw.normal, sub: tw.normalSub, emoji: "😄", color: "#FFB43D" },
  { id: "spicy", name: tw.spicy, sub: tw.spicySub, emoji: "🌶️", color: "#FF5C9D" },
];

/** Mode, durée du vote et option « passer » (tuiles). `full` = plein écran téléphone. */
export function WhoSetup({ o, full, players }: { o: ReturnType<typeof useWhoOptions>; full?: boolean; players?: number }) {
  const chip = (on: boolean) => `min-h-11 rounded-full px-4 py-2 font-bold ${on ? "bg-lime text-ink" : "bg-card text-[#F6F3FF]"}`;
  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto text-left" : "grid w-full max-w-3xl gap-4 text-left"}>
      <div role="radiogroup" aria-label={tw.mode} className="flex flex-wrap gap-3 p-1">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={o.mode === m.id} onClick={() => o.setMode(m.id)}
            className={`relative flex h-[86px] w-[156px] shrink-0 flex-col justify-center overflow-hidden rounded-[18px] px-3.5 text-left ${o.mode === m.id ? "text-ink ring-2 ring-[#F6F3FF]" : "text-[#F6F3FF]"}`}
            style={{ background: o.mode === m.id ? "#C6FF3D" : `linear-gradient(135deg, ${m.color}66 0%, #271E5E 70%)` }}>
            <span aria-hidden className="absolute -bottom-3.5 -right-1.5 -rotate-12 text-[60px] leading-none opacity-95">{m.emoji}</span>
            <span className="relative max-w-[70%] font-display text-[18px] font-extrabold leading-[1.1]">{m.name}</span>
            <span className="relative max-w-[75%] text-xs font-bold opacity-80">{m.sub}</span>
          </button>
        ))}
      </div>
      {o.mode === "spicy" && <p role="note" className="text-base font-bold text-pink">{tw.spicyWarn}</p>}
      {o.mode === "spicy" && (
        <div className="flex flex-col gap-2">
          <span className="font-bold text-soft">{tw.categories}</span>
          <div role="group" aria-label={tw.categories} className="flex flex-wrap gap-2">
            {WHO_CATEGORIES.map((c) => {
              const cur = o.categories.length ? o.categories : ALL_CATEGORIES;
              const on = cur.includes(c.id);
              // Au moins une catégorie reste cochée : sinon il n'y aurait plus de question.
              const toggle = () => o.setCategories(on ? (cur.length > 1 ? cur.filter((x) => x !== c.id) : cur) : [...cur, c.id]);
              return <button key={c.id} type="button" aria-pressed={on} onClick={toggle} className={chip(on)}><span aria-hidden>{c.emoji}</span> {c.label}</button>;
            })}
          </div>
          <span className="text-sm text-soft">{tw.categoriesHint}</span>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <span className="font-bold text-soft">{tw.voteTime}</span>
        <div role="radiogroup" aria-label={tw.voteTime} className="flex flex-wrap gap-2">
          {[10, 20, 30, 0].map((n) => <button key={n} type="button" role="radio" aria-checked={o.voteSeconds === n} onClick={() => o.setVoteSeconds(n)} className={chip(o.voteSeconds === n)}>{n === 0 ? tw.noLimit : tw.seconds.replace("{n}", String(n))}</button>)}
        </div>
      </div>
      <label className="flex min-h-11 items-center gap-3 font-bold">
        <input type="checkbox" checked={o.allowSkip} onChange={(e) => o.setAllowSkip(e.target.checked)} className="h-5 w-5 accent-[#C6FF3D]" />
        {tw.allowSkip}
      </label>
      {players !== undefined && players < 3 && <p role="status" className="font-bold text-orange-300">{tw.minPlayers}</p>}
    </div>
  );
}

/** Boutons de l'hôte pendant la partie : clore le vote, autre question, question suivante, terminer. */
export function WhoHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const ghost = wide ? "d-ghost" : "btn-ghost px-5 py-3 text-lg", lime = wide ? "d-lime" : "btn-lime px-5 py-3 text-lg";
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  return g.phase === "vote" ? (
    <>
      <button type="button" onClick={cmd("skip")} className={lime} style={order}>{tw.closeVote} ›</button>
      <button type="button" onClick={cmd("newquestion")} className={ghost} style={order}>{tw.otherQuestion}</button>
      <button type="button" onClick={cmd("end")} className={ghost} style={order}>{tw.endGame}</button>
    </>
  ) : (
    <>
      <button type="button" onClick={cmd("skip")} className={lime} style={order}>{tw.nextQuestion} ›</button>
      <button type="button" onClick={cmd("end")} className={ghost} style={order}>{tw.endGame}</button>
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
  return (
    <section aria-label={tw.suggestTitle} className="shrink-0 rounded-[1.25rem] bg-card p-3.5 text-left">
      <p className="m-0 font-display text-lg font-extrabold">💡 {tw.suggestTitle}</p>
      <p className="m-0 mt-0.5 text-sm text-soft">{tw.suggestSub}</p>
      {left > 0 ? (
        <form onSubmit={send} className="mt-2.5 flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={100} minLength={8} placeholder={tw.suggestPlaceholder} aria-label={tw.suggestTitle}
            className="min-h-11 min-w-0 flex-1 rounded-full bg-[#271E5E] px-4 text-[#F6F3FF] placeholder:text-soft" />
          <button type="submit" disabled={text.trim().length < 8} className="btn-lime min-h-11 shrink-0 px-4 disabled:opacity-50">{tw.suggestSend}</button>
        </form>
      ) : <p className="m-0 mt-2 font-bold text-lime">{tw.suggestDone}</p>}
      {left > 0 && s.mine > 0 && <p className="m-0 mt-1.5 text-sm text-soft">{tw.suggestLeft.replace("{n}", String(left))}</p>}
      {s.total > 0 && <p className="m-0 mt-1.5 text-sm text-soft">{tw.suggestCount.replace("{n}", String(s.total))}</p>}
    </section>
  );
}
