import { useEffect, useRef, useState } from "react";
import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { tu } from "../i18n";
import { Avatar } from "../avatar";
import { Timer } from "../Timer";
import { PhoneWait } from "./QuizView";

/** Ce que « Use Your Words » envoie à chaque rôle (voir `uywGame.view`). Les auteurs ne sont connus qu'à la révélation. */
export interface UywViewData {
  phase: "write" | "vote" | "reveal" | "done";
  round: number; rounds: number; startedAt: number; endsAt: number; writeSeconds: number; maxLen: number;
  totals: Record<string, number>; players: string[];
  // écriture
  expected?: number; given?: number; doneIds?: string[];
  tasks?: { duel: number; prompt: string; mine: string | null; generated?: boolean }[];
  rejected?: { duel: number; reason: "dup" | "empty"; n: number } | null;
  // vote / révélation
  pos?: number; count?: number; prompt?: string; eligible?: number; voted?: number;
  answers?: string[]; isAuthor?: boolean; iVoted?: boolean; myChoice?: 0 | 1 | null; votedIds?: string[];
  bonus?: boolean; reveal?: { playerId: string; text: string; votes: number; points: number; generated?: boolean }[]; penalties?: { playerId: string; points: number }[];
  ranking?: { playerId: string; points: number }[];
}

