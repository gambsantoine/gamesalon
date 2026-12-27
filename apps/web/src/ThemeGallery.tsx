import { useEffect, useState } from "react";
import { blindThemeRows, quizThemeRows, setChoosingDraft, type ThemeItem } from "./display";
import { SearchBox } from "./ds/form";

/**
 * Galerie de thèmes / playlists, commune au quiz et au blind test, à l'ordinateur de l'hôte, à son téléphone et à la TV.
 * Une seule mise en page : des catégories en grille de tuiles ; « Voir tout » déplie une catégorie.
 *  - interactive (`onPick`) : l'hôte choisit, défile et déplie (`onToggle`) ;
 *  - lecture seule (sans `onPick`) : la TV reflète l'hôte. Avec `windowRows`, seules les rangées proches de la sélection
 *    s'affichent (une catégorie dépliée s'affiche seule).
 * Données : `quizThemeRows` / `blindThemeRows` (display.tsx).
 */
export interface ThemeRow { name: string; items: ThemeItem[] }

const COLLAPSED = 5;

export function ThemeTile({ it, on, onPick }: { it: ThemeItem; on: boolean; onPick?: () => void }) {
  const style = { ["--tile" as string]: it.color };
  const inner = (
    <>
      <i aria-hidden>{it.emoji}</i>
      <b>{it.name}{!onPick && on && <span className="sr-only"> (choisi)</span>}</b>
    </>
  );
  return onPick
    ? <button type="button" aria-pressed={on} onClick={onPick} className="pk-tile" style={style}>{inner}</button>
    : <div role="listitem" aria-current={on ? "true" : undefined} className="pk-tile" style={style}>{inner}</div>;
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
  return (
    <div role={onPick ? "group" : "list"} aria-label={label} className="pk-gal">
      {list.map((r) => {
        const sel = r.items.findIndex((x) => x.id === selectedId);
        const isOpen = expandAll || r.name === expanded;
        const from = sel > COLLAPSED - 1 ? sel - (COLLAPSED - 1) : 0;
        const shown = isOpen ? r.items : r.items.slice(from, from + COLLAPSED);
        return (
          <section key={r.name} aria-label={r.name} className="pk-cat">
            <div className="pk-cat-head">
              <h3>{r.name}</h3>
              {onToggle && !expandAll && r.items.length > COLLAPSED && (
                <button type="button" aria-expanded={isOpen} onClick={() => onToggle(isOpen ? null : r.name)} className="pk-more">{isOpen ? "Réduire" : "Voir tout ›"}</button>
              )}
            </div>
            <div role={onPick ? undefined : "list"} className="pk-tiles">
              {shown.map((it) => <ThemeTile key={it.id || "mix"} it={it} on={selectedId === it.id} onPick={onPick ? () => onPick(it.id) : undefined} />)}
            </div>
          </section>
        );
      })}
      {list.length === 0 && emptyText && <p role="status" className="pk-empty">{emptyText}</p>}
    </div>
  );
}

const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Recherche + galerie interactive d'un jeu à thèmes (quiz ou blind test) ; recopie la recherche et la catégorie dépliée sur la TV. */
export function ThemePicker({ blind, o, label }: { blind?: boolean; o: { themeId: string; setThemeId: (id: string) => void }; label: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => () => setChoosingDraft({ q: "", more: "" }), []);
  useEffect(() => { setChoosingDraft({ more: open ?? "" }); }, [open]);
  const needle = norm(q.trim());
  const match = (n: string) => !needle || norm(n).includes(needle);
  const rows = blind ? blindThemeRows(match) : quizThemeRows(match);
  return (
    <>
      <SearchBox value={q} onChange={(v) => { setQ(v); setChoosingDraft({ q: v }); }} label={blind ? "Rechercher une playlist" : "Rechercher un thème"} />
      <ThemeGallery rows={rows} selectedId={o.themeId} onPick={o.setThemeId} expanded={open} onToggle={setOpen} expandAll={!!needle} label={label} emptyText={`Aucun thème ne correspond à « ${q} ».`} />
    </>
  );
}
