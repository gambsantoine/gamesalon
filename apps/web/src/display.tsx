import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import QRCode from "qrcode";
import type { RoomView } from "@salon/core";
import { Avatar, Crown } from "./avatar";
import { conn } from "./net";
import { t } from "./i18n";
import { COLORS, INK, SHAPE_PATHS, SHAPE_NAMES, fmtSec, quizStatus, tq, useCountdown, type QuizViewData } from "./pages/QuizView";
import { GameView } from "./pages/GameView";

/**
 * Grand écran (TV, Host, Distanciel sur ordinateur/tablette) : mise en page des maquettes exprimée en « u ».
 *  - TV : maquettes 1280×720 → `--u` de index.css (min(vw/1280, vh/720)).
 *  - Host / Distanciel : maquettes 1440×900 → classe `.u-host` (min(vw/1440, vh/900)).
 * L'écran se remplit en entier (flex) : pas de cadre fixe ni de bandes.
 */
export const u = (n: number) => `calc(${n} * var(--u))`;
/** Taille de police en u, avec un plancher lisible quand la fenêtre est petite. */
export const fz = (n: number) => `max(${n <= 20 ? 12 : n <= 30 ? 15 : n <= 50 ? 20 : 26}px, ${u(n)})`;
/** `true` sous un écran TV (maquettes 1280×720), `false` pour Host / Distanciel (maquettes 1440×900). */
export const ScaleCtx = createContext(false);
export const useTv = () => useContext(ScaleCtx);
/** Valeur de `--u` en pixels (pour les calculs d'ajustement), identique à celle de la feuille de style. */
function unitPx(tv: boolean): number {
  if (innerWidth < 768 || innerHeight < 420) return 1;
  return Math.max(0.3, Math.min(innerWidth / (tv ? 1280 : 1440), innerHeight / (tv ? 720 : 900)));
}

/** Noms affichables des jeux ; un jeu inconnu s'affiche par son identifiant. */
const GAME_LABELS: Record<string, string> = { demo: "Démo buzz", quiz: "Quiz" };
export const gameLabel = (id: string) => GAME_LABELS[id] ?? id;

function useQr(url: string, width: number) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width }).then((d) => { if (alive) setQr(d); }).catch(() => { if (alive) setQr(""); });
    return () => { alive = false; };
  }, [url, width]);
  return qr;
}
function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

const display: CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
const chipRoom = (size: number, pad: [number, number] = [6, 16]): CSSProperties => ({ ...display, background: "#C6FF3D", color: "#0F0B24", borderRadius: 999, padding: `${u(pad[0])} ${u(pad[1])}`, fontSize: fz(size), fontWeight: 800, whiteSpace: "nowrap" });

