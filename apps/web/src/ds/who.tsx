import { useRef, type InputHTMLAttributes, type ReactNode } from "react";
import { Avatar } from "../avatar";
import { useAutoScroll, useLayout } from "./useLayout";
import "./who.css";

/** Tuile joueur (vote, liste de choix) : cliquable si `onClick`, sinon simple affichage. Le pseudo passe à la ligne. */
export function PlayerTile({ avatar, name, tag, done, dim, onClick }: { avatar: string; name: string; tag?: string; done?: boolean; dim?: boolean; onClick?: () => void }) {
  const size = useLayout() === "phone" ? 40 : 52;
  const inner = (
    <>
      <span className="who-av"><Avatar seed={avatar} size={size} />{done && <span aria-hidden className="who-check">✓</span>}</span>
      <span className="who-name">{name}{tag && <small> ({tag})</small>}</span>
    </>
  );
  return <li>{onClick ? <button type="button" className="who-tile" onClick={onClick}>{inner}</button> : <div className="who-tile" data-dim={dim ? "true" : undefined}>{inner}</div>}</li>;
}

/** Grille de tuiles : colonnes adaptatives, défile seule au-delà de la place disponible (auto-défilement sur la TV). */
export function TileGrid({ n, autoScroll, label, children }: { n: number; autoScroll?: boolean; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  useAutoScroll(ref, !!autoScroll, n);
  return <ul ref={ref} className="who-tiles" data-n={n > 12 ? "l" : n <= 4 ? "s" : "m"} aria-label={label}>{children}</ul>;
}

/** Ligne de classement : rang (médaille), joueur, valeur. */
export function RankRow({ rank, color, avatar, name, tag, value }: { rank: number; color: string; avatar: string; name: string; tag?: string; value: string }) {
  return (
    <li style={{ ["--rank" as string]: color }}>
      <span aria-hidden className="who-medal">{rank}</span>
      <Avatar seed={avatar} size={44} />
      <span className="who-name">{name}{tag && <small> ({tag})</small>}</span>
      <span className="who-votes">{value}</span>
    </li>
  );
}
export const RankList = ({ label, children }: { label: string; children: ReactNode }) => <ol className="who-rank" aria-label={label}>{children}</ol>;

/** Grande carte d'option (réglages) : emoji décoratif, titre, sous-titre. Radio. */
export function OptionCard({ on, color, emoji, title, sub, onClick }: { on: boolean; color: string; emoji: string; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className="who-opt" style={{ ["--opt" as string]: color }}>
      <i aria-hidden>{emoji}</i><b>{title}</b><span>{sub}</span>
    </button>
  );
}
export const OptionCards = ({ label, children }: { label: string; children: ReactNode }) => <div role="radiogroup" aria-label={label} className="who-opts">{children}</div>;

/** Pastille de réglage : radio (`role="radio"`) ou case à cocher (`pressed`). */
export function Pill({ on, radio, onClick, children }: { on: boolean; radio?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="who-pill" onClick={onClick} {...(radio ? { role: "radio", "aria-checked": on } : { "aria-pressed": on })}>{children}</button>;
}
export const Pills = ({ label, radio, children }: { label: string; radio?: boolean; children: ReactNode }) => <div role={radio ? "radiogroup" : "group"} aria-label={label} className="who-pills">{children}</div>;

export const TextField = ({ className = "", ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`who-field ${className}`} />;
