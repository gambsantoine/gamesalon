import { useEffect, useRef, useState, type ReactNode } from "react";
import { ROLE_IDS, ROLE_LABELS, VOTE_REASONS, type ChatChannel, type RoleId, type VoteReason, type WwMe, type WwPrompt, type WwView } from "@canape/game-werewolf";
import type { RoomView } from "@canape/core";
import { Avatar } from "../avatar";
import { conn } from "../net";
import { vibrationEnabled } from "../sound";
import { createPortal } from "react-dom";
import { PhaseTimer } from "./phase";
import { Button } from "./index";
import { WwChatView, type Who } from "./ww-phone-chat";
import { channelsOf, ev, lastCallDelay, myVote, needsReason, pickReady, reasonOf, reasonOk, recentLog, screenOf, togglePick } from "../ww/phone-logic";
import { fill, P, pickText } from "../ww/phone-text";
import { ROLE_META } from "../ww/roles";
import { ww } from "../ww/text";
import "./ww-phone.css";

type Send = (e: { name: string; data?: unknown }) => void;
const send: Send = (e) => conn.send({ t: "play.act", name: e.name, data: e.data });
const buzz = (pattern: number[] = [60, 40, 60]) => { try { if (vibrationEnabled()) navigator.vibrate?.(pattern); } catch { /* non supporté (iPhone) */ } };

interface Ctx { g: WwView; me: WwMe; id: string; who: Who; names: (ids: string[]) => string }

/** Cadre d'un écran : contenu centré qui défile + pied (actions) toujours visible. */
const Page = ({ children, foot, top }: { children: ReactNode; foot?: ReactNode; top?: boolean }) => (
  <><div className="wwph-body" data-top={top || undefined}>{children}</div>{foot && <div className="wwph-foot">{foot}</div>}</>
);
const Title = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => <div className="wwph-head"><h1 className="wwph-h1">{children}</h1>{sub && <p className="wwph-sub">{sub}</p>}</div>;
const Note = ({ children }: { children: ReactNode }) => <p className="wwph-note" role="status">{children}</p>;
const Moon = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="currentColor" /></svg>;
const Sun = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;

/** Pastille de joueur (choix) : avatar + pseudo + indicatif privé (patte des loups, cœur des amoureux, contaminé, Maire). */
function Chip({ id, ctx, on, onClick }: { id: string; ctx: Ctx; on?: boolean; onClick?: () => void }) {
  const m = ctx.me.marks, seat = ctx.g.seats.find((s) => s.playerId === id);
  const mark = m.wolves.includes(id) ? "🐾" : m.lovers.includes(id) ? "💜" : m.infected.includes(id) ? "🟢" : "";
  return (
    <button type="button" className="wwph-chip" aria-pressed={on} onClick={onClick}>
      <Avatar seed={ctx.who.avatar(id) ?? ""} size={32} /><span>{ctx.who.name(id)}{mark && <i aria-hidden> {mark}</i>}{seat?.mayor && <img className="wwph-badge" src="/ww/bg/badge.svg" alt={P.mayorTag} />}</span>{on && <b aria-hidden>✓</b>}
    </button>
  );
}
const Chips = ({ ids, ctx, sel, onPick }: { ids: string[]; ctx: Ctx; sel: string[]; onPick: (id: string) => void }) => (
  <div className="wwph-chips" role="group">{ids.map((id) => <Chip key={id} id={id} ctx={ctx} on={sel.includes(id)} onClick={() => onPick(id)} />)}</div>
);

/** Ce que je sais en privé (résultats, amoureux, loups connus). */
function Known({ ctx }: { ctx: Ctx }) {
  const { me, who, names } = ctx;
  const lines = me.info.map((i) => ww(i.key, i.args, who.name));
  if (me.alive) {
    if (me.marks.wolves.length) lines.push(fill(P.wolvesMark, { names: names(me.marks.wolves) }));
    if (me.marks.lovers.length) lines.push(fill(P.loversMark, { names: names(me.marks.lovers) }));
    if (me.marks.infected.length) lines.push(fill(P.infectedMark, { names: names(me.marks.infected) }));
  }
  if (me.hint) lines.push(me.hint === "good" ? P.hintGood : P.hintBad);
  if (me.word) lines.push(`${me.word.kind === "say" ? P.word : P.avoid} : ${me.word.text}`);
  if (!lines.length) return null;
  return <div className="wwph-known"><b>{P.known}</b>{lines.map((l, i) => <p key={i}>{l}</p>)}</div>;
}