/** En-tête « Rejoins sur … avec le code » + tuiles du code + QR (HostLobby / TvLobby) : compact et centré. */
function JoinHeader({ view }: { view: RoomView }) {
  const tv = useTv();
  const qr = useQr(`${location.origin}/play/${view.code}`, 400);
  const z = tv
    ? { r: 24, pad: [8, 14, 8, 22], gap: 18, p1: 18, p2: 15, m2: 2, tw: 44, th: 56, tr: 12, tf: 38, tg: 6, q: 64, qr: 12, qp: 6 }
    : { r: 28, pad: [12, 20, 12, 28], gap: 28, p1: 20, p2: 16, m2: 4, tw: 56, th: 70, tr: 14, tf: 48, tg: 10, q: 80, qr: 16, qp: 7 };
  return (
    <header style={{ alignSelf: "center", maxWidth: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", gap: u(z.gap), background: "#1B1540", borderRadius: u(z.r), padding: z.pad.map((n) => u(n)).join(" "), flex: "none" }}>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: fz(z.p1) }}>{t.joinAt} <b>{location.host}/play</b></p>
        <p style={{ margin: `${u(z.m2)} 0 0`, fontSize: fz(z.p2), color: "#C4BCEE" }}>{t.orWithCode}</p>
      </div>
      <p aria-label={`Code ${view.code.split("").join(" ")}`} style={{ margin: 0, display: "flex", gap: u(z.tg) }}>
        {view.code.split("").map((c, i) => (
          <span key={i} aria-hidden style={{ ...display, display: "flex", alignItems: "center", justifyContent: "center", width: u(z.tw), height: u(z.th), borderRadius: u(z.tr), background: "#C6FF3D", color: "#0F0B24", fontSize: fz(z.tf), fontWeight: 800 }}>{c}</span>
        ))}
      </p>
      {qr && <img src={qr} alt={`QR code de la room ${view.code}`} style={{ width: u(z.q), height: u(z.q), flex: "none", background: "#fff", borderRadius: u(z.qr), padding: u(z.qp), boxSizing: "border-box" }} />}
    </header>
  );
}

/** Pastilles joueurs : réduites ensemble pour que tout tienne dans la hauteur disponible (TvLobby 220 px, HostLobby 282 px). */
function Pills({ view }: { view: RoomView }) {
  const tv = useTv();
  const [ref, box] = useBox<HTMLUListElement>();
  const n = view.players.length;
  const base = unitPx(tv);
  const z = tv ? { w: 220, av: 56, f: 28, gap: 12, pad: [8, 20, 8, 8], crown: 24, h: 72 } : { w: 282, av: 96, f: 38, gap: 18, pad: [12, 28, 12, 12], crown: 34, h: 120 };
  let k = 1;
  if (box.w && box.h && n) {
    for (k = 1; k > 0.3; k -= 0.05) {
      const tw = z.w * base * k, th = z.h * base * k, gap = 20 * base * k;
      const cols = Math.max(1, Math.floor((box.w + gap) / (tw + gap)));
      const rows = Math.ceil(n / cols);
      if (rows * th + (rows - 1) * gap <= box.h) break;
    }
  }
  const s = (v: number) => v * base * k;
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {n === 0 && <p role="status" style={{ margin: "auto", fontSize: fz(30), color: "#C4BCEE", textAlign: "center" }}>{t.waitingPlayers}</p>}
      <ul ref={ref} aria-label={t.players} style={{ listStyle: "none", margin: 0, padding: 0, flex: n ? 1 : "none", minHeight: 0, overflow: "hidden", display: "flex", flexWrap: "wrap", alignContent: "center", justifyContent: "center", gap: s(20) }}>
        {view.players.map((p) => (
          <li key={p.playerId} title={p.pseudo} className="pop-in" style={{ display: "flex", alignItems: "center", gap: s(z.gap), width: s(z.w), boxSizing: "border-box", background: "#271E5E", borderRadius: 999, padding: `${s(z.pad[0]!)}px ${s(z.pad[1]!)}px ${s(z.pad[2]!)}px ${s(z.pad[3]!)}px`, minWidth: 0, opacity: p.present ? 1 : 0.5 }}>
            <Avatar seed={p.avatar} size={Math.round(s(z.av))} />
            <span style={{ ...display, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: Math.max(12, s(z.f)), fontWeight: 800, minWidth: 0, flex: 1 }}>{p.pseudo}{!p.present && <span className="sr-only"> ({t.absent})</span>}</span>
            {view.hostId === p.playerId && <span role="img" aria-label="Hôte" style={{ display: "flex", flex: "none" }}><Crown size={Math.round(s(z.crown))} /></span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barre du bas : pastille de room + mode + statut à gauche, contrôles à droite (maquettes Host et Tv). */
function Bar({ view, left, note, children }: { view: RoomView; left: ReactNode; note?: string; children?: ReactNode }) {
  const tv = useTv();
  const compact = tv && view.phase === "lobby"; // TvLobby : barre plus fine, centrée
  const chipSize = compact ? 14 : 18;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: compact ? "center" : "space-between", gap: `${u(8)} ${u(compact ? 12 : 16)}`, background: "#1B1540", borderRadius: 999, boxSizing: "border-box",
      padding: compact ? `${u(6)} ${u(20)}` : `${u(10)} ${u(12)} ${u(10)} ${u(28)}`, fontWeight: compact ? 700 : 700, fontSize: fz(compact ? 16 : 22), flex: "none" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: u(12), minWidth: 0 }}>
        <span style={chipRoom(chipSize, compact ? [4, 12] : [6, 16])}>{t.roomLabel} {view.code}</span>
        <span style={{ border: "2px solid #5B4FA8", borderRadius: 999, padding: compact ? `${u(2)} ${u(10)}` : tv ? `${u(4)} ${u(14)}` : `${u(6)} ${u(16)}`, fontSize: fz(chipSize), fontWeight: compact || tv ? 700 : 800, whiteSpace: "nowrap" }}>{t.modeLabels[view.mode]}</span>
        <span role="status" aria-live="polite" style={{ minWidth: 0 }}>{left}</span>
      </div>
      {(note || children) && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: u(10), minWidth: 0 }}>
          {note && <span style={{ paddingRight: u(16), fontSize: fz(18), fontWeight: 700, color: "#C4BCEE" }}>{note}</span>}
          {children}
        </div>
      )}
    </div>
  );
}

function StageLobby({ view, isHost }: { view: RoomView; isHost: boolean }) {
  return (
    <>
      <h1 className="sr-only">{t.roomLabel} {view.code} · lobby</h1>
      <JoinHeader view={view} />
      <Pills view={view} />
      {view.mode === "host" && isHost && (
        <p style={{ margin: 0, alignSelf: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: u(12), background: "#271E5E", borderRadius: 999, padding: `${u(10)} ${u(24)}`, fontSize: fz(18), color: "#C4BCEE", flex: "none", textAlign: "center", maxWidth: "100%", boxSizing: "border-box" }}>
          <svg aria-hidden viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#C6FF3D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none", width: u(24), height: u(24), minWidth: 18, minHeight: 18 }}><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>
          <span>Tu es l’animateur : pour jouer aussi, rejoins avec ton téléphone et le code <b style={{ color: "#F6F3FF" }}>{view.code}</b>.</span>
        </p>
      )}
    </>
  );
}

// ---- Quiz ---------------------------------------------------------------------------------------------------------------
function Circle({ g }: { g: QuizViewData }) {
  const intro = g.phase === "intro", summary = g.phase === "summary";
  const running = intro || summary || g.phase === "question";
  const left = useCountdown(g.endsAt, running);
  const secs = Math.ceil(left / 1000);
  const color = intro || summary ? "#fff" : g.phase === "question" ? "#C6FF3D" : "#5B4FA8";
  return (
    <span role="timer" aria-label={`${running ? secs : 0} secondes restantes`} style={{ ...display, display: "flex", alignItems: "center", justifyContent: "center", width: u(96), height: u(96), minWidth: 56, minHeight: 56, borderRadius: "50%", border: `${u(8)} solid ${color}`, boxSizing: "border-box", fontSize: fz(44), fontWeight: 800, flex: "none", fontVariantNumeric: "tabular-nums" }}>{running ? secs : 0}</span>
  );
}
function Bar2({ g, width }: { g: QuizViewData; width: number }) {
  const intro = g.phase === "intro";
  const running = intro || g.phase === "summary";
  const left = useCountdown(g.endsAt, running);
  const total = intro ? g.introMs : (g.summaryMs ?? 3000);
  return (
    <div aria-hidden style={{ width: `min(${u(width)}, 100%)`, height: u(12), minHeight: 6, borderRadius: 999, background: "#271E5E" }}>
      <div style={{ width: `${running ? Math.min(1, left / total) * 100 : 0}%`, height: "100%", borderRadius: 999, background: "#fff", transition: "width .2s linear" }} />
    </div>
  );
}

function Choice({ i, n, c, g, state, checked, onClick }: { i: number; n: number; c: { text?: string; image?: string }; g: QuizViewData; state: "open" | "locked" | "reveal"; checked?: boolean; onClick?: () => void }) {
  const tv = useTv();
  const revealed = state === "reveal";
  const right = !!g.question.correct?.includes(i);
  const mine = !!g.myChoices?.includes(i);
  const count = g.counts?.[i];
  const font = (tv ? 52 : 46) * (n >= 5 ? 0.75 : 1);
  const style: CSSProperties = {
    ...display, display: "flex", alignItems: "center", gap: u(24), borderRadius: u(36), padding: `0 ${u(tv ? 36 : 32)}`, minHeight: 0, minWidth: 0,
    fontSize: fz(font), fontWeight: 800, textAlign: "left", border: 0, background: COLORS[i], color: INK[i],
    opacity: revealed && !right ? 0.35 : 1, boxShadow: revealed && right ? `0 0 0 ${u(6)} #F6F3FF` : checked || (mine && state === "locked") ? `0 0 0 ${u(5)} #F6F3FF` : "none",
    cursor: onClick ? "pointer" : "default",
  };
  const body = (
    <>
      <span aria-hidden style={{ width: u(72), height: u(72), minWidth: 36, minHeight: 36, borderRadius: "50%", background: "rgba(15,11,36,.22)", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
        <svg viewBox="0 0 24 24" fill={INK[i]} style={{ width: u(tv ? 40 : 38), height: u(tv ? 40 : 38), minWidth: 18, minHeight: 18 }}>{SHAPE_PATHS[i]}</svg>
      </span>
      {g.question.multiple && !revealed && (
        <span aria-hidden style={{ width: u(40), height: u(40), minWidth: 22, minHeight: 22, flex: "none", borderRadius: u(8), border: `${u(4)} solid currentColor`, display: "grid", placeItems: "center", background: checked ? "#0F0B24" : "transparent", color: checked ? "#F6F3FF" : "inherit", fontSize: fz(28) }}>{checked ? "✓" : ""}</span>
      )}
      {c.image && <img src={c.image} alt="" draggable={false} style={{ height: "78%", maxWidth: "40%", objectFit: "contain", flex: "none", borderRadius: u(16) }} />}
      {c.text && <span style={{ minWidth: 0, flex: 1, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", lineHeight: 1.1, overflowWrap: "anywhere" }}>{c.text}</span>}
      {revealed && right && <span aria-hidden style={{ fontSize: fz(46), flex: "none" }}>✓</span>}
      {revealed && count !== undefined && (
        <span aria-hidden style={{ marginLeft: "auto", flex: "none", display: "flex", alignItems: "center", justifyContent: "center", minWidth: u(72), height: u(72), borderRadius: 999, background: "rgba(15,11,36,.35)", fontSize: fz(40), padding: `0 ${u(20)}`, color: "#fff", fontVariantNumeric: "tabular-nums" }}>{count}</span>
      )}
    </>
  );
  const label = [SHAPE_NAMES[i], c.text ?? "", revealed && right ? "bonne réponse" : "", revealed && count !== undefined ? `${count} ${tq.voters}` : ""].filter(Boolean).join(", ");
  if (onClick) return <button type="button" onClick={onClick} aria-pressed={g.question.multiple ? checked : undefined} aria-label={label} style={style}>{body}</button>;
  return <div role="img" aria-label={label} style={style}>{body}</div>;
}

function Summary({ view, g }: { view: RoomView; g: QuizViewData }) {
  const tv = useTv();
  const rows = g.speeds ?? [];
  const [ref, box] = useBox<HTMLOListElement>();
  const base = unitPx(tv);
  let k = 1;
  if (box.h && rows.length) for (k = 1; k > 0.35; k -= 0.05) if (rows.length * 64 * base * k + (rows.length - 1) * 8 * base * k <= box.h) break;
  const s = (v: number) => v * base * k;
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: u(14) }}>
      <h1 style={{ ...display, margin: 0, fontSize: fz(44), fontWeight: 800, textAlign: "center" }}>Qui a répondu, et à quelle vitesse ?</h1>
      <ol ref={ref} style={{ listStyle: "none", margin: 0, padding: 0, flex: 1, minHeight: 0, width: `min(${u(1000)}, 100%)`, display: "flex", flexDirection: "column", justifyContent: "center", gap: s(8), overflow: "hidden" }}>
        {rows.map((r, idx) => {
          const p = view.players.find((x) => x.playerId === r.playerId);
          if (!p) return null;
          const none = r.ms === null;
          const first = idx === 0 && !none;
          return (
            <li key={r.playerId} style={{ display: "flex", alignItems: "center", gap: s(16), borderRadius: 999, padding: `${s(8)}px ${s(28)}px ${s(8)}px ${s(12)}px`, background: first ? "#C6FF3D" : "#1B1540", color: first ? "#0F0B24" : "#F6F3FF", fontSize: Math.max(12, s(26)), fontWeight: 700, opacity: none ? 0.6 : 1 }}>
              <span style={{ ...display, width: s(44), textAlign: "center", fontSize: Math.max(12, s(34)), fontWeight: 800 }}>{none ? "–" : idx + 1}</span>
              <Avatar seed={p.avatar} size={Math.max(20, Math.round(s(48)))} />
              <span title={p.pseudo} style={{ ...display, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: Math.max(12, s(30)), fontWeight: 800 }}>{p.pseudo}</span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{none ? "n'a pas répondu" : fmtSec(r.ms!)}</span>
              {!none && <span role="img" aria-label={r.ok ? "bonne réponse" : "mauvaise réponse"} style={{ display: "grid", placeItems: "center", width: s(40), height: s(40), borderRadius: "50%", background: r.ok ? "#0F0B24" : "#FF5C9D", color: r.ok ? "#C6FF3D" : "#0F0B24", fontSize: Math.max(12, s(24)) }}>{r.ok ? "✓" : "✗"}</span>}
            </li>
          );
        })}
      </ol>
      <Bar2 g={g} width={560} />
    </div>
  );
}

function StageQuiz({ view }: { view: RoomView }) {
  const tv = useTv();
  const g = view.game?.view as QuizViewData | undefined;
  const [picked, setPicked] = useState<number[]>([]);
  useEffect(() => setPicked([]), [g?.question.id]);
  const readLeft = useCountdown(g?.endsAt ?? 0, g?.phase === "intro");
  if (!g) return null;
  const q = g.question;
  const intro = g.phase === "intro", summary = g.phase === "summary";
  const revealed = g.phase === "reveal" || summary || g.phase === "done";
  const isPlayer = view.you.role !== "display" && g.iAnswered !== undefined;
  const canAnswer = isPlayer && !g.iAnswered && g.phase === "question";
  const send = (choices: number[]) => conn.send({ t: "play.act", name: "answer", data: { choices } });
  const onPick = (i: number) => {
    if (!canAnswer) return;
    if (!q.multiple) { send([i]); return; }
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  };
  const state = revealed ? "reveal" : g.iAnswered ? "locked" : "open";
  const n = q.choices.length;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flex: "none" }}>
        <span style={chipRoom(22)}>{t.roomLabel} {view.code}</span>
        <Circle g={g} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: u(8), textAlign: "center", flex: "none" }}>
        <span style={{ fontSize: fz(26), fontWeight: 700, color: "#C4BCEE" }}>{tq.question} {g.index + 1}/{g.total}{q.multiple ? ` · ${tq.multiple}` : ""}</span>
        {!summary && <h1 style={{ ...display, margin: 0, maxWidth: u(tv ? 1000 : 1100), fontSize: fz(tv ? 72 : 60), lineHeight: 1.05, fontWeight: 800, letterSpacing: "-.02em", overflowWrap: "anywhere" }}>{q.text}</h1>}
      </div>
      {intro && (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: u(18) }}>
          {q.image && <img src={q.image} alt="" draggable={false} style={{ minHeight: 0, maxHeight: `min(55%, ${u(340)})`, maxWidth: `min(${u(640)}, 100%)`, objectFit: "contain", borderRadius: u(36) }} />}
          <p style={{ margin: 0, fontSize: fz(24), color: "#C4BCEE", textAlign: "center" }}>{tq.reading} {Math.max(0, Math.ceil(readLeft / 1000))} s</p>
          <Bar2 g={g} width={560} />
        </div>
      )}
      {summary && <Summary view={view} g={g} />}
      {!intro && !summary && (
        <>
          {q.image && <img src={q.image} alt="" draggable={false} style={{ alignSelf: "center", minHeight: 0, maxHeight: "22%", objectFit: "contain", borderRadius: u(24), flex: "0 1 auto" }} />}
          <div style={{ flex: 1, minHeight: 0, display: "grid", gap: u(n >= 5 ? 24 : 48), gridTemplateColumns: n <= 3 ? "minmax(0,1fr)" : "repeat(2,minmax(0,1fr))", gridAutoRows: "minmax(0,1fr)" }}>
            {q.choices.map((c, i) => (
              <Choice key={i} i={i} n={n} c={c} g={g} state={state} checked={g.iAnswered ? g.myChoices?.includes(i) : picked.includes(i)} onClick={canAnswer ? () => onPick(i) : undefined} />
            ))}
          </div>
          {canAnswer && q.multiple && (
            <button disabled={picked.length === 0} onClick={() => send(picked)} className="d-lime" style={{ alignSelf: "center", flex: "none" }}>{tq.validate}</button>
          )}
        </>
      )}
    </>
  );
}