const dataOf = (view: RoomView) => view.game?.view as UywViewData | undefined;
const display: React.CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
const nameOf = (view: RoomView, id: string) => view.players.find((p) => p.playerId === id);
const fill = (s: string, v: Record<string, number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const votesLabel = (n: number) => (n === 1 ? tu.votesOne : tu.votesMany).replace("{n}", String(n));
const buzz = (ms = 25) => { try { navigator.vibrate?.(ms); } catch { /* non supporté */ } };
const LABELS = ["A", "B"];
const COLORS = ["#3DDCFF", "#FF5C9D"];

/** Texte d'état (barre du bas de l'écran principal). */
export function uywStatus(view: RoomView): string | null {
  const g = dataOf(view);
  if (!g) return null;
  if (g.phase === "write") return fill(tu.statusWrite, { n: g.given ?? 0, total: g.expected ?? 0 });
  if (g.phase === "vote") return fill(tu.statusVote, { n: (g.pos ?? 0) + 1, total: g.count ?? 0 });
  if (g.phase === "reveal") return tu.statusReveal;
  return null;
}

function UywTimer({ g, variant }: { g: UywViewData; variant: "ring" | "pill" | "bar" }) {
  const total = Math.max(1, g.endsAt - g.startedAt);
  return <Timer endsAt={g.endsAt} totalMs={total} active={g.phase !== "done"} tone={g.phase === "write" || g.phase === "vote" ? "active" : "passive"} variant={variant} />;
}

const roundLabel = (g: UywViewData) => fill(tu.round, { n: g.round + 1, total: g.rounds });

/** Une saisie : zone de texte, compteur de caractères, bouton Envoyer (anti double-appui). */
function AnswerForm({ g, task, index }: { g: UywViewData; task: { duel: number; prompt: string; mine: string | null; generated?: boolean }; index: number }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const rej = g.rejected && g.rejected.duel === task.duel ? g.rejected : null;
  const lastRej = useRef(0);
  useEffect(() => { if (rej && rej.n !== lastRej.current) { lastRej.current = rej.n; setSending(false); } }, [rej]); // refus serveur : on rouvre le bouton
  const done = task.mine !== null;
  const left = g.maxLen - Array.from(text).length;
  const send = () => {
    if (done || sending || !text.trim()) return;
    setSending(true); buzz();
    setTimeout(() => setSending(false), 4000); // message perdu : on rouvre le bouton
    conn.send({ t: "play.act", name: "answer", data: { duel: task.duel, text } });
  };
  const id = `uyw-a${task.duel}`;
  return (
    <section className="flex flex-col gap-2 rounded-[1.25rem] bg-card p-3.5" aria-labelledby={`${id}-q`}>
      <p className="m-0 text-sm font-bold text-soft">{index + 1}/2</p>
      <h2 id={`${id}-q`} className="m-0 break-words font-display text-[clamp(1.15rem,3.6dvh,1.5rem)] font-extrabold leading-[1.15]">{task.prompt}</h2>
      {done ? (
        <p className="m-0 flex min-h-11 items-center gap-2 rounded-xl bg-panel px-3 py-2 font-bold text-lime" role="status"><span aria-hidden>✓</span><span className="min-w-0 break-words text-[#F6F3FF]">{task.mine}</span>{task.generated && <span className="shrink-0 rounded-full bg-violet px-2 py-0.5 text-xs font-extrabold text-white">🤖 {tu.computerTag}</span>}<span className="sr-only">{tu.sent}</span></p>
      ) : (
        <>
          <textarea id={id} value={text} maxLength={g.maxLen} rows={2} enterKeyHint="send" autoComplete="off" aria-label={task.prompt} aria-describedby={`${id}-c`} aria-invalid={!!rej}
            placeholder={tu.placeholder} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            className="w-full resize-none rounded-xl border-2 border-line2 bg-panel p-3 text-lg text-[#F6F3FF] outline-none focus:border-lime" />
          <div className="flex items-center justify-between gap-3">
            <span id={`${id}-c`} className={`text-sm font-bold ${left <= 10 ? "text-amber" : "text-soft"}`} aria-live="polite">{fill(tu.charsLeft, { n: left })}</span>
            <button type="button" className="btn-lime min-h-11 px-6 py-2 text-lg" disabled={sending || !text.trim()} aria-busy={sending} onClick={send}>{tu.send}</button>
          </div>
          <button type="button" className="btn-ghost min-h-11 self-start px-4 py-2 text-base" disabled={sending} onClick={() => { setSending(true); buzz(); setTimeout(() => setSending(false), 4000); conn.send({ t: "play.act", name: "computer", data: { duel: task.duel } }); }}>🤖 {tu.stuck}</button>
          <p className="m-0 text-xs text-soft">{tu.stuckNote}</p>
          {rej && <p role="alert" className="m-0 text-sm font-bold text-pink">{rej.reason === "dup" ? tu.rejectDup : tu.rejectEmpty}</p>}
        </>
      )}
    </section>
  );
}

function PhoneUyw({ view, g }: { view: RoomView; g: UywViewData }) {
  const isPlayer = g.tasks !== undefined || g.isAuthor !== undefined || g.iVoted !== undefined;
  const [sent, setSent] = useState<0 | 1 | null>(null); // anti double-appui du vote
  useEffect(() => { setSent(null); }, [g.pos, g.round, g.phase]);
  let body: React.ReactNode, announce = "";
  if (g.phase === "write") {
    const tasks = g.tasks ?? [];
    const allDone = tasks.length > 0 && tasks.every((x) => x.mine !== null);
    announce = allDone ? tu.writeDone : tu.writeTitle;
    body = !isPlayer ? <PhoneWait /> : (
      <>
        <h1 className="m-0 font-display text-2xl font-extrabold">{allDone ? tu.writeDone : tu.writeTitle}</h1>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-0.5">
          {tasks.map((task, i) => <AnswerForm key={task.duel} g={g} task={task} index={i} />)}
          {allDone && <p className="m-0 text-center text-lg text-soft" role="status">{fill(tu.waitOthers, { n: g.given ?? 0, total: g.expected ?? 0 })}</p>}
        </div>
      </>
    );
  } else if (g.phase === "vote") {
    const answers = g.answers ?? [];
    const mine = g.iVoted || sent !== null;
    announce = g.prompt ?? "";
    body = (
      <>
        <p className="m-0 text-sm font-bold text-soft">{fill(tu.duel, { n: (g.pos ?? 0) + 1, total: g.count ?? 0 })}</p>
        <h1 className="m-0 break-words font-display text-[clamp(1.2rem,3.8dvh,1.6rem)] font-extrabold leading-[1.15]">{g.prompt}</h1>
        {!isPlayer ? <PhoneWait /> : g.isAuthor ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            <h2 className="m-0 font-display text-2xl font-extrabold">{tu.author}</h2><p className="m-0 text-lg text-soft">{tu.authorSub}</p>
          </div>
        ) : mine ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center" role="status">
            <h2 className="m-0 font-display text-3xl font-extrabold text-lime">{tu.voted}</h2><p className="m-0 text-lg text-soft">{tu.votedSub}</p>
            <p className="m-0 font-bold">{fill(tu.waitVotes, { n: g.voted ?? 0, total: g.eligible ?? 0 })}</p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3" role="group" aria-label={tu.voteFor}>
            {answers.map((text, k) => (
              <button key={k} type="button" aria-label={`${LABELS[k] === "A" ? tu.answerA : tu.answerB} : ${text}`}
                onClick={() => { if (sent !== null) return; setSent(k as 0 | 1); buzz(); conn.send({ t: "play.act", name: "vote", data: { choice: k } }); }}
                className="flex min-h-24 flex-1 items-center gap-3 rounded-[1.4rem] px-4 py-3 text-left font-display text-xl font-extrabold leading-tight text-ink active:scale-[.98]" style={{ background: COLORS[k], overflowWrap: "anywhere" }}>
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink/15 text-lg">{LABELS[k]}</span>
                <span className="min-w-0">{text}</span>
              </button>
            ))}
          </div>
        )}
      </>
    );
  } else if (g.phase === "reveal") {
    announce = tu.results;
    body = (<><h1 className="m-0 break-words font-display text-2xl font-extrabold leading-[1.15]">{g.prompt}</h1><RevealList view={view} g={g} /></>);
  } else {
    announce = tu.finalRanking;
    body = (<><h1 className="m-0 font-display text-2xl font-extrabold text-lime">{tu.finalRanking}</h1><Ranking view={view} g={g} /></>);
  }
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3">
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      <div className="flex items-center justify-between gap-3"><p className="m-0 text-base font-bold text-soft">{roundLabel(g)}</p></div>
      {(g.phase === "write" || (g.phase === "vote" && isPlayer && !g.isAuthor && !g.iVoted && sent === null)) && <UywTimer g={g} variant="bar" />}
      {body}
    </div>
  );
}

