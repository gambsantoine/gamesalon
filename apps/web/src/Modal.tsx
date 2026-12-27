import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Button } from "./ds";
import "./ds/lobby.css";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Comportement commun des fenêtres modales : focus dans la boîte à l'ouverture (sur `initial` si fourni),
 * focus piégé (Tab / Maj+Tab), Échap pour fermer, focus rendu à l'élément qui a ouvert la fenêtre.
 */
export function useDialog<T extends HTMLElement>(onClose: () => void, initial?: RefObject<HTMLElement | null>) {
  const box = useRef<T>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const items = () => Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => el.offsetParent !== null || el === document.activeElement);
    (initial?.current ?? items()[0] ?? box.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); return; }
      if (e.key !== "Tab") return;
      const list = items();
      if (list.length === 0) { e.preventDefault(); return; }
      const first = list[0]!, last = list[list.length - 1]!;
      const active = document.activeElement;
      if (!box.current?.contains(active)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (before && document.contains(before)) before.focus();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return box;
}

/** Fenêtre de confirmation : Échap ou clic hors de la boîte pour annuler, focus sur « Annuler » par sécurité. */
export function ConfirmModal({ title, children, confirmLabel, cancelLabel, danger, busy, onConfirm, onCancel }: {
  page?: boolean; title: string; children: ReactNode; confirmLabel: string; cancelLabel: string;
  danger?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const box = useDialog<HTMLDivElement>(onCancel, cancelRef);
  return (
    <div className="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-text" className="dlg">
        <h2 id="modal-title" className="ds-t-title">{title}</h2>
        <div id="modal-text" className="dlg-text ds-t-body">{children}</div>
        <div className="dlg-actions">
          <button ref={cancelRef} type="button" className="ds-btn ds-btn-ghost" onClick={onCancel}>{cancelLabel}</button>
          <Button variant={danger ? "danger" : "lime"} onClick={onConfirm} disabled={busy}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

/** Fenêtre de choix : chaque option est un gros bouton avec son explication. */
export function ChoiceModal({ title, options, cancelLabel, onCancel }: {
  page?: boolean; title: string; cancelLabel: string; onCancel: () => void;
  options: { title: string; text: string; onPick: () => void }[];
}) {
  const box = useDialog<HTMLDivElement>(onCancel);
  return (
    <div className="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="choice-title" className="dlg">
        <h2 id="choice-title" className="ds-t-title">{title}</h2>
        {options.map((o, k) => (
          <button type="button" key={o.title} onClick={o.onPick} className="dlg-opt ds-t-body" data-first={k === 0 ? "true" : undefined}>
            <b>{o.title}</b><span>{o.text}</span>
          </button>
        ))}
        <Button variant="ghost" onClick={onCancel} style={{ justifySelf: "end" }}>{cancelLabel}</Button>
      </div>
    </div>
  );
}