// ---- Résultats ------------------------------------------------------------------------------------------------------------
function StageResults({ view }: { view: RoomView }) {
  const tv = useTv();
  const local = view.game?.scores ?? {};
  const qv = view.game?.view as QuizViewData | undefined;
  const rights = qv?.rights;
  const rows = [...view.players].sort((a, b) => (local[b.playerId] ?? 0) - (local[a.playerId] ?? 0) || b.score - a.score);
  const [ref, box] = useBox<HTMLDivElement>();
  const base = unitPx(tv);
  let k = 1;
  // chaque ligne ≈ 72 u + 8 u d'espacement, l'en-tête ≈ 30 u : tout tient dans la hauteur disponible
  if (box.h && rows.length) for (k = 1; k > 0.3; k -= 0.05) if ((rows.length * 80 + 30) * base * k <= box.h) break;
  const s = (v: number) => v * base * k;
  const fs = (v: number) => Math.max(12, s(v));
  const podium = rows.slice(0, 3);
  const podH = tv ? [250, 330, 190] : [287, 379, 218];
  const pod = [[podium[1], 2, "#3DDCFF", podH[0]!], [podium[0], 1, "#C6FF3D", podH[1]!], [podium[2], 3, "#FFB43D", podH[2]!]] as const;
  const th: CSSProperties = { fontWeight: 700, textAlign: "right", padding: 0 };
  return (
    <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: `minmax(0,1fr) minmax(0,${u(tv ? 500 : 560)})`, gap: u(16) }}>
      <div style={{ minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", gap: u(2) }}>
        <h1 style={{ ...display, margin: 0, fontSize: fz(48), lineHeight: 1.1, fontWeight: 800, flex: "none" }}>{t.results}</h1>
        <div ref={ref} style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "separate", borderSpacing: `0 ${s(8)}px`, textAlign: "left", fontSize: fs(24) }}>
            <colgroup><col style={{ width: s(70) }} /><col />{rights && <col style={{ width: s(130) }} />}<col style={{ width: s(150) }} /><col style={{ width: s(130) }} /></colgroup>
            <thead style={{ fontSize: fs(15), color: "#C4BCEE" }}>
              <tr>
                <th style={{ ...th, textAlign: "left", paddingLeft: s(20) }}>Rang</th>
                <th><span className="sr-only">Joueur</span></th>
                {rights && <th style={th}>Bonnes</th>}
                <th style={th}>{t.localScore}</th>
                <th style={{ ...th, paddingRight: s(24) }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => {
                const first = i === 0;
                const cell: CSSProperties = { background: first ? "#C6FF3D" : "#1B1540", color: first ? "#0F0B24" : "#F6F3FF", fontWeight: 700, padding: `${s(14)}px 0` };
                return (
                  <tr key={p.playerId}>
                    <td style={{ ...cell, ...display, paddingLeft: s(20), borderRadius: "999px 0 0 999px", fontSize: fs(30), fontWeight: 800 }}>{i + 1}</td>
                    <td style={{ ...cell, overflow: "hidden" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: s(14), minWidth: 0 }}>
                        <Avatar seed={p.avatar} size={Math.max(20, Math.round(s(44)))} />
                        <span title={p.pseudo} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.pseudo}</span>
                      </span>
                    </td>
                    {rights && <td style={{ ...cell, textAlign: "right", opacity: 0.9 }}>{rights[p.playerId] ?? 0}/{qv?.total}</td>}
                    <td style={{ ...cell, textAlign: "right" }}>+{local[p.playerId] ?? 0}</td>
                    <td style={{ ...cell, ...display, textAlign: "right", paddingRight: s(24), borderRadius: "0 999px 999px 0", fontSize: fs(30), fontWeight: 800 }}>{p.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div aria-hidden style={{ background: "#1B1540", borderRadius: u(36), padding: `${u(20)} ${u(24)} 0`, display: "flex", alignItems: "flex-end", justifyContent: "center", gap: u(12), overflow: "hidden", minHeight: 0, boxSizing: "border-box" }}>
        {pod.map(([p, rank, color, h], k2) => p ? (
          <div key={p.playerId} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: u(6), height: "100%", justifyContent: "flex-end" }}>
            <Avatar seed={p.avatar} size={Math.max(32, Math.round(84 * base))} />
            <span style={{ ...display, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: fz(26), fontWeight: 800 }}>{p.pseudo}</span>
            <div style={{ width: "100%", height: u(h), maxHeight: "62%", boxSizing: "border-box", borderRadius: `${u(24)} ${u(24)} 0 0`, background: color, color: "#0F0B24", display: "flex", flexDirection: "column", alignItems: "center", paddingTop: u(14) }}>
              <span style={{ ...display, fontSize: fz(64), lineHeight: 1, fontWeight: 800 }}>{rank}</span>
              <span style={{ fontSize: fz(20), fontWeight: 700 }}>{p.score} pts</span>
            </div>
          </div>
        ) : <div key={k2} style={{ flex: 1 }} />)}
      </div>
    </div>
  );
}