// ── Cartes et règles ─────────────────────────────────────────────────────────
/** Carte de rôle : dos neutre qui se balance, se retourne tant qu'on maintient le doigt (recto masqué aux lecteurs d'écran sinon). */
function FlipCard({ ctx }: { ctx: Ctx }) {
  const meta = ROLE_META[ctx.me.role];
  const [held, setHeld] = useState(false);
  const show = held || (typeof location !== "undefined" && location.search.includes("flip=1")); // `flip=1` : capture /dev
  const hide = () => setHeld(false);
  return (
    <button type="button" className="wwph-flip" data-flipped={show || undefined} aria-pressed={show} aria-label={P.holdCard}
      onPointerDown={() => { setHeld(true); buzz([25]); }} onPointerUp={hide} onPointerLeave={hide} onPointerCancel={hide} onContextMenu={(e) => e.preventDefault()}>
      <span className="wwph-flip-in">
        <span className="wwph-face wwph-back"><span className="wwph-back-mark" aria-hidden /><span>{P.holdCard}</span></span>
        <span className="wwph-face wwph-front" data-camp={meta.camp} aria-hidden={!show}>
          <img src={meta.icon} alt="" style={{ width: 72, height: 72 }} /><b>{meta.name}</b><i data-camp={meta.camp}>{P.camp[meta.camp]}</i><span>{meta.desc}</span>
        </span>
      </span>
    </button>
  );
}

function Deal({ ctx, ready }: { ctx: Ctx; ready: boolean }) {
  const { g } = ctx;
  return (
    <Page foot={ready ? <Button wide onClick={() => send(ev.ready())}>{P.seen}</Button> : undefined}>
      <Title sub={ready ? P.dealSub : P.cardSeen}>{P.dealTitle}</Title>
      <FlipCard ctx={ctx} />
      {g.progress && <Note>{fill(P.dealCount, g.progress)}</Note>}
    </Page>
  );
}

function Rules({ ctx, close }: { ctx: Ctx; close: () => void }) {
  const { g, me } = ctx, meta = ROLE_META[me.role];
  const [show, setShow] = useState(false);
  const hide = () => setShow(false);
  const ids = ROLE_IDS.filter((r) => (g.composition[r] ?? 0) > 0);
  return (
    <Page top foot={<Button wide variant="ghost" onClick={close}>{P.close}</Button>}>
      <button type="button" className="wwph-card" data-hidden={!show} aria-pressed={show} aria-label={P.holdRole}
        onPointerDown={() => setShow(true)} onPointerUp={hide} onPointerLeave={hide} onPointerCancel={hide} onContextMenu={(e) => e.preventDefault()}>
        <span className="wwph-card-main" aria-hidden={!show}>
          <img src={meta.icon} alt="" width={56} height={56} /><span className="wwph-txt"><b>{meta.name}</b><i data-camp={meta.camp}>{P.camp[meta.camp]}</i></span>
        </span>
        <span className="wwph-card-desc" aria-hidden={!show}>{meta.desc}<br /><b>{P.goal}</b>{P.goalOf[meta.camp]}</span>
        {!show && <span className="wwph-card-cover">{P.holdRole}</span>}
      </button>
      <h2 className="wwph-h2">{P.rolesIn}</h2>
      <ul className="wwph-comp">
        {ids.map((r) => (
          <li key={r} data-gone={(g.remaining[r] ?? 0) <= 0 || undefined}>
            <img src={ROLE_META[r].icon} alt="" width={36} height={36} /><span>{ROLE_LABELS[r]}</span><b>{Math.max(0, g.remaining[r] ?? 0)}/{g.composition[r]}</b>
          </li>
        ))}
      </ul>
    </Page>
  );
}

// ── Nuit ─────────────────────────────────────────────────────────────────────
/** Écran de nuit identique pour tous : rien ne distingue un joueur concerné d'un autre en dehors de `me.prompt`. */
function Night({ ctx }: { ctx: Ctx }) {
  return (
    <Page>
      <span className="wwph-moon" aria-hidden />
      <Title sub={P.sleepSub}>{P.sleep}</Title>
      <Note>{P.sleepNote}</Note>
      <Known ctx={ctx} />
    </Page>
  );
}