/** Les deux réponses dévoilées : auteur, votes reçus, points gagnés. */
function RevealList({ view, g, big }: { view: RoomView; g: UywViewData; big?: boolean }) {
  const rows = g.reveal ?? [];
  const top = Math.max(0, ...rows.map((r) => r.votes));
  return (
    <ul className="m-0 flex w-full list-none flex-col gap-[min(1rem,2dvh)] p-0" aria-label={tu.results} style={{ maxWidth: big ? "min(64rem,92vw)" : undefined }}>
      {rows.map((r, k) => {
        const p = nameOf(view, r.playerId);
        const win = r.votes === top && top > 0;
        return (
          <li key={r.playerId} className="flex flex-col gap-2 rounded-[1.25rem] bg-card px-4 py-3 text-left" style={{ borderLeft: `.6rem solid ${COLORS[k]}`, boxShadow: win ? "0 0 0 3px #C6FF3D" : "none" }}>
            <p className="m-0 break-words font-display font-extrabold leading-tight" style={{ ...display, fontSize: big ? "clamp(1.4rem,4.2vh,3.2rem)" : "1.3rem", overflowWrap: "anywhere" }}>{r.text}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Avatar seed={p?.avatar ?? r.playerId} size={big ? 56 : 36} />
              <span className="min-w-0 flex-1 truncate font-bold" style={{ fontSize: big ? "clamp(1.1rem,3vh,2.2rem)" : "1.05rem" }}>{p?.pseudo ?? "?"}{r.playerId === view.you.playerId && <span className="ml-2 text-soft">({tu.you})</span>}{r.generated && <span className="ml-2 rounded-full bg-violet px-2 py-0.5 text-xs font-extrabold text-white">🤖 {tu.computerTag}</span>}</span>
              <span className="font-bold text-soft" style={{ fontSize: big ? "clamp(1rem,2.8vh,2rem)" : "1rem" }}>{votesLabel(r.votes)}</span>
              <span className="font-display font-extrabold text-lime" style={{ ...display, fontSize: big ? "clamp(1.2rem,3.4vh,2.6rem)" : "1.2rem" }}>{fill(tu.points, { n: r.points })}</span>
            </div>
          </li>
        );
      })}
      {(g.penalties ?? []).length > 0 && (
        <li className="list-none text-center font-bold text-pink" style={{ fontSize: big ? "clamp(1rem,2.8vh,2rem)" : "1rem" }}>
          🤖 {tu.penalized} : {(g.penalties ?? []).map((x) => `${nameOf(view, x.playerId)?.pseudo ?? "?"} (${x.points})`).join(", ")}
        </li>
      )}
      {g.bonus && <li className="list-none text-center font-display font-extrabold text-amber" style={{ ...display, fontSize: big ? "clamp(1.1rem,3vh,2.2rem)" : "1.1rem" }}>★ {tu.unanimity}</li>}
    </ul>
  );
}

