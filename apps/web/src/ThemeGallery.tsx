import type { CSSProperties } from "react";
import { fz, u, type ThemeItem } from "./display";

/**
 * Galerie de thèmes / playlists, commune au quiz et au blind test, à l'ordinateur de l'hôte et à la TV.
 * Une seule mise en page : des catégories, chacune sur une rangée de 5 tuiles ; « Voir tout » déplie une catégorie.
 *  - interactive (`onPick`) : l'hôte choisit, défile et déplie (`onToggle`) ;
 *  - lecture seule (sans `onPick`) : la TV reflète l'hôte. Avec `windowRows`, seules les rangées proches de la sélection
 *    tiennent à l'écran (une catégorie dépliée s'affiche seule).
 * Données : `quizThemeRows` / `blindThemeRows` (display.tsx).
 */
export interface ThemeRow { name: string; items: ThemeItem[] }

const display: CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
const PER_ROW = 5;

export function ThemeTile({ it, on, onPick }: { it: ThemeItem; on: boolean; onPick?: () => void }) {
  const style: CSSProperties = {
    position: "relative", boxSizing: "border-box", minWidth: 0, height: u(84), minHeight: 56, borderRadius: u(20), padding: `0 ${u(12)} 0 ${u(16)}`, overflow: "hidden", border: 0,
    display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "left", cursor: onPick ? "pointer" : "default",
    background: on ? "#C6FF3D" : `linear-gradient(135deg, ${it.color}66 0%, #271E5E 70%)`, color: on ? "#0F0B24" : "#F6F3FF",
  };
  const inner = (
    <>
      <span aria-hidden style={{ position: "absolute", right: u(-6), bottom: u(-14), fontSize: `max(36px, ${u(64)})`, lineHeight: 1, opacity: 0.95, transform: "rotate(-12deg)", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.35))" }}>{it.emoji}</span>
      <span style={{ ...display, position: "relative", maxWidth: "100%", paddingRight: u(6), boxSizing: "border-box", fontSize: `max(11px, ${u(18)})`, lineHeight: 1.1, fontWeight: 800, overflowWrap: "break-word", hyphens: "auto" }}>{it.name}{!onPick && on && <span className="sr-only"> (choisi)</span>}</span>
    </>
  );
  return onPick
    ? <button type="button" aria-pressed={on} onClick={onPick} style={style}>{inner}</button>
    : <div role="listitem" aria-current={on ? "true" : undefined} style={style}>{inner}</div>;
}

export function ThemeGallery({ rows, selectedId, onPick, expanded = null, onToggle, expandAll = false, windowRows, label, emptyText }: {
  rows: ThemeRow[];
  selectedId: string;
  onPick?: (id: string) => void;
  /** Nom de la catégorie dépliée. */
  expanded?: string | null;
  /** Interactif : clic sur « Voir tout » / « Réduire » (reçoit le nom, ou null pour replier). */
  onToggle?: (name: string | null) => void;
  /** Tout déplié (recherche en cours). */
  expandAll?: boolean;
  /** Lecture seule : nombre de rangées visibles autour de la sélection. */
  windowRows?: number;
  label?: string;
  emptyText?: string;
}) {
  let list = rows;
  const open = rows.find((r) => r.name === expanded);
  if (windowRows && !expandAll) {
    if (open) list = [open];
    else {
      const sel = Math.max(0, rows.findIndex((r) => r.items.some((x) => x.id === selectedId)));
      const first = Math.max(0, Math.min(sel - Math.floor(windowRows / 2) - 1, rows.length - windowRows));
      list = rows.slice(first, first + windowRows);
    }
  }
  const scroll = !windowRows;
  return (
    <div role={onPick ? "group" : "list"} aria-label={label} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: u(10), overflowY: scroll ? "auto" : "hidden", overflowX: "hidden" }}>
      {list.map((r) => {
        const sel = r.items.findIndex((x) => x.id === selectedId);
        const isOpen = expandAll || r.name === expanded;
        const from = sel > PER_ROW - 1 ? sel - (PER_ROW - 1) : 0;
        const shown = isOpen ? r.items : r.items.slice(from, from + PER_ROW);
        return (
          <section key={r.name} aria-label={r.name} style={{ display: "flex", flexDirection: "column", gap: u(6), flex: "none" }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
              <h3 style={{ ...display, margin: 0, fontSize: fz(21), lineHeight: 1.2, fontWeight: 800 }}>{r.name}</h3>
              {onToggle && !expandAll && r.items.length > PER_ROW && (
                <button type="button" aria-expanded={isOpen} onClick={() => onToggle(isOpen ? null : r.name)}
                  style={{ background: "none", border: 0, minHeight: 44, margin: "-12px 0", padding: `0 ${u(4)}`, color: "#C6FF3D", fontSize: fz(15), fontWeight: 700, cursor: "pointer" }}>{isOpen ? "Réduire" : "Voir tout ›"}</button>
              )}
            </div>
            <div role={onPick ? undefined : "list"} style={{ display: "grid", gridTemplateColumns: `repeat(${PER_ROW},minmax(0,1fr))`, gap: u(12) }}>
              {shown.map((it) => <ThemeTile key={it.id || "mix"} it={it} on={selectedId === it.id} onPick={onPick ? () => onPick(it.id) : undefined} />)}
            </div>
          </section>
        );
      })}
      {list.length === 0 && emptyText && <p role="status" style={{ margin: 0, color: "#C4BCEE", fontSize: fz(20) }}>{emptyText}</p>}
    </div>
  );
}
