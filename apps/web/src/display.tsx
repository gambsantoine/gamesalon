import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import QRCode from "qrcode";
import type { RoomView } from "@salon/core";
import { THEMES } from "@salon/game-quiz";
import { Avatar, hueColor } from "./avatar";
import { conn, useNet } from "./net";
import { t, tb, tu, tw } from "./i18n";
import { ThemeGallery } from "./ThemeGallery";
import { COLORS, INK, SHAPE_PATHS, SHAPE_NAMES, fmtSec, quizStatus, tq, useCountdown, SoundToggle, SoundUnlock, type QuizViewData } from "./pages/QuizView";
import { GameView } from "./pages/GameView";
import { Timer } from "./Timer";
import { useQuizSounds } from "./sound";
/** Reste monté pendant toute la partie (y compris les résultats) : joue les sons du quiz sur l'écran principal. */
function SoundDriver({ view }: { view: RoomView }) { useQuizSounds(view, true); return view.game?.id === "blindtest" ? null : <SoundUnlock />; } // blind test : son activé par le bouton de l’écran (un seul bouton)
import { ConfirmModal } from "./Modal";
import { BLIND_THEMES } from "@salon/game-blindtest/meta";
import { blindStatus } from "./pages/BlindTestView";
import { WhoSetup, whoStatus } from "./pages/WhoIsMostView";
import { uywStatus } from "./pages/UywView";
import { undercoverStatus } from "./pages/UndercoverView";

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
  // Téléphone : même formule que `--u` dans index.css (clamp(.82px, min(.2564vw, .1185vh), 1.3px)).
  if (innerWidth < 768 || innerHeight <= 420) return Math.min(1.3, Math.max(0.82, Math.min(innerWidth * 0.002564, innerHeight * 0.001185)));
  const s = Math.min(innerWidth / (tv ? 1280 : 1440), innerHeight / (tv ? 720 : 900));
  return Math.max(0.3, tv ? s : Math.min(s, 0.18 + 0.82 * s));
}

/** Noms affichables des jeux ; un jeu inconnu s'affiche par son identifiant. */
const GAME_LABELS: Record<string, string> = { demo: "Démo buzz", quiz: "Quiz", blindtest: "Blind test", whoismost: "Le Grand Vote", uyw: "Use Your Words", undercover: "Undercover" };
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

/** Liste plus haute que son cadre : sur la TV elle défile seule (aller-retour avec pause aux extrémités). */
function useAutoScroll(ref: { current: HTMLElement | null }, on: boolean, dep: number) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !on || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, dir = 1, pauseUntil = performance.now() + 2500, y = 0, last = performance.now();
    const tick = (now: number) => {
      const max = el.scrollHeight - el.clientHeight;
      if (max > 4 && now > pauseUntil) {
        y = Math.min(max, Math.max(0, y + dir * 0.04 * (now - last)));
        el.scrollTop = y;
        if (y >= max || y <= 0) { dir = -dir; pauseUntil = now + 2500; }
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ref, on, dep]);
}

const display: CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
const chipRoom = (size: number, pad: [number, number] = [6, 16]): CSSProperties => ({ ...display, background: "#C6FF3D", color: "#0F0B24", borderRadius: 999, padding: `${u(pad[0])} ${u(pad[1])}`, fontSize: fz(size), fontWeight: 800, whiteSpace: "nowrap" });

/** En-tête « Rejoins sur … avec le code » + tuiles du code + QR (HostLobby / TvLobby) : compact et centré. */
function JoinHeader({ view, noQr }: { view: RoomView; noQr?: boolean }) {
  const tv = useTv();
  const qr = useQr(`${location.origin}/play/${view.code}`, 900);
  const [big, setBig] = useState(false);
  const hk = !tv && innerWidth >= 1600 ? 0.86 : 1; // la planche Fhd garde le bandeau ≈ 15 % plus petit que l'échelle du reste
  const z0 = tv
    ? { r: 24, pad: [8, 14, 8, 22], gap: 18, p1: 18, p2: 15, m2: 2, tw: 44, th: 56, tr: 12, tf: 38, tg: 6, q: 176, qr: 16, qp: 8 }
    : { r: 28, pad: [12, 20, 12, 28], gap: 28, p1: 20, p2: 16, m2: 4, tw: 56, th: 70, tr: 14, tf: 48, tg: 10, q: 120, qr: 14, qp: 6 };
  const z = { ...z0, r: z0.r * hk, pad: z0.pad.map((n) => n * hk), gap: z0.gap * hk, p1: z0.p1 * hk, p2: z0.p2 * hk, tw: z0.tw * hk, th: z0.th * hk, tr: z0.tr * hk, tf: z0.tf * hk, tg: z0.tg * hk, q: z0.q * hk };
  return (
    <header style={{ alignSelf: "center", maxWidth: "100%", boxSizing: "border-box", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: u(z.gap), background: "#1B1540", borderRadius: u(z.r), padding: z.pad.map((n) => u(n)).join(" "), flex: "none" }}>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: fz(z.p1) }}>{t.joinAt} <b>{location.host}/play</b></p>
        <p style={{ margin: `${u(z.m2)} 0 0`, fontSize: fz(z.p2), color: "#C4BCEE" }}>{t.orWithCode}</p>
      </div>
      <p style={{ margin: 0, display: "flex", gap: u(z.tg) }}>
        <span className="sr-only">{`Code ${view.code.split("").join(" ")}`}</span>
        {view.code.split("").map((c, i) => (
          <span key={i} aria-hidden style={{ ...display, display: "flex", alignItems: "center", justifyContent: "center", width: `max(30px, ${u(z.tw)})`, height: `max(40px, ${u(z.th)})`, borderRadius: u(z.tr), background: "#C6FF3D", color: "#0F0B24", fontSize: `max(26px, ${u(z.tf)})`, fontWeight: 800 }}>{c}</span>
        ))}
      </p>
      {qr && !noQr && (
        <button type="button" onClick={() => setBig(true)} aria-haspopup="dialog" aria-label={`Agrandir le QR code de la room ${view.code}`} title="Agrandir le QR code" style={{ flex: "none", padding: 0, border: 0, background: "transparent", cursor: "zoom-in", lineHeight: 0 }}>
          <img src={qr} alt="" style={{ width: `max(72px, ${u(z.q)})`, height: `max(72px, ${u(z.q)})`, background: "#fff", borderRadius: u(z.qr), padding: u(z.qp), boxSizing: "border-box", imageRendering: "pixelated" }} />
        </button>
      )}
      {big && qr && <QrModal src={qr} code={view.code} onClose={() => setBig(false)} />}
    </header>
  );
}

