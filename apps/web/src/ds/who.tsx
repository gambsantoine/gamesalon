import { useRef, type ReactNode } from "react";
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
export function RankRow({ rank, color, avatar, name, tag, value, sub }: { rank: number; color: string; avatar: string; name: string; tag?: string; value: string; sub?: string }) {
  return (
    <li style={{ ["--rank" as string]: color }}>
      <span aria-hidden className="who-medal">{rank}</span>
      <Avatar seed={avatar} size={44} />
      <span className="who-name">{name}{tag && <small> ({tag})</small>}{sub && <small className="who-voters">{sub}</small>}</span>
      <span className="who-votes">{value}</span>
    </li>
  );
}
export const RankList = ({ label, children }: { label: string; children: ReactNode }) => <ol className="who-rank" aria-label={label}>{children}</ol>;
