import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";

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

const u = (n: number) => `calc(${n} * var(--u))`;
const backdrop = "fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/[.78] p-4";
/** Sur les pages « ordinateur » (/play), l'échelle plafonne : sinon la fenêtre grossit avec l'écran comme sur une TV. */
const pageScale = { "--u": "max(1px, min(.078125vw, .1388889vh, 1px))" } as CSSProperties;
const dialogStyle = { gap: u(18), borderRadius: u(44), padding: `${u(32)} ${u(36)}`, maxWidth: `min(${u(680)}, 100%)`, maxHeight: "94dvh", boxSizing: "border-box" as const };

/** Fenêtre de confirmation (maquette HostCloture) : Échap ou clic hors de la boîte pour annuler, focus sur « Annuler » par sécurité. */
export function ConfirmModal({ title, children, confirmLabel, cancelLabel, danger, busy, page, onConfirm, onCancel }: {
  page?: boolean; title: string; children: ReactNode; confirmLabel: string; cancelLabel: string;
  danger?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const box = useDialog<HTMLDivElement>(onCancel, cancelRef);
  return (
    <div className={backdrop} style={page ? pageScale : undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-text" className="modal-box grid w-full overflow-y-auto bg-panel ring-[3px] ring-line" style={dialogStyle}>
        <h2 id="modal-title" className="font-display font-extrabold leading-tight" style={{ fontSize: `max(24px, min(${u(40)}, 8vw))`, margin: 0 }}>{title}</h2>
        <div id="modal-text" className="modal-text grid gap-3 text-left text-soft leading-[1.4]" style={{ fontSize: `max(15px, ${u(20)})` }}>{children}</div>
        <div className="modal-actions flex flex-wrap justify-end" style={{ gap: u(12) }}>
          <button ref={cancelRef} type="button" onClick={onCancel} className="d-ghost">{cancelLabel}</button>
          <button type="button" onClick={onConfirm} disabled={busy} className={danger ? "d-danger" : "d-lime"}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

/** Fenêtre de choix : chaque option est un gros bouton avec son explication. */
export function ChoiceModal({ title, options, cancelLabel, page, onCancel }: {
  page?: boolean; title: string; cancelLabel: string; onCancel: () => void;
  options: { title: string; text: string; onPick: () => void }[];
}) {
  const box = useDialog<HTMLDivElement>(onCancel);
  return (
    <div className={backdrop} style={page ? pageScale : undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="choice-title" className="modal-box grid w-full overflow-y-auto bg-panel ring-[3px] ring-line" style={dialogStyle}>
        <h2 id="choice-title" className="font-display font-extrabold leading-tight" style={{ fontSize: `max(24px, min(${u(40)}, 8vw))`, margin: 0 }}>{title}</h2>
        {options.map((o, k) => (
          <button type="button" key={o.title} onClick={o.onPick} className={`grid min-h-11 gap-1.5 rounded-[28px] bg-card px-6 py-5 text-left hover:ring-[3px] hover:ring-lime ${k === 0 ? "ring-[3px] ring-lime" : ""}`}>
            <span className="font-display text-xl font-extrabold text-lime" style={{ fontSize: `max(18px, ${u(30)})` }}>{o.title}</span>
            <span className="text-soft" style={{ fontSize: `max(15px, ${u(19)})`, lineHeight: 1.35 }}>{o.text}</span>
          </button>
        ))}
        <button type="button" onClick={onCancel} className="modal-cancel d-ghost justify-self-end">{cancelLabel}</button>
      </div>
    </div>
  );
}