function Pick({ ctx, p }: { ctx: Ctx; p: Extract<WwPrompt, { kind: "pick" | "power" }> }) {
  const [sel, setSel] = useState<string[]>([]);
  const id = p.id, text = pickText(id), count = p.kind === "pick" ? p.count : 1, optional = p.kind === "pick" ? p.optional : true;
  const cands = p.kind === "power" ? p.candidates.filter((c) => c !== ctx.id) : p.candidates;
  const go = (t: string[]) => send(ev.act(id, t));
  const nm = (i: number) => (sel[i] ? ctx.who.name(sel[i]!) : "…");
  return (
    <Page foot={<>
      <Button wide disabled={!pickReady(sel, count, false)} onClick={() => go(sel)}>{fill(text.send, { a: nm(0), b: nm(1) })}</Button>
      {optional && text.skip && <Button wide variant="ghost" onClick={() => go([])}>{text.skip}</Button>}
    </>}>
      <Title sub={text.sub}>{text.title}</Title>
      <Chips ids={cands} ctx={ctx} sel={sel} onPick={(c) => setSel(togglePick(sel, c, count))} />
      {count === 2 && <Note>{fill(P.chosen, { n: sel.length, total: 2 })} {text.note}</Note>}
    </Page>
  );
}

function Potions({ ctx, p }: { ctx: Ctx; p: Extract<WwPrompt, { kind: "potions" }> }) {
  const [choice, setChoice] = useState<"life" | "death" | "none" | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const t = P.potions, victim = p.victim ? ctx.who.name(p.victim) : "";
  const targets = ctx.g.seats.filter((s) => s.alive && s.playerId !== ctx.id).map((s) => s.playerId);
  const ok = choice === "life" || choice === "none" || (choice === "death" && !!target);
  const label = choice === "life" ? fill(t.okLife, { a: victim }) : choice === "death" ? fill(t.okDeath, { a: target ? ctx.who.name(target) : "…" }) : choice === "none" ? t.okNone : t.none;
  const opt = (c: "life" | "death" | "none", title: string, sub: string, enabled: boolean) => (
    <button type="button" className="wwph-opt" data-on={choice === c || undefined} disabled={!enabled} aria-pressed={choice === c} onClick={() => { setChoice(c); setTarget(null); }}>
      <b>{title}</b>{sub && <span>{sub}</span>}
    </button>
  );
  return (
    <Page foot={<Button wide disabled={!ok} onClick={() => send(ev.act("witch", choice === "death" && target ? [target] : [], choice!))}>{label}</Button>}>
      <Title>{t.title}</Title>
      <div className="wwph-victim">
        {p.victim && <Avatar seed={ctx.who.avatar(p.victim) ?? ""} size={40} />}
        <span className="wwph-txt"><b>{p.victim ? fill(t.attacked, { a: victim }) : t.noVictim}</b><i>{p.victim ? t.attackedSub : t.noVictimSub}</i></span>
      </div>
      <div className="wwph-opts">
        {(p.single !== "death") && opt("life", t.life, p.life ? fill(t.lifeSub, { a: victim }) : t.once, p.life)}
        {(p.single !== "life") && opt("death", t.death, p.death ? t.deathSub : t.once, p.death)}
        {opt("none", t.none, "", true)}
      </div>
      {choice === "death" && <><p className="wwph-sub">{t.pickDeath}</p><Chips ids={targets} ctx={ctx} sel={target ? [target] : []} onPick={setTarget} /></>}
      {p.life && p.death && <Note>{t.once}</Note>}
    </Page>
  );
}

function Guess({ ctx, p }: { ctx: Ctx; p: Extract<WwPrompt, { kind: "guess" }> }) {
  const [r, setR] = useState<RoleId | null>(null);
  return (
    <Page foot={<Button wide disabled={!r} onClick={() => send(ev.act("tricky-dwarf", [p.target], r!))}>{fill(P.guess.send, { r: r ? ROLE_LABELS[r] : "…" })}</Button>}>
      <Title sub={fill(P.guess.sub, { a: ctx.who.name(p.target) })}>{P.guess.title}</Title>
      <div className="wwph-chips">{p.roles.map((x) => <button key={x} type="button" className="wwph-chip" aria-pressed={r === x} onClick={() => setR(x)}><img src={ROLE_META[x].icon} alt="" width={32} height={32} /><span>{ROLE_LABELS[x]}</span>{r === x && <b aria-hidden>✓</b>}</button>)}</div>
    </Page>
  );
}

