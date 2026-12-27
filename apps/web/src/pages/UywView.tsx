import { useEffect, useState } from "react";
import type { RoomView } from "@salon/core";
import { conn } from "../net";
import { tu } from "../i18n";
import { Avatar } from "../avatar";
import { Timer } from "../Timer";
import { fz, u } from "../display";
import { Stage, stagePx } from "../Stage";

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
const display: React.CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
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
  return <Timer endsAt={g.endsAt} totalMs={Math.max(1, g.endsAt - g.startedAt)} size={`max(3rem, ${u(64)})`} active tone={acting ? "active" : "passive"} variant={variant} />;
}

/** Vidéo : la séquence de la manche est toujours muette ; la vidéo d'explication a une voix (retombe en muet si le navigateur refuse le son). */
function Clip({ src, voice, big }: { src: string; voice?: boolean; big?: boolean }) {
  return <video key={src} src={src} autoPlay playsInline muted={!voice} loop={!voice} controls={false} aria-hidden={!voice}
    onLoadedData={(e) => { const v = e.currentTarget; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); }}
    className="max-w-full rounded-[1.25rem] bg-black object-contain" style={{ maxHeight: big ? "46dvh" : "32dvh" }} />;
}

/** Le sous-titre de la manche : début + zone à remplir (ou la réponse, si on la donne) + fin. Sans sous-titre, le texte brut. */
function Subtitle({ g, answer, big }: { g: UywViewData; answer?: string; big?: boolean }) {
  const p = g.prompt;
  if (!p) return null;
  if (p.before === undefined) return <>{answer ?? p.text}</>;
  return (
    <>
      {p.before && <>{p.before} </>}
      {answer !== undefined
        ? <mark className="rounded bg-lime px-1.5 text-ink">{answer}</mark>
        : <span aria-label="…" className="inline-block rounded border-b-4 border-lime align-baseline" style={{ minWidth: big ? "6ch" : "4ch" }}>&nbsp;</span>}
      {p.after && <> {p.after}</>}
    </>
  );
}

/** Contenu commun aux deux écrans ; `big` = écran principal (tailles en unités fluides). */
function Cards({ view, g, big, onPick, picked }: { view: RoomView; g: UywViewData; big?: boolean; onPick?: (id: string) => void; picked?: string | null }) {
  const mine = new Set(g.mine ?? []);
  // Beaucoup de cartes : plus de colonnes et un texte plus petit, pour que tout tienne sans défilement. L'énoncé est affiché une fois au-dessus.
  const n = g.cards?.length ?? 0, cols = n <= 4 ? 1 : n <= 8 ? 2 : 3, size = n <= 4 ? 34 : n <= 8 ? 26 : 18;
  return (
    <ul className="m-0 grid w-full list-none gap-3 p-0" style={{ maxWidth: big ? u(1300) : undefined, gridTemplateColumns: big ? `repeat(${cols}, minmax(0, 1fr))` : "1fr", gap: big ? u(12) : undefined }}>
      {(g.cards ?? []).map((c) => {
        const own = mine.has(c.id), chosen = picked === c.id;
        const body = <><span className="min-w-0 flex-1 break-words text-left font-bold" style={big ? { ...display, fontSize: fz(size), fontWeight: 800 } : { fontSize: "1.125rem" }}>{c.text}</span>{own && <span className="shrink-0 text-sm font-bold text-soft">({tu.yours})</span>}</>;
        const cls = `flex items-center gap-3 rounded-[1.25rem] px-4 py-3 ${chosen ? "bg-lime text-ink" : "bg-card text-[#F6F3FF]"}`;
        return <li key={c.id} className="contents">{onPick
          ? <button type="button" disabled={own || !!picked} onClick={() => onPick(c.id)} className={`${cls} min-h-14 active:scale-[.98] disabled:opacity-60`}>{body}</button>
          : <div className={cls} style={big ? { padding: `${u(10)} ${u(20)}` } : undefined}>{body}</div>}</li>;
      })}
    </ul>
  );
  void view;
}