function Ranking({ view, g, big }: { view: RoomView; g: UywViewData; big?: boolean }) {
  const rows = g.ranking ?? [];
  return (
    <ol className="m-0 flex w-full list-none flex-col gap-2 p-0" aria-label={tu.finalRanking} style={{ maxWidth: big ? "min(46rem,90vw)" : undefined }}>
      {rows.map((r, i) => {
        const p = nameOf(view, r.playerId);
        return (
          <li key={r.playerId} className="flex items-center gap-3 rounded-[1.25rem] bg-card px-4 py-2.5" style={{ minHeight: big ? "clamp(3.5rem,9vh,6rem)" : undefined }}>
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-lime font-display font-extrabold text-ink">{i + 1}</span>
            <Avatar seed={p?.avatar ?? r.playerId} size={big ? 56 : 40} />
            <span className="min-w-0 flex-1 truncate font-display font-extrabold" style={{ ...display, fontSize: big ? "clamp(1.3rem,3.6vh,2.6rem)" : "1.2rem" }}>{p?.pseudo ?? "?"}</span>
            <b className="font-display font-extrabold text-lime" style={{ ...display, fontSize: big ? "clamp(1.2rem,3.4vh,2.4rem)" : "1.15rem" }}>{r.points}</b>
          </li>
        );
      })}
    </ol>
  );
}

function BigUyw({ view, g }: { view: RoomView; g: UywViewData }) {
  const heading = <p className="m-0 font-display font-bold text-soft" style={{ ...display, fontSize: "clamp(1rem,2.6vh,2rem)" }}>{roundLabel(g)}{g.phase !== "write" && g.phase !== "done" && ` · ${fill(tu.duel, { n: (g.pos ?? 0) + 1, total: g.count ?? 0 })}`}</p>;
  const sr = <p className="sr-only" role="status" aria-live="polite">{g.phase === "write" ? tu.writeTitle : g.phase === "done" ? tu.finalRanking : g.prompt}</p>;
  if (g.phase === "write") {
    const done = new Set(g.doneIds ?? []);
    return (
      <div className="flex min-h-full w-full flex-1 flex-col items-center justify-center gap-[2.5vh] px-[4vw] text-center">
        {sr}{heading}
        <h1 className="m-0 font-extrabold leading-[1.1]" style={{ ...display, fontSize: "clamp(2rem,7vh,5.5rem)" }}>{tu.writeTitle}</h1>
        <p className="m-0 text-soft" style={{ fontSize: "clamp(1rem,2.8vh,2.2rem)" }}>{tu.writeHint}</p>
        <UywTimer g={g} variant="ring" />
        <ul className="m-0 flex max-w-[92vw] list-none flex-wrap items-start justify-center gap-[2vh] p-0" aria-label={fill(tu.answered, { n: g.given ?? 0, total: g.expected ?? 0 })}>
          {g.players.map((id) => {
            const p = nameOf(view, id), ok = done.has(id);
            return (
              <li key={id} className="flex flex-col items-center gap-1" style={{ opacity: ok ? 1 : .55, width: "clamp(5rem,11vh,9rem)" }}>
                <span className="relative"><Avatar seed={p?.avatar ?? id} size={72} />{ok && <span aria-hidden className="absolute -right-1 -top-1 grid h-7 w-7 place-items-center rounded-full bg-lime text-sm font-extrabold text-ink">✓</span>}</span>
                <span className="w-full truncate font-bold" style={{ fontSize: "clamp(.9rem,2.2vh,1.6rem)" }}>{p?.pseudo ?? "?"}</span>
              </li>
            );
          })}
        </ul>
        <p className="m-0 font-display font-extrabold text-lime" style={{ ...display, fontSize: "clamp(1.1rem,3vh,2.4rem)" }}>{fill(tu.answered, { n: g.given ?? 0, total: g.expected ?? 0 })}</p>
      </div>
    );
  }
  if (g.phase === "vote") {
    const voted = new Set(g.votedIds ?? []);
    return (
      <div className="flex min-h-full w-full flex-1 flex-col items-center justify-center gap-[2.2vh] px-[4vw] text-center">
        {sr}{heading}
        <h1 className="m-0 max-w-[min(92vw,70rem)] font-extrabold leading-[1.1]" style={{ ...display, fontSize: "clamp(1.5rem,5vh,4rem)" }}>{g.prompt}</h1>
        <div className="grid w-full max-w-[92vw] grid-cols-2 gap-[3vw]">
          {(g.answers ?? []).map((text, k) => (
            <div key={k} className="flex min-h-[18vh] flex-col items-center justify-center gap-2 rounded-[2rem] px-[2vw] py-[2vh] text-ink" style={{ background: COLORS[k] }}>
              <span aria-hidden className="font-display font-extrabold opacity-70" style={{ ...display, fontSize: "clamp(1rem,3vh,2.4rem)" }}>{LABELS[k]}</span>
              <p className="m-0 font-display font-extrabold leading-tight" style={{ ...display, fontSize: "clamp(1.4rem,5vh,4rem)", overflowWrap: "anywhere" }}><span className="sr-only">{k === 0 ? tu.answerA : tu.answerB} : </span>{text}</p>
            </div>
          ))}
        </div>
        <UywTimer g={g} variant="bar" />
        <p className="m-0 font-display font-extrabold text-lime" style={{ ...display, fontSize: "clamp(1.1rem,3vh,2.4rem)" }}>{fill(tu.waitVotes, { n: voted.size, total: g.eligible ?? 0 })} · {tu.anonymous}</p>
      </div>
    );
  }
  if (g.phase === "reveal") {
    return (
      <div className="flex min-h-full w-full flex-1 flex-col items-center justify-center gap-[2.2vh] px-[4vw] text-center">
        {sr}{heading}
        <h1 className="m-0 max-w-[min(92vw,70rem)] font-extrabold leading-[1.1]" style={{ ...display, fontSize: "clamp(1.4rem,4.4vh,3.4rem)" }}>{g.prompt}</h1>
        <RevealList view={view} g={g} big />
        <UywTimer g={g} variant="bar" />
      </div>
    );
  }
  return (
    <div className="flex min-h-full w-full flex-1 flex-col items-center justify-center gap-[2.5vh] px-[4vw] text-center">
      {sr}
      <h1 className="m-0 font-extrabold leading-[1.1] text-lime" style={{ ...display, fontSize: "clamp(2rem,7vh,5.5rem)" }}>{tu.finalRanking}</h1>
      <Ranking view={view} g={g} big />
    </div>
  );
}