// ── Chats ────────────────────────────────────────────────────────────────────
function ChatScreen({ ctx, village, prompt }: { ctx: Ctx; village?: ReactNode; prompt?: Extract<WwPrompt, { kind: "pick" }> }) {
  const { me, who } = ctx;
  const channels = channelsOf(me);
  const tabs: (ChatChannel | "village")[] = [...(village ? ["village" as const] : []), ...channels];
  const [tab, setTab] = useState<ChatChannel | "village">(tabs[0]!);
  const cur = tabs.includes(tab) ? tab : tabs[0]!;
  const label = (c: ChatChannel | "village") => (c === "village" ? P.villageTab : P.chat[c]);
  const tabRow = tabs.length > 1 && <div className="wwph-tabs" role="tablist">{tabs.map((c) => <button key={c} type="button" role="tab" aria-selected={c === cur} onClick={() => setTab(c)}>{label(c)}</button>)}</div>;
  if (cur === "village") return <Page top>{tabRow}{village}</Page>;
  const chat = me.chats[cur]!;
  const others = me.marks.wolves.filter((w) => w !== ctx.id).map(who.name);
  const wolfTitle = fill(P.wolfTitle, { names: [...others, P.you.toLowerCase()].join(", ").replace(/, ([^,]*)$/, " et $1") });
  const spy = cur === "wolves" && me.role === "little-girl";
  const [title, sub, icon] = cur === "wolves" ? (spy ? [P.spyTitle, P.spySub, "👁"] : [wolfTitle, P.wolfSub, "🐾"]) : [P.deadTitle, P.deadChatSub, "💀"];
  const mine = me.wolfTargets?.[ctx.id], tally = mine ? Object.values(me.wolfTargets ?? {}).filter((t) => t === mine).length : 0;
  const top = cur === "wolves" && prompt && (
    <div className="wwph-target">
      <select aria-label={P.noTarget} value={mine ?? ""} onChange={(e) => e.target.value && send(ev.act("wolves", [e.target.value]))}>
        <option value="" disabled>{P.noTarget}</option>
        {prompt.candidates.map((c) => <option key={c} value={c}>{c === mine ? fill(P.target, { a: who.name(c), n: tally }) : who.name(c)}</option>)}
      </select>
    </div>
  );
  return (
    <>{tabRow}<WwChatView key={cur} channel={cur} chat={chat} me={ctx.id} who={who} title={title} sub={sub} icon={icon} top={top || undefined}
      targets={cur === "wolves" ? me.wolfTargets : undefined} send={(name, data) => send(name === "chat" ? ev.chat(data.channel, data.text!) : ev.quick(data.channel, data.id!))} /></>
  );
}