/** Pile d'avatars de ceux qui ont déjà répondu (HostQuestion). */
function Answered({ view, g }: { view: RoomView; g: QuizViewData }) {
  const tv = useTv();
  const ids = (g.answeredIds ?? []).slice(0, 6);
  return (
    <span style={{ display: "flex", alignItems: "center", gap: u(14) }}>
      <span aria-hidden style={{ display: "flex", alignItems: "center", paddingLeft: u(14) }}>
        {ids.map((id) => {
          const p = view.players.find((x) => x.playerId === id);
          return p ? <span key={id} style={{ marginLeft: u(-14), border: `${u(3)} solid #1B1540`, borderRadius: "50%", display: "flex" }}><Avatar seed={p.avatar} size={Math.max(24, Math.round(44 * unitPx(tv)))} /></span> : null;
        })}
      </span>
      <span>{g.answered}/{g.players} {tq.answers}</span>
    </span>
  );
}

export function StageRoom({ view, status, children }: { view: RoomView; status: string; children?: ReactNode }) {
  const isHost = view.you.role === "host";
  const tv = view.you.role === "display";
  const quiz = view.game?.id === "quiz";
  const g = quiz ? (view.game?.view as QuizViewData | undefined) : undefined;
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  let left: ReactNode;
  if (view.phase === "playing" && quiz && g) {
    const st = quizStatus(view);
    left = g.phase === "question" ? <Answered view={view} g={g} /> : st;
  } else if (view.phase === "results") left = t.results;
  else if (view.phase === "playing") left = view.selectedGame ? gameLabel(view.selectedGame) : "";
  else left = view.selectedGame ? `Jeu choisi : ${gameLabel(view.selectedGame)}` : t.waitingForChoice;
  const tvQuizPlaying = tv && view.phase === "playing" && quiz && !!g; // TvJeu : pas de barre du bas
  return (
    <ScaleCtx.Provider value={tv}>
      <main className={tv ? undefined : "u-host"} style={{ height: "100dvh", width: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: u(16), overflow: "hidden", background: "#0F0B24", color: "#F6F3FF",
        padding: `max(${u(24)}, env(safe-area-inset-top)) max(${u(24)}, env(safe-area-inset-right)) max(${u(24)}, env(safe-area-inset-bottom)) max(${u(24)}, env(safe-area-inset-left))` }}>
        {status !== "open" && <p role="status" style={{ margin: 0, textAlign: "center", fontWeight: 700, color: "#FFB43D", flex: "none", fontSize: fz(20) }}>{t.reconnecting}</p>}
        {view.phase === "lobby" && <StageLobby view={view} isHost={isHost} />}
        {view.phase === "playing" && (quiz ? <StageQuiz view={view} /> : <div style={{ flex: 1, minHeight: 0, display: "flex", justifyContent: "center" }}><GameView view={view} big /></div>)}
        {view.phase === "results" && <StageResults view={view} />}
        {tvQuizPlaying ? <p role="status" aria-live="polite" className="sr-only">{quizStatus(view)}</p>
          : <Bar view={view} left={left} note={tv && view.phase === "results" ? "L’hôte revient au lobby depuis son écran" : undefined}>{children}</Bar>}
      </main>
    </ScaleCtx.Provider>
  );
}