/** Pastilles joueurs : réduites ensemble pour que tout tienne dans la hauteur disponible (TvLobby 220 px, HostLobby 282 px). */
function Pills({ view }: { view: RoomView }) {
  const tv = useTv();
  const [ref, box] = useBox<HTMLUListElement>();
  const n = view.players.length;
  // pastilles : pleine échelle de la maquette (la planche Fhd les agrandit comme l'écran), contrairement au reste de l'interface Host plafonné
  const base = innerWidth < 768 || innerHeight <= 420 ? 1 : Math.max(0.3, Math.min(innerWidth / (tv ? 1280 : 1440), innerHeight / (tv ? 720 : 900)));
  const z0 = tv ? { w: 220, av: 52, f: 24, gap: 12, pad: [8, 20, 8, 8], crown: 24, h: 68 } : { w: 282, av: 80, f: 28, gap: 14, pad: [10, 24, 10, 10], crown: 30, h: 100 };
  // la pastille s'élargit pour que le plus long pseudo tienne en entier (jamais de « Basti… »)
  const longest = Math.min(15, Math.max(0, ...view.players.map((p) => p.pseudo.length)));
  const z = { ...z0, w: Math.max(z0.w, Math.ceil(z0.av + z0.gap + z0.pad[1]! + z0.pad[3]! + longest * z0.f * 0.98)) };
  const canKick = view.you.role === "host";
  const [target, setTarget] = useState<{ playerId: string; pseudo: string } | null>(null);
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
          <li key={p.playerId} title={p.pseudo} className="pop-in" style={{ position: "relative", display: "flex", alignItems: "center", gap: s(z.gap), width: "max-content", maxWidth: s(z.w), boxSizing: "border-box", background: "#271E5E", borderRadius: 999, padding: `${s(z.pad[0]!)}px ${s(z.pad[1]!)}px ${s(z.pad[2]!)}px ${s(z.pad[3]!)}px`, minWidth: 0, opacity: p.present ? 1 : 0.75, outline: p.present ? undefined : `2px dashed #8E84D6`, outlineOffset: -2 }}>
            <Avatar seed={p.avatar} size={Math.round(s(z.av))} />
            <span style={{ ...display, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: Math.max(12, s(z.f)), fontWeight: 800, minWidth: 0, flex: "0 1 auto" }}>{p.pseudo}{!p.present && <span className="sr-only"> ({t.absent})</span>}</span>
            {canKick && p.playerId !== view.you.playerId && <button type="button" onClick={() => setTarget(p)} aria-label={`${t.kick} ${p.pseudo}`} title={`${t.kick} ${p.pseudo}`} style={{ position: "absolute", inset: 0, borderRadius: 999, border: 0, background: "transparent", cursor: "pointer" }} />}
          </li>
        ))}
      </ul>
      {target && (
        <ConfirmModal title={t.kickTitle} confirmLabel={`${t.kick} ${target.pseudo}`} cancelLabel={t.cancel} danger
          onCancel={() => setTarget(null)} onConfirm={() => { conn.send({ t: "host.kick", playerId: target.playerId }); setTarget(null); }}>
          <p style={{ margin: 0 }}>{t.kickText.replace("{name}", target.pseudo)}</p>
        </ConfirmModal>
      )}
    </div>
  );
}

/** Barre du bas : pastille de room + mode + statut à gauche, contrôles à droite (maquettes Host et Tv). */
function Bar({ view, left, note, children }: { view: RoomView; left: ReactNode; note?: string; children?: ReactNode }) {
  const tv = useTv();
  const compact = tv && view.phase === "lobby"; // TvLobby : barre plus fine, centrée
  const chipSize = compact ? 16 : 18;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: compact ? "center" : "space-between", gap: `${u(8)} ${u(compact ? 12 : 16)}`, background: "#1B1540", borderRadius: 999, boxSizing: "border-box",
      padding: compact ? `${u(6)} ${u(20)}` : `${u(10)} ${u(12)} ${u(10)} ${u(28)}`, fontWeight: compact ? 700 : 700, fontSize: fz(compact ? 18 : 22), flex: "none" }}>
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