// ── Jour ─────────────────────────────────────────────────────────────────────
function Vote({ ctx, p }: { ctx: Ctx; p: Extract<WwPrompt, { kind: "vote" }> }) {
  const { g, id, who } = ctx;
  const cur = myVote(g.votes, id);
  const [sel, setSel] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [quick, setQuick] = useState<VoteReason | null>(null);
  const [text, setText] = useState("");
  const votes = g.votes ?? {};
  const target = sel ?? cur;
  const required = !!target && target !== cur && needsReason(g.votes, target, id);
  const reason = reasonOf(quick, text);
  const close = () => { setSheet(false); setQuick(null); setText(""); };
  const done = () => { setSel(null); close(); };
  const cast = (r: string | null) => { if (target) send(ev.vote(target, r)); done(); };
  const withdraw = () => { send(ev.vote(null)); done(); };
  if (sheet && target) {
    return (
      <Page top foot={<><Button wide disabled={!reasonOk(required, reason)} onClick={() => cast(reason)}>{reason ? fill(P.vote.sendWhy, { a: who.name(target), r: VOTE_REASONS.includes(reason as VoteReason) ? ww(`ww.reason.${reason}`) : reason }) : fill(P.vote.send, { a: who.name(target) })}</Button><Button wide variant="ghost" onClick={close}>{P.vote.cancel}</Button></>}>
        <Title sub={required ? P.vote.mustWhy : P.vote.niceWhy}>{fill(P.vote.why, { a: who.name(target) })}</Title>
        <div className="wwph-reasons">
          {VOTE_REASONS.map((r) => <button key={r} type="button" className="wwph-pill" aria-pressed={quick === r && !text.trim()} onClick={() => { setQuick(r); setText(""); }}>{ww(`ww.reason.${r}`)}</button>)}
          <button type="button" className="wwph-pill" onClick={() => { setQuick(null); document.getElementById("wwph-why")?.focus(); }}>{P.vote.other}</button>
        </div>
        <input id="wwph-why" className="wwph-input" value={text} maxLength={60} placeholder={P.vote.free} aria-label={P.vote.free} onChange={(e) => { setText(e.target.value); setQuick(null); }} />
        <span className="wwph-count">{text.length}/60</span>
        <Note>{P.vote.seenBy}</Note>
      </Page>
    );
  }
  const foot = !target ? undefined : target === cur
    ? <Button wide variant="ghost" onClick={withdraw}>{P.vote.withdraw}</Button>
    : <>
      <Button wide onClick={() => (required ? setSheet(true) : cast(null))}>{cur ? fill(P.vote.change, { from: who.name(cur), a: who.name(target) }) : fill(P.vote.send, { a: who.name(target) })}</Button>
      {!required && <Button wide variant="ghost" onClick={() => setSheet(true)}>{P.vote.addReason}</Button>}
    </>;
  return (
    <Page top foot={foot}>
      <ul className="wwph-rows">
        {p.candidates.map((c) => {
          const vs = votes[c] ?? [];
          return (
            <li key={c}><button type="button" className="wwph-row" data-on={c === target || undefined} aria-pressed={c === target} onClick={() => setSel(c === sel ? null : c)}>
              <Avatar seed={who.avatar(c) ?? ""} size={40} />
              <span className="wwph-txt"><b>{who.name(c)}{c === cur && <em> · {P.vote.mine}</em>}</b><i>{vs.length ? fill(P.vote.against, { names: ctx.names(vs) }) : P.vote.none}</i></span>
              {vs.length > 0 && <strong aria-label={fill(P.vote.counter, { n: vs.length })}>{vs.length}</strong>}
            </button></li>
          );
        })}
      </ul>
      {!target && <Note>{P.vote.tap}</Note>}
      {target && target !== cur && !required && <Note>{fill(P.vote.optional, { a: who.name(target), n: (votes[target] ?? []).length })}</Note>}
      {target && target === cur && <Note>{P.vote.retouch}</Note>}
    </Page>
  );
}

function Mayor({ ctx, p }: { ctx: Ctx; p: Extract<WwPrompt, { kind: "mayor" }> }) {
  const [sel, setSel] = useState<string[]>([]);
  const t = P.mayor, cands = p.candidates.filter((c) => c !== ctx.id);
  return (
    <Page foot={<><Button wide disabled={!sel[0]} onClick={() => sel[0] && send(ev.vote(sel[0]))}>{fill(t.vote, { a: sel[0] ? ctx.who.name(sel[0]) : "…" })}</Button><Note>{t.secret}</Note></>}>
      <Title sub={p.candidates.length ? fill(t.cands, { names: ctx.names(p.candidates) }) : t.noCands}>{t.title}</Title>
      <button type="button" className="wwph-opt" data-on={p.running || undefined} disabled={p.running} onClick={() => send(ev.run())}>
        <b>⭐ {p.running ? t.running : t.run}</b><span>{t.runSub}</span>
      </button>
      <Chips ids={cands} ctx={ctx} sel={sel} onPick={(c) => setSel(togglePick(sel, c, 1))} />
    </Page>
  );
}