function Results({ view, g, big }: { view: RoomView; g: UywViewData; big?: boolean }) {
  // Une ligne par réponse (l'énoncé est affiché une fois au-dessus) ; au-delà de 4 : plus de colonnes et un texte plus petit.
  const n = g.results?.length ?? 0, cols = n <= 4 ? 1 : n <= 8 ? 2 : 3, size = n <= 3 ? 34 : n <= 5 ? 30 : n <= 8 ? 24 : 17;
  return (
    <ul className="m-0 grid w-full list-none gap-3 p-0" style={{ maxWidth: big ? u(1300) : undefined, gap: big ? u(10) : undefined, gridTemplateColumns: big ? `repeat(${cols}, minmax(0, 1fr))` : "1fr" }} aria-label={tu.results}>
      {(g.results ?? []).map((r) => {
        const a = r.author ? nameOf(view, r.author) : undefined;
        return (
          <li key={r.id} className="rounded-[1.25rem] bg-card px-4 py-3 text-left" style={big ? { padding: `${u(10)} ${u(20)}` } : undefined}>
            <p className="m-0 break-words font-bold" style={big ? { ...display, fontSize: fz(size), fontWeight: 800 } : { fontSize: "1.125rem" }}>{r.text}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2" style={big ? { fontSize: fz(Math.round(size * 0.7)) } : { fontSize: ".95rem" }}>
              {a ? <><Avatar seed={a.avatar} size={big ? stagePx(Math.round(size * 1.1)) : 28} /><b>{a.pseudo}</b></> : <b className="text-amber">{tu.decoy}</b>}
              <span className="text-soft">· {votesLabel(r.voters.length)}</span>
              <span className={`ml-auto font-extrabold ${r.points < 0 ? "text-pink" : "text-lime"}`}>{pointsLabel(r.points)}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Ranking({ view, g, big }: { view: RoomView; g: UywViewData; big?: boolean }) {
  const rows = Object.entries(g.scores).sort((a, b) => b[1] - a[1]);
  return (
    <ol className="m-0 flex w-full list-none flex-col gap-2 p-0" style={{ maxWidth: big ? u(900) : undefined }} aria-label={tu.ranking}>
      {rows.map(([id, pts], i) => {
        const p = nameOf(view, id);
        return (
          <li key={id} className="flex items-center gap-3 rounded-[1.1rem] bg-card px-3 py-2" style={big ? { padding: `${u(8)} ${u(20)}` } : undefined}>
            <span className="w-7 shrink-0 font-display font-extrabold text-soft" style={big ? { fontSize: fz(30) } : undefined}>{i + 1}</span>
            <Avatar seed={p?.avatar ?? id} size={big ? 56 : 36} />
            <span className="min-w-0 flex-1 truncate font-bold" style={big ? { fontSize: fz(30) } : { fontSize: "1.1rem" }}>{p?.pseudo ?? "?"}{id === view.you.playerId && <span className="ml-1.5 text-sm text-soft">({tu.you})</span>}</span>
            <b className="text-lime" style={big ? { fontSize: fz(30) } : undefined}>{pts}</b>
          </li>
        );
      })}
    </ol>
  );
}

/** Saisie de la réponse (joueur). Une seule réponse par manche. */
function AnswerBox({ g }: { g: UywViewData }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const max = g.game?.maxAnswer ?? 60;
  useEffect(() => { setText(""); setSent(false); }, [g.gameIdx, g.round]); // nouvelle manche : on repart de zéro
  if (g.iAnswered || sent) {
    return <div className="grid place-items-center gap-1 py-6 text-center"><p className="m-0 font-display text-3xl font-extrabold text-lime" role="status">{tu.sent}</p><p className="m-0 text-soft">{tu.sentSub}</p><p className="m-0 font-bold">{fill(tu.answered, { n: g.answered, total: g.total })}</p></div>;
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSent(true); buzz();
    conn.send({ t: "play.act", name: "answer", data: { text } });
  };
  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2">
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, max))} maxLength={max} rows={3} placeholder={tu.placeholder} aria-label={tu.placeholder} autoFocus
        className="w-full resize-none rounded-[1.1rem] border-2 border-line2 bg-card p-3 text-lg text-[#F6F3FF] outline-none focus:border-lime" />
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-soft">{fill(tu.charsLeft, { n: max - text.length })}</span>
        <button type="submit" disabled={!text.trim()} className="btn-lime min-h-12 px-6 py-2 text-lg">{tu.send}</button>
      </div>
    </form>
  );
}

function Intro({ g, big }: { g: UywViewData; big?: boolean }) {
  if (!g.game) return null;
  return (
    <div className="grid w-full place-items-center gap-3 text-center" style={{ maxWidth: big ? u(1100) : undefined }}>
      {g.game.introVideo ? <Clip src={g.game.introVideo} voice big={big} /> : <span aria-hidden style={{ fontSize: big ? fz(120) : "4.5rem", lineHeight: 1 }}>{g.game.emoji}</span>}
      <p className="m-0 text-soft" style={big ? { fontSize: fz(28) } : undefined}>{fill(tu.game, { n: g.gameIdx + 1, total: g.games })}</p>
      <h1 className="m-0 font-display font-extrabold" style={big ? { ...display, fontSize: fz(84), lineHeight: 1.05 } : { fontSize: "2rem" }}>{g.game.name}</h1>
      <p className="m-0 font-bold text-lime" style={big ? { fontSize: fz(36) } : { fontSize: "1.2rem" }}>{g.game.tagline}</p>
      <ul className="m-0 grid list-none gap-1.5 p-0 text-left" style={big ? { fontSize: fz(30), gap: u(10) } : undefined}>
        {g.game.rules.map((r, i) => <li key={i} className="flex gap-2"><b className="text-lime">{i + 1}.</b><span>{r}</span></li>)}
      </ul>
    </div>
  );
}

function PromptText({ g, big }: { g: UywViewData; big?: boolean }) {
  if (!g.prompt) return null;
  return (
    <div className="grid w-full place-items-center gap-3 text-center" style={{ maxWidth: big ? u(1200) : undefined }}>
      {g.prompt.video ? <Clip src={g.prompt.video} big={big} /> : g.prompt.image && <img src={g.prompt.image} alt="" className="max-h-[40dvh] max-w-full rounded-[1.25rem] object-contain" />}
      <h1 className="m-0 break-words font-display font-extrabold" style={big ? { ...display, fontSize: fz(g.phase === "prompt" ? 80 : g.phase === "action" ? 56 : 40), lineHeight: 1.1 } : { fontSize: "clamp(1.4rem,4.2dvh,1.9rem)", lineHeight: 1.15 }}><Subtitle g={g} big={big} /></h1>
    </div>
  );
}

function PhoneUyw({ view, g }: { view: RoomView; g: UywViewData }) {
  const isPlayer = g.iAnswered !== undefined;
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [g.gameIdx, g.round]);
  const choose = (id: string) => { setPick(id); buzz(); conn.send({ t: "play.act", name: "vote", data: { card: id } }); };
  const me = view.you.playerId;
  let body: React.ReactNode;
  if (g.phase === "intro") body = <Intro g={g} />;
  else if (g.phase === "prompt") body = <PromptText g={g} />;
  else if (g.phase === "action") body = <><PromptText g={g} />{isPlayer && <AnswerBox g={g} />}</>;
  else if (g.phase === "answers") body = <><h2 className="m-0 font-display text-2xl font-extrabold text-lime">{tu.answersTitle}</h2><p className="m-0 text-soft">{tu.answersSub}</p><PromptText g={g} /><Cards view={view} g={g} /></>;
  else if (g.phase === "vote") {
    const done = g.iVoted || pick;
    body = <><PromptText g={g} />{done
      ? <div className="grid place-items-center gap-1 py-4 text-center"><p className="m-0 font-display text-3xl font-extrabold text-lime" role="status">{tu.voted}</p><p className="m-0 text-soft">{tu.votedSub}</p><p className="m-0 font-bold">{fill(tu.waitVotes, { n: g.voted, total: g.total })}</p></div>
      : <><p className="m-0 font-bold text-soft">{tu.voteTitle} · {tu.voteHint}</p><Cards view={view} g={g} onPick={isPlayer ? choose : undefined} picked={g.myVote ?? pick} /></>}</>;
  } else if (g.phase === "results") body = <><h2 className="m-0 font-display text-2xl font-extrabold text-lime">{tu.results}</h2><PromptText g={g} /><Results view={view} g={g} />{me && g.gain && <p className="m-0 text-center font-bold">{fill(tu.yourGain, { n: g.gain[me] ?? 0 })}</p>}<Ranking view={view} g={g} /></>;
  else body = <><h2 className="m-0 font-display text-3xl font-extrabold text-lime">{tu.finalRanking}</h2><Ranking view={view} g={g} /></>;
  return (
    <div className="flex min-h-full w-full flex-1 flex-col gap-3 overflow-y-auto">
      <p className="sr-only" role="status" aria-live="polite">{g.prompt?.text ?? g.game?.name}</p>
      {g.phase !== "done" && <p className="m-0 text-sm font-bold text-soft">{header(g)}</p>}
      {(g.phase === "action" || g.phase === "vote") && !(g.iAnswered && g.phase === "action") && <PhaseTimer g={g} variant="bar" />}
      {body}
    </div>
  );
}

function BigUyw({ view, g }: { view: RoomView; g: UywViewData }) {
  const answered = new Set(g.answeredIds ?? []), voted = new Set(g.votedIds ?? []);
  const who = g.phase === "action" ? answered : g.phase === "vote" ? voted : null;
  let body: React.ReactNode;
  if (g.phase === "intro") body = <Intro g={g} big />;
  else if (g.phase === "prompt") body = <PromptText g={g} big />;
  else if (g.phase === "action") body = <><PromptText g={g} big /><p style={{ ...display, margin: 0, fontSize: fz(34), fontWeight: 800, color: "#C6FF3D" }}>{fill(tu.answered, { n: g.answered, total: g.total })}</p></>;
  else if (g.phase === "answers" || g.phase === "vote") body = <><PromptText g={g} big /><Cards view={view} g={g} big />{g.phase === "vote" && <p style={{ ...display, margin: 0, fontSize: fz(34), fontWeight: 800, color: "#C6FF3D" }}>{fill(tu.waitVotes, { n: g.voted, total: g.total })}</p>}</>;
  else if (g.phase === "results") body = <><PromptText g={g} big /><Results view={view} g={g} big /></>;
  else body = <><h1 style={{ ...display, margin: 0, fontSize: fz(64), fontWeight: 800 }}>{tu.finalRanking}</h1><Ranking view={view} g={g} big /></>;
  return (
    <Stage view={view} label={header(g) || tu.gameName} timer={g.phase !== "done" ? <PhaseTimer g={g} variant="ring" /> : undefined}>
      {body}
      {who && (
        <ul className="m-0 flex list-none flex-wrap justify-center p-0" style={{ gap: u(16) }} aria-hidden>
          {g.phase !== "done" && view.players.map((p) => <li key={p.playerId} style={{ opacity: who.has(p.playerId) ? 1 : .35 }}><Avatar seed={p.avatar} size={56} /></li>)}
        </ul>
      )}
    </Stage>
  );
}

/** `big` = écran principal ; sinon téléphone. */
export function UywView({ view, big }: { view: RoomView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const g = dataOf(view);
  if (!g) return null;
  if (!big) return <PhoneUyw view={view} g={g} />;
  // Joueur sur grand écran (PC, tablette, distanciel) : il écrit et vote ici.
  const mustAct = view.you.role !== "display" && g.iAnswered !== undefined && ((g.phase === "action" && !g.iAnswered) || (g.phase === "vote" && !g.iVoted));
  return mustAct ? <div className="flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-y-auto pt-10"><PhoneUyw view={view} g={g} /></div> : <BigUyw view={view} g={g} />;
}

/** Boutons de l'hôte pendant la partie : passer à la phase suivante, terminer. */
export function UywHostControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = dataOf(view);
  if (!g || g.phase === "done") return null;
  const ghost = wide ? "d-ghost" : "btn-ghost px-5 py-3 text-lg", lime = wide ? "d-lime" : "btn-lime px-5 py-3 text-lg";
  const order = wide ? { order: 1 } : undefined;
  const cmd = (name: string) => () => conn.send({ t: "host.cmd", name });
  const label = { intro: tu.startNow, prompt: tu.skip, action: tu.closeWrite, answers: tu.toVote, vote: tu.closeVote, results: tu.next }[g.phase];
  return (
    <>
      <button type="button" onClick={cmd("skip")} className={lime} style={order}>{label} ›</button>
      <button type="button" onClick={cmd("end")} className={ghost} style={order}>{tu.endGame}</button>
    </>
  );
}
