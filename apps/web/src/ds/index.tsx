import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Avatar } from "../avatar";
import { useAutoScroll } from "./useLayout";
import "./tokens.css";

export { useLayout, useAutoScroll, type Layout } from "./useLayout";

/** Vrai quand un téléphone est réellement tenu en paysage. On lit l'orientation de l'appareil, pas la taille de la fenêtre :
 *  clavier ouvert (Android), la fenêtre rétrécit et paraît « en paysage » alors que le téléphone est en portrait. */
function phoneInLandscape(): boolean {
  if (!matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) >= 600) return false; // tablette, PC : jamais
  const type = screen.orientation?.type;
  if (type) return type.startsWith("landscape");
  const legacy = (window as { orientation?: number }).orientation; // Safari iOS ancien : 0/180 portrait, ±90 paysage, insensible au clavier
  if (typeof legacy === "number") return Math.abs(legacy) === 90;
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? ""); // repli (Safari iOS) : fenêtre paysage, sauf pendant la saisie
  return innerWidth > innerHeight && !typing;
}

/** Écran « Tourne ton téléphone » : affiché quand un téléphone est en paysage. À monter une fois à la racine. */
export function RotateOverlay() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const update = () => setShow(phoneInLandscape());
    update();
    const ev = ["resize", "orientationchange", "focusin", "focusout"] as const;
    ev.forEach((e) => addEventListener(e, update));
    screen.orientation?.addEventListener("change", update);
    return () => { ev.forEach((e) => removeEventListener(e, update)); screen.orientation?.removeEventListener("change", update); };
  }, []);
  return (
    <div className="ds-rotate" role="alert" data-show={show ? "true" : undefined}>
      <svg viewBox="0 0 24 24" fill="none" stroke="#C6FF3D" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>
      <p className="ds-t-title" style={{ margin: 0 }}>Tourne ton téléphone</p>
      <p className="ds-t-body" style={{ margin: 0, color: "var(--ds-soft)" }}>Canapé Club se joue en portrait.</p>
    </div>
  );
}

/**
 * Cadre commun de tous les jeux : code de room + chrono + son à gauche, repère au centre, icône(s) d'angle à droite
 * (réserve d'espace garantie : `corners` = nombre d'icônes fixes, 1 = quitter, 2 = verrou + quitter), contenu centré et borné, pied.
 */
export function Screen({ code, roomLabel, title, timer, tools, corners = 1, foot, children }: {
  code: string; roomLabel: string; title?: ReactNode; timer?: ReactNode; tools?: ReactNode; corners?: number; foot?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="ds-screen" style={{ ["--ds-corners" as string]: corners }}>
      <header className="ds-head">
        <div className="ds-head-left"><span className="ds-chip-room">{roomLabel} {code}</span>{tools}</div>
        <div className="ds-head-title">{title}</div>
        <div className="ds-head-right">{timer}</div>
      </header>
      <main className="ds-body">{children}</main>
      {foot && <footer className="ds-foot">{foot}</footer>}
    </div>
  );
}

type Variant = "lime" | "ghost" | "danger" | "icon";
export function Button({ variant = "lime", wide, className = "", ...p }: { variant?: Variant; wide?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`ds-btn ds-btn-${variant}${wide ? " ds-btn-wide" : ""} ${className}`} />;
}

/** Joueur : avatar + pseudo, largeur = contenu, le pseudo passe à la ligne (jamais de « … »). */
export function PlayerChip({ avatar, name, mark, focus, off, size = 44 }: { avatar: string; name: string; mark?: ReactNode; focus?: boolean; off?: boolean; size?: number }) {
  return (
    <span className="ds-chip" data-focus={focus ? "true" : undefined} data-off={off ? "true" : undefined}>
      <Avatar seed={avatar} size={size} /><span>{name}{mark}</span>
    </span>
  );
}

export function PlayerList({ players, scroll, autoScroll, focusId, offIds, markIds }: {
  players: { playerId: string; pseudo: string; avatar: string }[]; scroll?: boolean; autoScroll?: boolean; focusId?: string | null; offIds?: Set<string>; markIds?: Set<string>;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useAutoScroll(ref, !!autoScroll, players.length);
  return (
    <ul ref={ref} className="ds-players" data-scroll={scroll || autoScroll ? "true" : undefined}>
      {players.map((p) => (
        <li key={p.playerId}><PlayerChip avatar={p.avatar} name={p.pseudo} mark={markIds?.has(p.playerId) ? " ✓" : undefined} focus={p.playerId === focusId} off={offIds?.has(p.playerId)} /></li>
      ))}
    </ul>
  );
}

/** Question ou titre : la taille suit la longueur du texte (100 caractères maximum côté contenu). */
export function Prompt({ text, as: Tag = "h1" }: { text: string; as?: "h1" | "h2" | "p" }) {
  return <Tag className="ds-prompt" data-len={text.length > 70 ? "l" : text.length > 45 ? "m" : "s"}>{text}</Tag>;
}

export type ChoiceState = "idle" | "picked" | "right" | "wrong";
export function ChoiceCard({ text, state = "idle", onClick, badge }: { text: string; state?: ChoiceState; onClick?: () => void; badge?: ReactNode }) {
  return (
    <li style={{ display: "contents" }}>
      <button type="button" className="ds-choice" data-state={state} disabled={!onClick} onClick={onClick}>
        {badge}<span style={{ minWidth: 0 }}>{text}</span>
      </button>
    </li>
  );
}
export const Choices = ({ children }: { children: ReactNode }) => <ul className="ds-choices">{children}</ul>;

/** Pied d'écran : une info d'état, jamais le code de room (déjà dans l'en-tête). */
export const StatusBar = ({ children }: { children: ReactNode }) => <div className="ds-status" role="status">{children}</div>;

/** Mot secret : visible seulement tant qu'on maintient le doigt dessus. */
/** Deux textes superposés dans la même cellule : la place est celle du plus grand, la boîte ne change jamais de taille. */
const Swap = ({ show, a, b }: { show: boolean; a: ReactNode; b: ReactNode }) => (
  <span className="ds-swap"><span style={{ visibility: show ? "hidden" : "visible" }}>{a}</span><span style={{ visibility: show ? "visible" : "hidden" }}>{b}</span></span>
);
const Eye = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>;
export function SecretCard({ hold, label, value, sub }: { hold: string; label: string; value: string; sub?: string }) {
  const [show, setShow] = useState(false);
  const hide = () => setShow(false);
  return (
    <button type="button" className="ds-secret" aria-pressed={show} aria-label={hold}
      onPointerDown={() => setShow(true)} onPointerUp={hide} onPointerLeave={hide} onPointerCancel={hide} onContextMenu={(e) => e.preventDefault()}>
      <span className="ds-t-small ds-secret-label"><Swap show={show} a={<><Eye />{hold}</>} b={<><Eye />{label}</>} /></span>
      <span className="ds-t-title"><Swap show={show} a="••••••" b={value} /></span>
      {sub && <span className="ds-t-small" style={{ color: "var(--ds-soft)", visibility: show ? "visible" : "hidden" }}>{sub}</span>}
    </button>
  );
}

export * from "./form";