/** `big` = écran principal ; sinon téléphone. */
export function UywView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  return big ? <BigUyw view={view} g={g} /> : <PhoneUyw view={view} g={g} />;
}

// ---- Réglages avant le lancement (hôte) ----------------------------------------------------------------------------------------------
export interface UywOptions { rounds: number; writeSeconds: number }

export function useUywOptions() {
  const [rounds, setRounds] = useState(3);
  const [writeSeconds, setWriteSeconds] = useState(60);
  const options: UywOptions = { rounds, writeSeconds };
  return { rounds, setRounds, writeSeconds, setWriteSeconds, options };
}

/** Nombre de manches et temps d'écriture. `full` = plein écran téléphone. */
export function UywSetup({ o, full, players }: { o: ReturnType<typeof useUywOptions>; full?: boolean; players?: number }) {
  const chip = (on: boolean) => `min-h-11 min-w-11 rounded-full px-4 py-2 font-bold ${on ? "bg-lime text-ink" : "bg-card text-[#F6F3FF]"}`;
  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto text-left" : "grid w-full max-w-3xl gap-4 text-left"}>
      <div className="flex flex-col gap-2">
        <span className="font-bold text-soft">{tu.rounds}</span>
        <div role="radiogroup" aria-label={tu.rounds} className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={o.rounds === n} onClick={() => o.setRounds(n)} className={chip(o.rounds === n)}>{n}</button>)}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="font-bold text-soft">{tu.writeTime}</span>
        <div role="radiogroup" aria-label={tu.writeTime} className="flex flex-wrap gap-2">
          {[45, 60, 90].map((n) => <button key={n} type="button" role="radio" aria-checked={o.writeSeconds === n} onClick={() => o.setWriteSeconds(n)} className={chip(o.writeSeconds === n)}>{tu.seconds.replace("{n}", String(n))}</button>)}
        </div>
      </div>
      {players !== undefined && players < 3 && <p role="status" className="font-bold text-orange-300">{tu.minPlayers}</p>}
    </div>
  );
}

/** Boutons de l'hôte pendant la partie : fermer l'écriture / clore le vote / suivant, terminer. */
export function UywHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const ghost = wide ? "d-ghost" : "btn-ghost px-5 py-3 text-lg", lime = wide ? "d-lime" : "btn-lime px-5 py-3 text-lg";
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  const label = g.phase === "write" ? tu.skipWrite : g.phase === "vote" ? tu.skipVote : tu.next;
  return (
    <>
      <button type="button" onClick={cmd("skip")} className={lime} style={order}>{label} ›</button>
      <button type="button" onClick={cmd("end")} className={ghost} style={order}>{tu.endGame}</button>
    </>
  );
}
