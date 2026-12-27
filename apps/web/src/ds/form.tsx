import { type InputHTMLAttributes, type ReactNode, type RefObject } from "react";
import { Button } from "./index";
import { twp } from "../ww/pick-text";
import "./form.css";

/** Les jeux proposés à l'hôte (assistant sur PC et téléphone, miroir sur la TV). */
export const GAMES: { id: string; name: string; desc: string; bg: string; fg: string; chip: string; icon: string; tag?: string }[] = [
  { id: "werewolf", name: twp.game, desc: "Cartes secrètes, nuits et débats : le village démasque les loups.", bg: "#271E5E", fg: "#fff", chip: "rgba(255,255,255,.18)", icon: "M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z", tag: twp.tvOnly },
  { id: "quiz", name: "Quiz", desc: "Des questions par thème, le plus rapide marque.", bg: "#5B3FD6", fg: "#fff", chip: "rgba(255,255,255,.2)", icon: "M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01" },
  { id: "blindtest", name: "Blind test", desc: "Retrouve le titre et l’artiste avant les autres.", bg: "#FF5C9D", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M9 18V6l10-2v12M6.5 15.5a2.5 2.5 0 1 0 .01 0M16.5 13.5a2.5 2.5 0 1 0 .01 0" },
  { id: "whoismost", name: "Le Grand Vote", desc: "Le groupe désigne le joueur qui colle le mieux.", bg: "#FFB43D", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2-5 5-5s5 2 5 5M13 15c3-2 8-1 8 4" },
  { id: "uyw", name: "Use Your Words", desc: "3 jeux d’écriture et une finale, la réponse la plus drôle gagne.", bg: "#3DDCFF", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M4 5h16v11H10l-5 4v-4H4z" },
  { id: "undercover", name: "Undercover", desc: "Un mot secret pour chacun : trouve l’intrus.", bg: "#FF6B8B", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 3.6-7 8-7s8 3 8 7M9 7.5h6" },
];

/**
 * Cadre de l'assistant : étapes + fermer, titre (+ recherche), contenu qui défile, pied (Retour à gauche, action à droite).
 * Téléphone : plein écran. Grand écran : fenêtre centrée. `mirror` = copie en lecture seule pour la TV (pied non cliquable, `note` au milieu).
 * `inline` = dans la page (pas de fenêtre). `onClose` absent = pas de bouton fermer.
 */
export function Wizard({ steps, now, title, aside, onClose, onBack, next, note, boxRef, mirror, inline, skin, children }: {
  steps: string[]; now: number; title: ReactNode; aside?: ReactNode; onClose?: () => void; onBack?: () => void; next?: ReactNode; note?: ReactNode;
  boxRef?: RefObject<HTMLElement | null>; mirror?: boolean; inline?: boolean; skin?: "ww"; children: ReactNode;
}) {
  const modal = !mirror && !inline;
  return (
    <div className="pk-back" data-mirror={mirror ? "true" : undefined} data-inline={inline ? "true" : undefined} data-skin={skin} data-wide={skin ? "true" : undefined} onMouseDown={(e) => { if (modal && onClose && e.target === e.currentTarget) onClose(); }}>
      <section ref={boxRef} role={modal ? "dialog" : undefined} aria-modal={modal ? true : undefined} aria-labelledby="wiz-title" className="pk-panel">
        <div className="pk-head">
          <ol aria-label="Étapes" className="pk-steps">
            {steps.map((l, k) => <li key={l} data-st={k === now ? "active" : k < now ? "done" : "todo"} aria-current={k === now ? "step" : undefined}><b>{k + 1}</b>{l}</li>)}
          </ol>
          {onClose && (
            <Button variant="icon" onClick={onClose} aria-label="Fermer"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></Button>
          )}
        </div>
        <div className="pk-titlebar"><h2 id="wiz-title" tabIndex={-1} className="pk-title">{title}</h2>{aside && <span className="wwp-aside">{aside}</span>}</div>
        <div className="pk-body">{children}</div>
        <div className="pk-foot">
          {!mirror && <Button variant="ghost" onClick={onBack}>‹ Retour</Button>}
          {note && <span className="pk-note" role="status">{note}</span>}
          {!mirror && next}
        </div>
      </section>
    </div>
  );
}

export const Alert = ({ kind, children }: { kind: "warn" | "error"; children: ReactNode }) => <p role={kind === "error" ? "alert" : "status"} className="pk-alert" data-kind={kind}>{children}</p>;
export const Hint = ({ children }: { children: ReactNode }) => <p className="pk-hint">{children}</p>;

/** Carte de jeu : radio pour l'hôte (`onPick`), simple affichage pour la miroir TV. */
export function GameCard({ g, on, ok = true, onPick }: { g: (typeof GAMES)[number]; on: boolean; ok?: boolean; onPick?: () => void }) {
  const style = { ["--g" as string]: g.bg, ["--gf" as string]: g.fg, ["--gc" as string]: g.chip };
  const inner = (
    <>
      <span aria-hidden className="pk-game-ico"><svg viewBox="0 0 24 24" fill="none" stroke={g.fg} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={g.icon} /></svg></span>
      <span className="pk-game-txt"><b>{g.name}{!ok && <span className="sr-only"> (bientôt disponible)</span>}</b><span>{g.desc}</span>{g.tag && <span className="pk-game-tag">{g.tag}</span>}</span>
      {on && <span aria-hidden className="pk-game-on">✓</span>}
    </>
  );
  return (
    <li data-ww={g.id === "werewolf" ? "" : undefined}>
      {onPick
        ? <button type="button" role="radio" aria-checked={on} aria-disabled={!ok} onClick={() => ok && onPick()} className="pk-game" data-ww={g.id === "werewolf" ? "" : undefined} style={style}>{inner}</button>
        : <div className="pk-game" data-ww={g.id === "werewolf" ? "" : undefined} aria-current={on ? "true" : undefined} style={style}>{inner}</div>}
    </li>
  );
}
export const Games = ({ children }: { children: ReactNode }) => <ul role="radiogroup" aria-label="Jeu" className="pk-games">{children}</ul>;

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="pk-search">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder={`${label}…`} enterKeyHint="search" autoComplete="off" />
    </label>
  );
}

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