/** QR code en grand dans une fenêtre (clic sur le petit QR du bureau) : Échap, clic dehors ou « Fermer » pour fermer. */
function QrModal({ src, code, onClose }: { src: string; code: string; onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,11,36,.85)", padding: 16 }}>
      <section role="dialog" aria-modal="true" aria-label={`QR code de la room ${code}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, background: "#1B1540", borderRadius: 36, padding: 28, boxShadow: "0 0 0 3px #3A2F82", maxHeight: "96dvh", boxSizing: "border-box" }}>
        <img src={src} alt={`QR code de la room ${code}`} style={{ width: "min(78vmin, 640px)", height: "min(78vmin, 640px)", background: "#fff", borderRadius: 24, padding: 20, boxSizing: "border-box", imageRendering: "pixelated" }} />
        <p style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{location.host}/play · code <b style={{ color: "#C6FF3D" }}>{code}</b></p>
        <button ref={ref} type="button" onClick={onClose} className="d-ghost">Fermer</button>
      </section>
    </div>
  );
}

/** QR code de la TV : grand, à gauche, au milieu de la hauteur (scan facile de loin). */
function TvQr({ view }: { view: RoomView }) {
  const qr = useQr(`${location.origin}/play/${view.code}`, 900);
  const size = `max(170px, min(${u(320)}, 50dvh, 28vw))`;
  if (!qr) return null;
  return (
    <figure style={{ margin: 0, flex: "none", display: "flex", flexDirection: "column", alignItems: "center", gap: u(12) }}>
      <img src={qr} alt={`QR code de la room ${view.code}`} style={{ width: size, height: size, background: "#fff", borderRadius: u(28), padding: u(16), boxSizing: "border-box", imageRendering: "pixelated" }} />
      <figcaption style={{ fontSize: fz(20), fontWeight: 700, color: "#C4BCEE" }}>Scanne pour rejoindre</figcaption>
    </figure>
  );
}

function StageLobby({ view, isHost }: { view: RoomView; isHost: boolean }) {
  const tv = useTv();
  const body = (
    <>
      {!tv && <JoinHeader view={view} />}
      {view.locked && <p role="status" style={{ margin: 0, alignSelf: "center", display: "flex", alignItems: "center", gap: u(10), background: "#FFB43D", color: "#0F0B24", borderRadius: 999, padding: `${u(6)} ${u(20)}`, fontSize: fz(18), fontWeight: 800, flex: "none", textAlign: "center", maxWidth: "100%", boxSizing: "border-box" }}><span aria-hidden>🔒</span>{t.roomLockedBanner}</p>}
      <Pills view={view} />
      {view.mode === "host" && isHost && (
        <p style={{ margin: 0, alignSelf: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: u(12), background: "#271E5E", borderRadius: 999, padding: `${u(10)} ${u(24)}`, fontSize: fz(18), color: "#C4BCEE", flex: "none", textAlign: "center", maxWidth: "100%", boxSizing: "border-box" }}>
          <svg aria-hidden viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#C6FF3D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none", width: u(24), height: u(24), minWidth: 18, minHeight: 18 }}><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>
          <span>Tu es l’animateur : pour jouer aussi, rejoins avec ton téléphone et le code <b style={{ color: "#F6F3FF" }}>{view.code}</b>.</span>
        </p>
      )}
    </>
  );
  return (
    <>
      <h1 className="sr-only">{t.roomLabel} {view.code} · lobby</h1>
      {tv ? (
        <>
          <JoinHeader view={view} noQr /> {/* centré en haut, sur toute la largeur */}
          <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", gap: u(32) }}>
            <TvQr view={view} />
            <div style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", gap: u(16) }}>{body}</div>
          </div>
        </>
      ) : body}
    </>
  );
}

// ---- Quiz ---------------------------------------------------------------------------------------------------------------
function Circle({ g }: { g: QuizViewData }) {
  const intro = g.phase === "intro", summary = g.phase === "summary", reveal = g.phase === "reveal";
  const running = intro || summary || reveal || g.phase === "question";
  const total = intro ? g.introMs : summary ? (g.summaryMs ?? 3000) : reveal ? (g.revealMs ?? 5000) : g.seconds * 1000;
  return <Timer endsAt={g.endsAt} totalMs={total} active={running} tone={g.phase === "question" ? "active" : "passive"} variant="ring" size={`max(3.5rem, ${u(96)})`} />;
}
function Bar2({ g, width }: { g: QuizViewData; width: number }) {
  const intro = g.phase === "intro";
  const running = intro || g.phase === "summary" || g.phase === "reveal";
  const total = intro ? g.introMs : g.phase === "reveal" ? (g.revealMs ?? 5000) : (g.summaryMs ?? 3000);
  return <div aria-hidden style={{ width: `min(${u(width)}, 100%)` }}><Timer endsAt={g.endsAt} totalMs={total} active={running} tone="passive" variant="bar" /></div>;
}

/** Réduction par palier de la taille d'un texte selon sa longueur (questions de 140 caractères, choix de 30+ caractères). */
const lenScale = (len: number, tiers: [number, number][]) => { for (const [max, k] of tiers) if (len <= max) return k; return tiers[tiers.length - 1]![1] * 0.85; };
const TITLE_TIERS: [number, number][] = [[40, 1], [70, 0.82], [100, 0.68], [140, 0.56], [200, 0.48]];
const CHOICE_TIERS: [number, number][] = [[14, 1], [24, 0.8], [36, 0.62], [60, 0.5]];

function Choice({ i, n, c, g, state, checked, onClick }: { i: number; n: number; c: { text?: string; image?: string }; g: QuizViewData; state: "open" | "locked" | "reveal"; checked?: boolean; onClick?: () => void }) {
  const tv = useTv();
  const revealed = state === "reveal";
  const right = !!g.question.correct?.includes(i);
  const mine = !!g.myChoices?.includes(i);
  const count = g.counts?.[i];
  const longest = Math.max(0, ...g.question.choices.map((x) => (x.text ?? "").length));
  const font = (tv ? 52 : 46) * (n >= 5 ? 0.75 : 1) * lenScale(longest, CHOICE_TIERS) * (n === 2 && longest <= 14 ? 1.15 : 1);
  const style: CSSProperties = {
    ...display, display: "flex", alignItems: "center", gap: u(24), borderRadius: u(36), padding: `0 ${u(tv ? 36 : 32)}`, minHeight: 0, minWidth: 0,
    fontSize: `max(${n <= 4 && longest <= 40 ? 24 : 18}px, ${u(font)})`, fontWeight: 800, textAlign: "left", border: 0, background: COLORS[i], color: INK[i],
    opacity: revealed && !right ? 0.35 : 1, boxShadow: revealed && right ? `0 0 0 ${u(6)} #F6F3FF` : checked || (mine && state === "locked") ? `0 0 0 ${u(5)} #F6F3FF` : "none",
    cursor: onClick ? "pointer" : "default", gridColumn: n === 3 && i === 2 ? "1 / -1" : undefined,
  };
  const body = (
    <>
      <span aria-hidden style={{ height: `min(${u(72)}, 78%)`, aspectRatio: "1", minHeight: 28, borderRadius: "50%", background: "rgba(15,11,36,.22)", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
        <svg viewBox="0 0 24 24" fill={INK[i]} style={{ width: "55%", height: "55%" }}>{SHAPE_PATHS[i]}</svg>
      </span>
      {g.question.multiple && !revealed && (
        <span aria-hidden style={{ width: u(40), height: u(40), minWidth: 22, minHeight: 22, flex: "none", borderRadius: u(8), border: `${u(4)} solid currentColor`, display: "grid", placeItems: "center", background: checked ? "#0F0B24" : "transparent", color: checked ? "#F6F3FF" : "inherit", fontSize: fz(28) }}>{checked ? "✓" : ""}</span>
      )}
      {c.image && <img src={c.image} alt="" draggable={false} style={{ height: "78%", maxWidth: "40%", objectFit: "contain", flex: "none", borderRadius: u(16) }} />}
      {c.text && <span style={{ minWidth: 0, flex: 1, lineHeight: 1.1, overflowWrap: "anywhere" }}>{c.text}</span>}
      {revealed && count !== undefined && (
        <span aria-hidden style={{ marginLeft: "auto", flex: "none", display: "flex", alignItems: "center", justifyContent: "center", gap: u(10), minWidth: u(90), height: `min(${u(64)}, 74%)`, boxSizing: "border-box", borderRadius: 999, background: "rgba(15,11,36,.35)", fontSize: fz(34), padding: `0 ${u(18)}`, color: "#fff", fontVariantNumeric: "tabular-nums" }}>{right && "✓"}{count}</span>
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
  // beaucoup de joueurs : plusieurs colonnes plutôt que des lignes minuscules
  const cols = rows.length > 24 ? 3 : rows.length > 12 ? 2 : 1;
  const perCol = Math.max(1, Math.ceil(rows.length / cols));
  let k = 1;
  if (box.h && rows.length) for (k = 1; k > 0.35; k -= 0.05) if (perCol * 72 * base * k + (perCol - 1) * 8 * base * k <= box.h) break;
  const s = (v: number) => v * base * k;
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: u(14) }}>
      <h1 style={{ ...display, margin: 0, fontSize: fz(44), fontWeight: 800, textAlign: "center" }}>Qui a répondu, et à quelle vitesse ?</h1>
      <ol ref={ref} style={{ listStyle: "none", margin: 0, padding: 0, flex: 1, minHeight: 0, width: `min(${u(cols > 1 ? 1200 : 1000)}, 100%)`, display: "grid", gridAutoFlow: "column", gridTemplateRows: `repeat(${perCol}, auto)`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, alignContent: "center", columnGap: s(16), rowGap: s(8), overflow: "hidden" }}>
        {rows.map((r, idx) => {
          const p = view.players.find((x) => x.playerId === r.playerId);
          if (!p) return null;
          const none = r.ms === null;
          const first = idx === 0 && !none;
          return (
            <li key={r.playerId} style={{ minWidth: 0, display: "flex", alignItems: "center", gap: s(cols > 1 ? 10 : 16), borderRadius: 999, padding: `${s(8)}px ${s(cols > 1 ? 16 : 28)}px ${s(8)}px ${s(12)}px`, background: first ? "#C6FF3D" : "#1B1540", color: first ? "#0F0B24" : "#F6F3FF", fontSize: Math.max(12, s(26)), fontWeight: 700, opacity: none ? 0.6 : 1 }}>
              <span style={{ ...display, width: s(44), textAlign: "center", fontSize: Math.max(12, s(34)), fontWeight: 800 }}>{none ? "–" : idx + 1}</span>
              <Avatar seed={p.avatar} size={Math.max(20, Math.round(s(48)))} />
              <span title={p.pseudo} style={{ ...display, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: Math.max(12, s(30)), fontWeight: 800 }}>{p.pseudo}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{none ? (cols > 1 ? <><span aria-hidden>–</span><span className="sr-only">n'a pas répondu</span></> : "n'a pas répondu") : fmtSec(r.ms!)}</span>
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
      <div style={{ display: "flex", alignItems: "center", gap: u(16), flex: "none" }}>
        <span style={chipRoom(22)}>{t.roomLabel} {view.code}</span>
        <Circle g={g} /><SoundToggle />
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: u(8), textAlign: "center", flex: "0 1 auto", minHeight: 0, maxWidth: "100%" }}>
        <span style={{ fontSize: fz(26), fontWeight: 700, color: "#C4BCEE" }}>{tq.question} {g.index + 1}/{g.total}{q.multiple ? ` · ${tq.multiple}` : ""}</span>
        {!summary && <h1 style={{ ...display, margin: 0, maxWidth: u(tv ? 1000 : 1100), fontSize: fz((tv ? 72 : 60) * lenScale(q.text.length, TITLE_TIERS) * (q.image ? 0.85 : 1)), lineHeight: 1.05, fontWeight: 800, letterSpacing: "-.02em", overflowWrap: "anywhere", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 4, overflow: "hidden" }}>{q.text}</h1>}
      </div>
      {intro && (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: u(18) }}>
          {q.image && <img src={q.image} alt="" draggable={false} style={{ minHeight: 0, maxHeight: `min(55%, ${u(340)})`, maxWidth: `min(${u(640)}, 100%)`, objectFit: "contain", borderRadius: u(36) }} />}
          <p style={{ margin: 0, fontSize: fz(28), color: "#C4BCEE", textAlign: "center" }}>{tq.reading} {Math.max(0, Math.ceil(readLeft / 1000))} s</p>
          <Bar2 g={g} width={560} />
        </div>
      )}
      {summary && <Summary view={view} g={g} />}
      {!intro && !summary && (
        <>
          {q.image && <img src={q.image} alt="" draggable={false} style={{ alignSelf: "center", minHeight: 0, maxHeight: "20%", maxWidth: "100%", objectFit: "contain", borderRadius: u(24), flex: "0 1 auto" }} />}
          {/* Choix groupés en bas, centrés : hauteur des cartes plafonnée (jamais de grandes cartes vides sur tablette/PC). */}
          <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            <div style={{ width: "100%", maxWidth: u(1500), height: `min(100%, calc(${Math.ceil(Math.max(n, 1) / 2)} * ${n <= 2 ? "clamp(5rem, 30vmin, " + u(300) + ")" : "clamp(4.5rem, 19vmin, " + u(230) + ")"} + ${Math.ceil(Math.max(n, 1) / 2) - 1} * ${u(n >= 5 ? 24 : 32)}))`, display: "grid", gap: u(n >= 5 ? 24 : 32), gridTemplateColumns: n <= 1 ? "minmax(0,1fr)" : "repeat(2,minmax(0,1fr))", gridAutoRows: "minmax(0,1fr)" }}>
              {q.choices.map((c, i) => (
                <Choice key={i} i={i} n={n} c={c} g={g} state={state} checked={g.iAnswered ? g.myChoices?.includes(i) : picked.includes(i)} onClick={canAnswer ? () => onPick(i) : undefined} />
              ))}
            </div>
          </div>
          {g.phase === "reveal" && <div style={{ display: "flex", justifyContent: "center", flex: "none" }}><Bar2 g={g} width={560} /></div>}
          {isPlayer && g.phase === "question" && (
            <p role="status" style={{ margin: 0, textAlign: "center", flex: "none", fontSize: fz(20), fontWeight: 700, color: "#C4BCEE" }}>{g.iAnswered ? `${tq.yourAnswer} · ${tq.waitOthers}` : q.multiple ? tq.pickMany : tq.pickOne}</p>
          )}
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
  // Beaucoup de joueurs : plus de podium, le tableau se répartit en 2 à 4 colonnes pour rester lisible sans défiler.
  const many = rows.length > 12;
  const cols = 1;
  const perCol = rows.length;
  let k = 1;
  // chaque ligne ≈ 72 u + 8 u d'espacement, l'en-tête ≈ 30 u : on réduit jusqu'à 0,6 ; au-delà la liste défile (automatiquement sur la TV)
  if (box.h && rows.length) for (k = 1; k > 0.6; k -= 0.05) if ((perCol * 80 + 44) * base * k <= box.h) break;
  k = Math.max(k, 0.6);
  useAutoScroll(ref, tv, rows.length);
  const s = (v: number) => v * base * k;
  const fs = (v: number) => Math.max(12, s(v));
  const podium = rows.slice(0, 3);
  const podH = tv ? [250, 330, 190] : [287, 379, 218];
  const pod = [[podium[1], 2, "#3DDCFF", podH[0]!], [podium[0], 1, "#C6FF3D", podH[1]!], [podium[2], 3, "#FFB43D", podH[2]!]] as const;
  const th: CSSProperties = { fontWeight: 700, textAlign: "right", padding: 0, fontSize: fs(17), whiteSpace: "nowrap" };
  // colonnes de chiffres dimensionnées sur le plus long nombre affiché (scores à 5-6 chiffres) : jamais collées
  const maxTotal = Math.max(1, ...rows.map((p) => String(p.score).length));
  const maxLocal = Math.max(1, ...rows.map((p) => String(local[p.playerId] ?? 0).length + 1));
  const wTotal = Math.max(130, maxTotal * 21 + 48), wLocal = Math.max(150, maxLocal * 17 + 56);
  const slim = cols >= 3; // colonnes étroites : on garde rang, joueur, total
  const chunks = Array.from({ length: cols }, (_, c) => rows.slice(c * perCol, (c + 1) * perCol));
  // « Qui est le plus… ? » ne compte pas de points : pas de classement à zéro.
  if (view.game?.id === "whoismost") return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: u(20), textAlign: "center" }}>
      <h1 style={{ ...display, margin: 0, fontSize: fz(72), fontWeight: 800 }}>Partie terminée</h1>
      <p style={{ margin: 0, fontSize: fz(30), color: "#C4BCEE" }}>L’hôte peut relancer un jeu depuis son écran.</p>
    </div>
  );
  return (
    <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: many ? "minmax(0,1fr)" : `minmax(0,1fr) minmax(0,${u(tv ? 500 : 560)})`, gap: u(16) }}>
      <div style={{ minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", gap: u(2) }}>
        <h1 style={{ ...display, margin: 0, fontSize: fz(48), lineHeight: 1.1, fontWeight: 800, flex: "none" }}>{t.results}</h1>
        <div ref={ref} style={{ flex: 1, minHeight: 0, overflowY: "auto", scrollbarWidth: "thin", scrollbarColor: "#C6FF3D #271E5E", display: "flex", gap: s(16), alignItems: "flex-start" }}>
          {chunks.map((chunk, c) => (
          <table key={c} style={{ flex: 1, minWidth: 0, width: "100%", tableLayout: "fixed", borderCollapse: "separate", borderSpacing: `0 ${s(8)}px`, textAlign: "left", fontSize: fs(24) }}>
            <colgroup><col style={{ width: s(70) }} /><col />{rights && !slim && <col style={{ width: s(130) }} />}{!slim && <col style={{ width: s(wLocal) }} />}<col style={{ width: s(wTotal) }} /></colgroup>
            <thead style={{ color: "#C4BCEE" }}>
              <tr>
                <th scope="col" style={{ ...th, textAlign: "left", paddingLeft: s(20) }}>Rang</th>
                <th scope="col"><span className="sr-only">Joueur</span></th>
                {rights && !slim && <th scope="col" style={{ ...th, paddingRight: s(16) }}>Bonnes</th>}
                {!slim && <th scope="col" style={{ ...th, paddingRight: s(16) }}>{t.localScore}</th>}
                <th scope="col" style={{ ...th, paddingRight: s(24) }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {chunk.map((p, j) => {
                const i = c * perCol + j;
                const first = i === 0;
                const cell: CSSProperties = { background: first ? "#C6FF3D" : "#1B1540", color: first ? "#0F0B24" : "#F6F3FF", fontWeight: 700, padding: `${s(14)}px 0` };
                return (
                  <tr key={p.playerId}>
                    <th scope="row" style={{ ...cell, ...display, paddingLeft: s(20), borderRadius: "999px 0 0 999px", fontSize: fs(30), fontWeight: 800, textAlign: "left" }}>{i + 1}</th>
                    <td style={{ ...cell, overflow: "hidden" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: s(14), minWidth: 0 }}>
                        <Avatar seed={p.avatar} size={Math.max(20, Math.round(s(44)))} />
                        <span title={p.pseudo} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.pseudo}</span>
                      </span>
                    </td>
                    {rights && !slim && <td style={{ ...cell, textAlign: "right", whiteSpace: "nowrap", paddingRight: s(16) }}>{rights[p.playerId] ?? 0}/{qv?.total}</td>}
                    {!slim && <td style={{ ...cell, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", paddingRight: s(16) }}>+{local[p.playerId] ?? 0}</td>}
                    <td style={{ ...cell, ...display, textAlign: "right", paddingRight: s(24), borderRadius: "0 999px 999px 0", fontSize: fs(30), fontWeight: 800, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{p.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          ))}
        </div>
      </div>
      {!many && <div aria-hidden style={{ background: "#1B1540", borderRadius: u(36), padding: `${u(20)} ${u(24)} 0`, display: "flex", alignItems: "flex-end", justifyContent: "center", gap: u(12), overflow: "hidden", minHeight: 0, boxSizing: "border-box" }}>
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
      </div>}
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

/** Catégories « Netflix » regroupant les thèmes réels du quiz (assistant de l'hôte et écran principal). `""` = « Mélange » (tous les thèmes). */
export const CATEGORIES: { name: string; ids: string[] }[] = [
  { name: "Populaires", ids: ["culture-generale-plus", "films", "musique", "sport", ""] },
  { name: "Culture et loisirs", ids: ["histoire-monde", "geographie-monde", "gastronomie", "jeux-video", "litterature", "histoire-france", "geographie", "langue-francaise", "mythologie", "art-peinture", "series", "animes", "annees-80-90-2000", "europe-capitales", "culture-pop"] },
  { name: "Sciences et nature", ids: ["sciences-nature", "espace", "animaux-monde", "corps-humain", "tech-internet", "sciences", "animaux"] },
];
export interface ThemeItem { id: string; name: string; emoji: string; color: string }
/** Rangées de thèmes du quiz (la tuile « Mélange » est en dernier de « Populaires », comme la maquette) ; thèmes hors catégorie dans « Autres ». */
/** Rangées de la galerie du blind test (catégories des playlists + « Mélange » à la fin de la première). */
export function blindThemeRows(match: (name: string) => boolean = () => true): { name: string; items: ThemeItem[] }[] {
  const cats = new Map<string, ThemeItem[]>();
  for (const th of BLIND_THEMES) if (match(th.name)) cats.set(th.category ?? "Playlists", [...(cats.get(th.category ?? "Playlists") ?? []), { id: th.id, name: th.name, emoji: th.emoji, color: hueColor(th.hue) }]);
  const rows = [...cats].map(([name, items]) => ({ name, items }));
  if (match(tb.mix) && rows[0]) rows[0] = { ...rows[0], items: [...rows[0].items, { id: "", name: tb.mix, emoji: "🎲", color: "#C6FF3D" }] };
  return rows;
}

export function quizThemeRows(match: (name: string) => boolean = () => true): { name: string; items: ThemeItem[] }[] {
  const item = (th: (typeof THEMES)[number]): ThemeItem => ({ id: th.id, name: th.name, emoji: th.emoji, color: hueColor(th.hue) });
  const mix: ThemeItem = { id: "", name: "Mélange", emoji: "🎲", color: "#C6FF3D" };
  const rows = CATEGORIES.map((c) => ({
    name: c.name,
    items: c.ids.map((id) => (id === "" ? mix : THEMES.find((th) => th.id === id) && item(THEMES.find((th) => th.id === id)!))).filter((x): x is ThemeItem => !!x && match(x.name)),
  }));
  const known = new Set(CATEGORIES.flatMap((x) => x.ids));
  const other = THEMES.filter((th) => !known.has(th.id) && match(th.name)).map(item);
  if (other.length) rows.push({ name: "Autres", items: other });
  return rows.filter((r) => r.items.length > 0);
}

/**
 * Annonce à tout le monde que l'hôte est dans son assistant (jeu / thème) : `host.choosing`, un envoi par changement réel.
 * `step:null` au démontage (sauf si la partie a démarré : le noyau remet l'état à zéro). Renvoie un drapeau « ne pas effacer ».
 */
export type ChoosingDraft = { game?: string; q?: string; more?: string; opts?: Record<string, string | number | boolean> };
let draft: ChoosingDraft = {};
const draftListeners = new Set<() => void>();
/** Brouillon de l'assistant (jeu survolé, recherche, réglages) : alimenté par les écrans de l'hôte, recopié à la TV par `useChoosing`. */
export function setChoosingDraft(patch: ChoosingDraft) {
  const next = { ...draft, ...patch };
  if (JSON.stringify(next) === JSON.stringify(draft)) return;
  draft = next;
  draftListeners.forEach((f) => f());
}
/** Réglages d'un jeu → valeurs simples seulement (nombres, textes, booléens) : ce que la TV peut afficher. */
export const flatOpts = (o: object): Record<string, string | number | boolean> =>
  Object.fromEntries(Object.entries(o).map(([k, v]): [string, unknown] => [k, Array.isArray(v) ? v.join(",") : v]).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)).slice(0, 12)) as Record<string, string | number | boolean>;

/** Recopie à la TV le jeu survolé et ses réglages (à appeler là où `pick` et les options sont connus). */
export function useDraftSync(game: string, options: object) {
  const key = JSON.stringify(options);
  useEffect(() => { setChoosingDraft({ game, opts: flatOpts(options) }); }, [game, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useChoosing(step: "game" | "theme" | "settings", theme?: string) {
  const skip = useRef(false);
  const last = useRef("");
  const { status } = useNet();
  const [d, setD] = useState(draft);
  useEffect(() => {
    const f = () => setD(draft);
    draftListeners.add(f); f();
    return () => { draftListeners.delete(f); };
  }, []);
  useEffect(() => {
    if (status !== "open") { last.current = ""; return; } // conn.send ignore les messages hors connexion : on renverra à la réouverture
    const msg = { t: "host.choosing" as const, step, ...(step !== "game" ? { theme: theme ?? "" } : {}), ...(d.game ? { game: d.game } : {}), ...(d.q ? { q: d.q.slice(0, 40) } : {}), ...(d.more ? { more: d.more } : {}), ...(d.opts ? { opts: d.opts } : {}) };
    const key = JSON.stringify(msg);
    if (key === last.current) return;
    // la frappe dans la recherche est groupée (un envoi toutes les 150 ms au plus)
    const id = setTimeout(() => { last.current = key; conn.send(msg); }, d.q ? 150 : 0);
    return () => clearTimeout(id);
  }, [step, theme, status, d]);
  useEffect(() => () => {
    last.current = ""; draft = {};
    if (!skip.current && conn.getSnapshot().view?.phase === "lobby") conn.send({ t: "host.choosing", step: null });
  }, []);
  return skip;
}

/** Fenêtre en lecture seule « L'hôte choisit… » (maquettes TvChoixJeu / TvChoixQuiz), vue par la TV et par les non-hôtes. */
function Choosing({ view }: { view: RoomView }) {
  const c = view.choosing!;
  const theme = c.step === "theme", settings = c.step === "settings";
  const chip = (n: number, label: string, st: "active" | "done" | "todo") => (
    <li key={n} aria-current={st === "active" ? "step" : undefined} style={{ display: "inline-flex", alignItems: "center", gap: u(8), borderRadius: 999, fontSize: fz(16), fontWeight: 800, boxSizing: "border-box",
      ...(st === "active" ? { background: "#C6FF3D", color: "#0F0B24", padding: `${u(6)} ${u(18)}` } : st === "done" ? { background: "#5B3FD6", color: "#fff", padding: `${u(6)} ${u(18)}` } : { border: "2px solid #5B4FA8", color: "#C4BCEE", padding: `${u(4)} ${u(16)}` }) }}><b style={display}>{n}</b>{label}</li>
  );
  const games = [
    { id: "quiz", name: "Quiz", desc: "Des questions par thème, le plus rapide marque.", bg: "#5B3FD6", fg: "#fff", chip: "rgba(255,255,255,.2)", icon: "M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01" },
    { id: "blindtest", name: "Blind test", desc: "Retrouve le titre et l’artiste avant les autres.", bg: "#FF5C9D", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M9 18V6l10-2v12M6.5 15.5a2.5 2.5 0 1 0 .01 0M16.5 13.5a2.5 2.5 0 1 0 .01 0" },
    { id: "whoismost", name: "Le Grand Vote", desc: "Le groupe désigne le joueur qui colle le mieux.", bg: "#FFB43D", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2-5 5-5s5 2 5 5M13 15c3-2 8-1 8 4" },
    { id: "uyw", name: "Use Your Words", desc: "3 jeux d’écriture et une finale, la réponse la plus drôle gagne.", bg: "#3DDCFF", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M4 5h16v11H10l-5 4v-4H4z" },
    { id: "undercover", name: "Undercover", desc: "Un mot secret pour chacun : trouve l’intrus.", bg: "#FF6B8B", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 3.6-7 8-7s8 3 8 7M9 7.5h6" },
  ].filter((g) => view.games.includes(g.id)); // un jeu non enregistré par le serveur (ex. Use Your Words, suspendu) n'apparaît pas
  const selId = c.game ?? (view.selectedGame && view.selectedGame !== "demo" ? view.selectedGame : "quiz"); // le jeu survolé par l'hôte, sinon le dernier choisi (la démo n'est jamais présélectionnée)
  const needle = (c.q ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const match = (n: string) => !needle || n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(needle);
  const noTheme = c.game === "whoismost"; // pas de thème : « Jeu » puis « Réglages »
  const noop = () => {};
  const rawTheme = c.theme ?? "";
  const stepLabels = noTheme ? ["Jeu", "Réglages"] : ["Jeu", rawTheme.startsWith("bt:") || c.game === "blindtest" ? "Playlist" : "Thème", "Réglages"];
  const stepNow = c.step === "game" ? 0 : c.step === "theme" ? 1 : stepLabels.length - 1;
  const blind = rawTheme.startsWith("bt:"); // thème d'un blind test (préfixe « bt: » posé par l'assistant de l'hôte)
  const themeId = blind ? rawTheme.slice(3) : rawTheme;
  const qTheme = THEMES.find((x) => x.id === (rawTheme.startsWith("bt:") ? "" : rawTheme));
  const bTheme = BLIND_THEMES.find((x) => x.id === rawTheme.slice(3));
  const recapEmoji = blind ? bTheme?.emoji ?? "🎲" : qTheme?.emoji ?? "🎲";
  const recapName = blind ? bTheme?.name ?? tb.mix : qTheme?.name ?? tq.allThemes;
  const recapCount = blind ? (bTheme?.count ?? BLIND_THEMES.reduce((n, x) => n + x.count, 0)) : qTheme ? qTheme.questions.length : THEMES.reduce((n, x) => n + x.questions.length, 0);
  const allRows = blind ? blindThemeRows(match) : quizThemeRows(match);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", background: "#0F0B24", padding: u(12), boxSizing: "border-box" }}>
      <p role="status" aria-live="polite" className="sr-only">{settings ? "L’hôte règle la partie" : theme ? `L’hôte choisit le thème : ${(blind ? BLIND_THEMES : THEMES).find((x) => x.id === themeId)?.name ?? tq.allThemes}` : "L’hôte choisit le jeu"}</p>
      <section aria-label="L’hôte choisit" style={{ display: "flex", flexDirection: "column", gap: u(14), boxSizing: "border-box", width: `min(${u(1040)}, 100%)`, minHeight: `min(${u(624)}, 94dvh)`, maxHeight: "94dvh", background: "#1B1540", borderRadius: u(44), padding: `${u(28)} ${u(36)}`, boxShadow: "0 0 0 3px #3A2F82", overflow: "hidden" }}>
        <ol aria-label="Étapes" style={{ display: "flex", gap: u(10), margin: 0, padding: 0, listStyle: "none", flex: "none" }}>{stepLabels.map((l, k) => chip(k + 1, l, k < stepNow ? "done" : k === stepNow ? "active" : "todo"))}</ol>
        <h2 style={{ ...display, margin: 0, fontSize: fz(theme || settings ? 40 : 44), lineHeight: 1.1, fontWeight: 800, flex: "none" }}>{settings ? (c.game === "whoismost" ? tw.chooseMode : c.game === "blindtest" ? tb.settings : "Quiz : réglages") : theme ? (blind ? "Blind test : choisis une playlist" : "Quiz : choisis un thème") : "Choisis le jeu"}</h2>
        {theme && c.q && <p aria-label="Recherche" style={{ ...display, margin: 0, alignSelf: "flex-start", background: "#271E5E", border: "2px solid #5B4FA8", borderRadius: 999, padding: `${u(6)} ${u(20)}`, fontSize: fz(20), fontWeight: 700, flex: "none" }}>🔍 {c.q}</p>}
        {!theme && !settings ? (
          <ul style={{ flex: 1, minHeight: 0, margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gridTemplateRows: "repeat(2,minmax(0,1fr))", gap: u(16) }}>
            {games.map((g) => {
              const sel = selId === g.id;
              return (
                <li key={g.id} style={{ position: "relative", boxSizing: "border-box", borderRadius: u(32), padding: `${u(22)} ${u(26)}`, display: "flex", alignItems: "center", gap: u(20), background: g.bg, color: g.fg, boxShadow: sel ? "0 0 0 5px #C6FF3D" : "none", minHeight: 0, overflow: "hidden" }}>
                  <span aria-hidden style={{ width: u(60), height: u(60), minWidth: 36, minHeight: 36, borderRadius: "50%", background: g.chip, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke={g.fg} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ width: u(34), height: u(34), minWidth: 18, minHeight: 18 }}><path d={g.icon} /></svg>
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ ...display, fontSize: fz(36), lineHeight: 1.1, fontWeight: 800 }}>{g.name}{sel && <span className="sr-only"> (choisi)</span>}</div>
                    <div style={{ marginTop: u(4), fontSize: fz(18), lineHeight: 1.3, fontWeight: 500 }}>{g.desc}</div>
                  </div>
                  {sel && <span aria-hidden style={{ position: "absolute", right: u(16), top: u(16), width: u(40), height: u(40), minWidth: 24, minHeight: 24, borderRadius: "50%", background: "#C6FF3D", color: "#0F0B24", display: "grid", placeItems: "center", fontWeight: 800, fontSize: fz(22) }}>✓</span>}
                </li>
              );
            })}
          </ul>
        ) : settings && noTheme ? (
          <div inert aria-label="Réglages" style={{ flex: 1, minHeight: 0, pointerEvents: "none", overflow: "hidden" }}>
            {<WhoSetup o={{ mode: (c.opts?.mode as "kids" | "normal" | "spicy") ?? "normal", setMode: noop, voteSeconds: Number(c.opts?.voteSeconds ?? 20), setVoteSeconds: noop, allowSkip: c.opts?.allowSkip !== false, setAllowSkip: noop, categories: String(c.opts?.categories ?? "").split(",").filter(Boolean), setCategories: noop, options: {} as never }} players={view.players.length + (view.mode === "host" ? 1 : 0)} />}
          </div>
        ) : settings ? (
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: u(16) }}>
            <div style={{ display: "flex", alignItems: "center", gap: u(20), background: "#271E5E", borderRadius: u(28), padding: `${u(18)} ${u(28)}` }}>
              <span aria-hidden style={{ fontSize: `max(36px, ${u(64)})`, lineHeight: 1 }}>{recapEmoji}</span>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: fz(18), color: "#C4BCEE" }}>{blind ? "Playlist" : "Thème"}</p>
                <p style={{ ...display, margin: 0, fontSize: fz(40), fontWeight: 800, overflowWrap: "anywhere" }}>{recapName} · {recapCount} {blind ? "morceau" : "question"}{recapCount > 1 ? "s" : ""}</p>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: fz(22), color: "#C4BCEE" }}>{blind ? "Chaque morceau est joué quelques secondes, le plus rapide à trouver marque le plus de points." : "Chaque question s’affiche 5 s seule, puis les options apparaissent et le chrono démarre."}</p>
          </div>
        ) : (
          <ThemeGallery rows={allRows} selectedId={themeId} expanded={c.more || null} expandAll={!!needle} windowRows={3} label={blind ? "Playlists" : tq.theme} emptyText={`Aucun thème ne correspond à « ${c.q} ».`} />
        )}
        {/* Pied de fenêtre : mêmes boutons que sur l'ordinateur de l'hôte (Retour à gauche, action à droite), non cliquables ici. */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: u(12), flex: "none", marginTop: "auto" }}>
          <button type="button" tabIndex={-1} aria-hidden className="d-ghost" style={{ pointerEvents: "none" }}>‹ Retour</button>
          <span style={{ background: "#271E5E", borderRadius: 999, padding: `${u(10)} ${u(28)}`, fontSize: fz(20), fontWeight: 700, color: "#C4BCEE", textAlign: "center" }}>{settings ? "L’hôte règle la partie sur son téléphone ou son ordinateur" : theme ? "L’hôte choisit le thème sur son téléphone ou son ordinateur" : "L’hôte choisit le jeu sur son téléphone ou son ordinateur"}</span>
          <button type="button" tabIndex={-1} aria-hidden className="d-lime" style={{ pointerEvents: "none", padding: `0 ${u(40)}` }}>{settings ? "Lancer ›" : `Sélectionner ${theme ? recapName : gameLabel(selId)} ›`}</button>
        </div>
      </section>
    </div>
  );
}

export function StageRoom({ view, status, children }: { view: RoomView; status: string; children?: ReactNode }) {
  const isHost = view.you.role === "host";
  const tv = view.you.role === "display";
  const quiz = view.game?.id === "quiz";
  const blind = view.game?.id === "blindtest";
  const g = quiz ? (view.game?.view as QuizViewData | undefined) : undefined;
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  let left: ReactNode;
  if (view.phase === "playing" && blind) left = blindStatus(view);
  else if (view.phase === "playing" && view.game?.id === "whoismost") left = whoStatus(view);
  else if (view.phase === "playing" && view.game?.id === "uyw") left = uywStatus(view);
  else if (view.phase === "playing" && view.game?.id === "undercover") left = undercoverStatus(view);
  else if (view.phase === "playing" && quiz && g) {
    const st = quizStatus(view);
    left = g.phase === "question" ? <Answered view={view} g={g} /> : st;
  } else if (view.phase === "results") left = t.results;
  else if (view.phase === "playing") left = view.selectedGame ? gameLabel(view.selectedGame) : "";
  else left = view.selectedGame ? `Jeu choisi : ${gameLabel(view.selectedGame)}` : t.waitingForChoice;
  const bphase = blind ? (view.game?.view as { phase?: string } | undefined)?.phase : undefined;
  const tvQuizPlaying = tv && view.phase === "playing" && (view.game?.id === "uyw" || view.game?.id === "undercover" || view.game?.id === "whoismost" || (quiz && !!g) || (blind && bphase !== "reveal")); // TvJeu / TvBtEcoute : pas de barre du bas
  return (
    <ScaleCtx.Provider value={tv}>
      <main className={tv ? undefined : "u-host"} style={{ height: "100dvh", width: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: u(16), overflow: "hidden", background: "#0F0B24", color: "#F6F3FF",
        padding: `max(${u(24)}, env(safe-area-inset-top)) max(${u(24)}, env(safe-area-inset-right)) max(${u(24)}, env(safe-area-inset-bottom)) max(${u(24)}, env(safe-area-inset-left))` }}>
        {status !== "open" && <p role="status" style={{ position: "fixed", top: u(8), left: "50%", transform: "translateX(-50%)", zIndex: 60, margin: 0, maxWidth: "92%", textAlign: "center", fontWeight: 800, background: "#FFB43D", color: "#0F0B24", borderRadius: 999, padding: `${u(6)} ${u(20)}`, fontSize: fz(20) }}>{t.reconnecting}</p>}
        {(quiz || blind || view.game?.id === "uyw" || view.game?.id === "whoismost") && <SoundDriver view={view} />}
        {view.phase === "lobby" && <StageLobby view={view} isHost={isHost} />}
        {view.phase === "playing" && (quiz ? <StageQuiz view={view} /> : <div style={{ flex: 1, minHeight: 0, display: "flex", justifyContent: "center" }}><GameView view={view} big /></div>)}
        {view.phase === "results" && <StageResults view={view} />}
        {view.phase === "lobby" && view.choosing && !isHost && <Choosing view={view} />}
        {tvQuizPlaying ? <p role="status" aria-live="polite" className="sr-only">{quiz && g ? (g.phase === "intro" ? `${tq.question} ${g.index + 1}/${g.total} : ${g.question.text}` : quizStatus(view)) : blindStatus(view)}</p>
          : <Bar view={view} left={left} note={tv && view.phase === "results" ? "L’hôte revient au lobby depuis son écran" : undefined}>{children}</Bar>}
      </main>
    </ScaleCtx.Provider>
  );
}