function Day({ ctx, kind }: { ctx: Ctx; kind: "day" | "dawn" | "reveal" | "wait" }) {
  const { g, who } = ctx;
  const logs = kind === "dawn" || kind === "reveal" ? recentLog(g.log, kind === "reveal") : [];
  const title = kind === "dawn" ? P.dawn : kind === "reveal" ? P.reveal : kind === "wait" ? (g.phase === "mayor" ? P.waitMayor : g.phase === "vote" ? P.waitVote : P.waitPower) : P.dayTitle;
  return (
    <Page>
      <Title sub={kind === "day" ? P.daySub : undefined}>{title}</Title>
      {logs.length > 0 && <ul className="wwph-log">{logs.map((l) => <li key={l.id}>{ww(l.key, l.args, who.name)}</li>)}</ul>}
      {kind === "wait" && g.progress && <Note>{g.progress.done}/{g.progress.total}</Note>}
      <Known ctx={ctx} />
    </Page>
  );
}

function Dead({ ctx }: { ctx: Ctx }) {
  const alive = ctx.g.seats.filter((s) => s.alive);
  const village = (
    <>
      <Title sub={P.deadSub}>{P.dead}</Title>
      <p className="wwph-sub">{fill(P.alive, { n: alive.length })}</p>
      <div className="wwph-chips">{alive.map((s) => <span key={s.playerId} className="wwph-chip"><Avatar seed={ctx.who.avatar(s.playerId) ?? ""} size={32} /><span>{ctx.who.name(s.playerId)}</span></span>)}</div>
      <Note>{P.deadNote}</Note>
    </>
  );
  return channelsOf(ctx.me).length ? <ChatScreen ctx={ctx} village={village} /> : <Page>{village}</Page>;
}

function Done({ ctx }: { ctx: Ctx }) {
  const { g, me, who } = ctx, w = g.winner;
  const won = !!w && w.players.includes(ctx.id);
  const order = [...g.seats].sort((a, b) => Number(w?.players.includes(b.playerId)) - Number(w?.players.includes(a.playerId)));
  return (
    <Page top>
      <Title sub={`${fill(P.youWere, { role: ROLE_LABELS[me.role] })} · ${won ? P.won : P.lost}`}>{ww(w ? `ww.say.end.${w.camp}` : "ww.say.end.none")}</Title>
      <ul className="wwph-rows">
        {order.map((s) => (
          <li key={s.playerId}><div className="wwph-row" data-on={w?.players.includes(s.playerId) || undefined}>
            <Avatar seed={who.avatar(s.playerId) ?? ""} size={40} /><span className="wwph-txt"><b>{who.name(s.playerId)}{s.playerId === ctx.id && <em> · {P.you}</em>}</b><i>{g.finalRoles?.[s.playerId] ? ROLE_LABELS[g.finalRoles[s.playerId]!] : ""}</i></span>
          </div></li>
        ))}
      </ul>
    </Page>
  );
}

// ── Téléphone ────────────────────────────────────────────────────────────────
/** Titre de l'en-tête : l'étape de nuit n'apparaît que pour le joueur qui joue (invite), sinon « Nuit n » pour tous. */
function titleOf(g: WwView, me: WwMe): string {
  const p = me.prompt;
  if (g.phase === "deal") return ww("ww.phase.deal");
  if (g.phase === "done") return P.over;
  if (g.phase === "night") {
    const step = !p ? "" : p.kind === "pick" ? (p.id === "wolves" ? P.wolvesStep : pickText(p.id).step) : p.kind === "potions" ? P.potions.step : p.kind === "guess" ? P.guess.step : "";
    return fill(P.night, { n: g.day }) + (step ? ` · ${step}` : "");
  }
  const sub = { vote: ww("ww.phase.vote"), mayor: ww("ww.phase.mayor"), reveal: ww("ww.phase.reveal"), power: p?.kind === "power" ? pickText(p.id).step : ww("ww.phase.power") }[g.phase as string];
  return fill(P.day, { n: g.day }) + (sub ? ` · ${sub}` : "");
}

