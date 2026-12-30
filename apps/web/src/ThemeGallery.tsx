import { useEffect, useState } from "react";
import { blindThemeRows, quizThemeRows, setChoosingDraft, useOpenCategory, type ThemeItem } from "./display";
import { SearchBox } from "./ds/form";

/**
 * Galerie de thèmes / playlists, commune au quiz et au blind test, à l'ordinateur de l'hôte, à son téléphone et à la TV.
 * Deux niveaux : la grille des catégories, puis le contenu de la catégorie choisie (bouton « Retour »).
 *  - interactive (`onPick`) : l'hôte ouvre une catégorie (`onToggle`) puis choisit ;
 *  - lecture seule (sans `onPick`) : la TV reflète la catégorie ouverte par l'hôte.
 * Données : `quizThemeRows` / `blindThemeRows` (display.tsx).
 */
export interface ThemeRow { name: string; items: ThemeItem[] }

export function ThemeTile({ it, on, onPick, count }: { it: ThemeItem; on: boolean; onPick?: () => void; count?: number }) {
  const style = { ["--tile" as string]: it.color };
  const inner = (
    <>
      <i aria-hidden>{it.emoji}</i>
      <b>{it.name}{count !== undefined && <small className="pk-count">{count}</small>}{!onPick && on && <span className="sr-only"> (choisi)</span>}</b>
    </>
  );
  return onPick
    ? <button type="button" aria-pressed={count === undefined ? on : undefined} aria-current={count !== undefined && on ? "true" : undefined} onClick={onPick} className="pk-tile" style={style}>{inner}</button>
    : <div role="listitem" aria-current={on ? "true" : undefined} className="pk-tile" style={style}>{inner}</div>;
}

export function ThemeGallery({ rows, selectedId, onPick, expanded = null, onToggle, expandAll = false, label, emptyText }: {
  rows: ThemeRow[];
  selectedId: string;
  onPick?: (id: string) => void;
  /** Nom de la catégorie ouverte (null = liste des catégories). */
  expanded?: string | null;
  /** Interactif : ouvre une catégorie (reçoit son nom) ou revient à la liste (null). */
  onToggle?: (name: string | null) => void;
  /** Recherche en cours : tous les thèmes trouvés, par catégorie, sans navigation. */
  expandAll?: boolean;
  label?: string;
  emptyText?: string;
}) {
  const open = expandAll ? undefined : rows.find((r) => r.name === expanded);
  const empty = rows.length === 0 && emptyText && <p role="status" className="pk-empty">{emptyText}</p>;
  const tiles = (items: ThemeItem[]) => (
    <div role={onPick ? undefined : "list"} className="pk-tiles">
      {items.map((it) => <ThemeTile key={it.id || "mix"} it={it} on={selectedId === it.id} onPick={onPick ? () => onPick(it.id) : undefined} />)}
    </div>
  );
  // Niveau 1 : les catégories (Décennies, Films & séries, Jeux vidéo…). Un clic ouvre son contenu.
  if (!expandAll && !open) {
    return (
      <div role={onPick ? "group" : "list"} aria-label={label} className="pk-gal">
        <div role={onPick ? undefined : "list"} className="pk-tiles">
          {rows.map((r) => {
            const first = r.items[0];
            const it: ThemeItem = { id: r.name, name: r.name, emoji: first?.emoji ?? "", color: first?.color ?? "#5B3FD6" };
            return <ThemeTile key={r.name} it={it} on={r.items.some((x) => x.id === selectedId)} count={r.items.length} onPick={onToggle ? () => onToggle(r.name) : undefined} />;
          })}
        </div>
        {empty}
      </div>
    );
  }
  // Niveau 2 : le contenu d'une catégorie, avec « Retour » ; en recherche, toutes les catégories trouvées à plat.
  return (
    <div role={onPick ? "group" : "list"} aria-label={label} className="pk-gal">
      {(open ? [open] : rows).map((r) => (
        <section key={r.name} aria-label={r.name} className="pk-cat">
          <div className="pk-cat-head">
            {open && onToggle && <button type="button" onClick={() => onToggle(null)} className="pk-more">‹ Retour</button>}
            <h3>{r.name}</h3>
          </div>
          {tiles(r.items)}
        </section>
      ))}
      {empty}
    </div>
  );
}

const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Recherche + galerie interactive d'un jeu à thèmes (quiz ou blind test) ; recopie la recherche et la catégorie dépliée sur la TV. */
export function ThemePicker({ blind, o, label }: { blind?: boolean; o: { themeId: string; setThemeId: (id: string) => void }; label: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useOpenCategory();
  useEffect(() => () => setChoosingDraft({ q: "", more: "" }), []);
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