/** Téléphone d'un joueur (ou hôte qui joue). L'invite (`me.prompt`) décide de l'écran ; le moteur n'envoie rien de plus. */
export function WwPhone({ view, g, timerSlot }: { view: RoomView; g: WwView; big?: boolean; timerSlot?: HTMLElement | null }) {
  const me = g.me!;
  const [rules, setRules] = useState(false);
  const last = useRef<string | null>(null);
  useEffect(() => { if (me.wake && me.wake !== last.current) buzz(); last.current = me.wake; }, [me.wake]);
  // Le jour se lève : tout le monde vibre une fois ; le vote s'ouvre : vibration pour qui doit voter.
  const phase = useRef(g.phase);
  useEffect(() => {
    if (phase.current !== g.phase) {
      if (g.phase === "dawn") buzz([200, 80, 200]);
      else if (g.phase === "vote" && me.prompt?.kind === "vote") buzz([100, 60, 100]);
    }
    phase.current = g.phase;
  }, [g.phase, me.prompt?.kind]);
  // Moins de 5 s et rien joué (l'invite existe encore) : un rappel, une fois par minuteur.
  const pending = !!me.prompt && me.prompt.kind !== "ready";
  useEffect(() => {
    const d = pending ? lastCallDelay(g.endsAt, Date.now()) : null;
    if (d === null) return;
    const t = setTimeout(() => buzz([120, 60, 120, 60, 120]), d);
    return () => clearTimeout(t);
  }, [pending, g.endsAt]);
  const players = new Map(view.players.map((p) => [p.playerId, p]));
  const who: Who = { name: (i) => players.get(i)?.pseudo ?? "?", avatar: (i) => players.get(i)?.avatar ?? null };
  const id = view.you.playerId ?? "";
  const ctx: Ctx = { g, me, id, who, names: (ids) => ids.map(who.name).join(", ") };
  const screen = screenOf(g), p = me.prompt;
  const night = g.phase === "deal" || g.phase === "night";
  let body: ReactNode;
  switch (screen) {
    case "deal": case "dealWait": body = <Deal ctx={ctx} ready={screen === "deal"} />; break;
    case "pick": case "power": body = <Pick key={`${g.day}${p!.kind === "pick" || p!.kind === "power" ? p!.id : ""}`} ctx={ctx} p={p as Extract<WwPrompt, { kind: "pick" | "power" }>} />; break;
    case "potions": body = <Potions key={g.day} ctx={ctx} p={p as Extract<WwPrompt, { kind: "potions" }>} />; break;
    case "guess": body = <Guess key={g.day} ctx={ctx} p={p as Extract<WwPrompt, { kind: "guess" }>} />; break;
    case "vote": body = <Vote key={g.day} ctx={ctx} p={p as Extract<WwPrompt, { kind: "vote" }>} />; break;
    case "mayor": body = <Mayor ctx={ctx} p={p as Extract<WwPrompt, { kind: "mayor" }>} />; break;
    case "chat": body = <ChatScreen ctx={ctx} prompt={p?.kind === "pick" && p.id === "wolves" ? p : undefined} />; break;
    case "dead": body = <Dead ctx={ctx} />; break;
    case "night": body = <Night ctx={ctx} />; break;
    case "done": body = <Done ctx={ctx} />; break;
    default: body = <Day ctx={ctx} kind={screen === "dawn" || screen === "reveal" || screen === "day" ? screen : "wait"} />;
  }
  const timed = g.endsAt > 0 && g.phase !== "done";
  return (
    <div className="wwph" data-time={night ? "night" : "day"}>
      <div className="wwph-bg" aria-hidden />
      <header className="wwph-bar">
        <span className="wwph-title">{night ? <Moon /> : <Sun />}<span>{titleOf(g, me)}</span></span>
        {g.phase !== "done" && <button type="button" className="wwph-rules" aria-pressed={rules} onClick={() => setRules(!rules)}><img src="/ww/bg/book.svg" alt="" width={18} height={17} />{P.rules}</button>}
      </header>
      {timed && timerSlot && createPortal(<PhaseTimer endsAt={g.endsAt} totalMs={g.endsAt - g.startedAt} tone={p ? "active" : "passive"} />, timerSlot)}
      {timed && <PhaseTimer endsAt={g.endsAt} totalMs={g.endsAt - g.startedAt} tone={p ? "active" : "passive"} part="bar" />}
      {g.phase === "night" && !rules && (p?.kind === "potions" || p?.kind === "guess" || (p?.kind === "pick" && !p.optional)) && (
        <button type="button" className="wwph-skipturn" onClick={() => send(ev.skip())}>{P.skipTurn}</button>
      )}
      <div className="wwph-main">{rules ? <Rules ctx={ctx} close={() => setRules(false)} /> : body}</div>
    </div>
  );
}
