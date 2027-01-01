import { useRef, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "../avatar";
import { Button, Prompt, Screen, useAutoScroll, useLayout } from "./index";
import { QuizMeta } from "./quiz";
import "./undercover.css";

/** Titre (taille selon la longueur) + sous-titres : la même hiérarchie sur TV, PC et téléphone. */
export function Lead({ title, tone, children }: { title: string; tone?: "lime" | "pink"; children?: ReactNode }) {
  return <div className="ds-lead" data-tone={tone}><Prompt text={title} />{children}</div>;
}
/** Titre riche (texte à trous, mot surligné) : la taille suit la longueur du texte brut, comme `Prompt`. */
export const Headline = ({ text, children }: { text: string; children: ReactNode }) => <h1 className="ds-prompt" data-len={text.length > 70 ? "l" : text.length > 45 ? "m" : "s"}>{children}</h1>;
export const Blank = () => <span className="ds-blank" aria-label="…">&nbsp;</span>;
/** Vidéo ou image d'illustration : bornée en hauteur, jamais coupée. */
export const Clip = ({ children }: { children: ReactNode }) => <div className="ds-clip">{children}</div>;
export const Sub = ({ children, role }: { children: ReactNode; role?: "status" }) => <p className="ds-sub ds-t-sub ds-balance" role={role}>{children}</p>;

/** Règles numérotées. */
export const Steps = ({ items }: { items: readonly string[] }) => (
  <ol className="ds-steps">{items.map((l, i) => <li key={i}><b aria-hidden>{i + 1}</b><span>{l}</span></li>)}</ol>
);

export interface RowItem { id: string; avatar?: string; name: string; tags?: { text: string; tone?: "lime" | "pink" }[]; tick?: boolean; on?: boolean; dim?: boolean; onClick?: () => void }

/** Joueurs avec leurs indices ou leur rôle : grille sur grand écran, colonne sur téléphone ; la zone défile (seule) si trop longue, seule sur la TV avec `autoScroll`. */
export function Rows({ items, autoScroll }: { items: RowItem[]; autoScroll?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const av = useLayout() === "wide" ? 52 : 40;
  useAutoScroll(ref, !!autoScroll, items.length);
  return (
    <ul ref={ref} className="ds-rows">
      {items.map((r) => {
        const inner = <>
          {r.avatar && <Avatar seed={r.avatar} size={av} />}
          <span className="ds-row-main">
            <span className="ds-row-name">{r.name}{r.tick ? " ✓" : ""}</span>
            {!!r.tags?.length && <span className="ds-row-tags">{r.tags.map((t, i) => <span key={i} className="ds-tag" data-tone={t.tone}>{t.text}</span>)}</span>}
          </span>
        </>;
        const p = { className: "ds-row", "data-on": r.on ? "true" : undefined, "data-dim": r.dim ? "true" : undefined };
        return <li key={r.id} style={{ minWidth: 0 }}>{r.onClick ? <button type="button" onClick={r.onClick} {...p}>{inner}</button> : <div {...p}>{inner}</div>}</li>;
      })}
    </ul>
  );
}

/** Saisie courte (un mot) + bouton d'envoi. */
export function TextEntry({ value, onChange, onSubmit, placeholder, send, max }: { value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder: string; send: string; max: number }) {
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(); };
  return (
    <form onSubmit={submit} className="ds-entry">
      <input className="ds-field" value={value} onChange={(e) => onChange(e.target.value.slice(0, max))} placeholder={placeholder} aria-label={placeholder} autoFocus maxLength={max} autoCapitalize="none" autoComplete="off" />
      <Button type="submit" disabled={!value.trim()}>{send}</Button>
    </form>
  );
}

/** Saisie longue (une phrase) : compteur à gauche, envoi à droite. */
export function TextArea({ value, onChange, onSubmit, placeholder, send, max, hint }: { value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder: string; send: string; max: number; hint: string }) {
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(); };
  return (
    <form onSubmit={submit} className="ds-entry ds-entry-stack">
      <textarea className="ds-field" value={value} onChange={(e) => onChange(e.target.value.slice(0, max))} maxLength={max} rows={3} placeholder={placeholder} aria-label={placeholder} autoFocus />
      <div className="ds-entry-row"><span className="ds-t-small" style={{ color: "var(--ds-soft)" }}>{hint}</span><Button type="submit" disabled={!value.trim()}>{send}</Button></div>
    </form>
  );
}

/** Zone de largeur bornée pour un composant plein-largeur (carte secrète…). */
export const Slot = ({ children }: { children: ReactNode }) => <div className="ds-slot">{children}</div>;

/** Scène téléphone : repère, chrono (pastille dans l'en-tête de la page via `slot`, sinon ici + barre), contenu défilant, pied. Même contenu que `Screen` (grand écran). */
export function PhoneFrame({ head, timer, bar, slot, foot, children }: { head?: ReactNode; timer?: ReactNode; bar?: ReactNode; slot?: HTMLElement | null; foot?: ReactNode; children: ReactNode }) {
  return (
    <div className="ds-phone">
      {timer && (slot ? createPortal(timer, slot) : <div className="self-end">{timer}</div>)}
      {bar}
      {head && <QuizMeta>{head}</QuizMeta>}
      <div className="ds-body">{children}</div>
      {foot && <div className="ds-foot">{foot}</div>}
    </div>
  );
}

/** Cadre d'une étape de jeu : `Screen` en grand écran (code, chrono en anneau, titre, coins) ou scène téléphone (repère, chrono en pastille + barre). `timer` = chrono d'en-tête (`PhaseTimer`), `bar` = barre fine. */
export function Scene({ screen, code, roomLabel, title, timer, bar, slot, corners, foot, children }: { screen: boolean; code: string; roomLabel: string; title?: ReactNode; timer?: ReactNode; bar?: ReactNode; slot?: HTMLElement | null; corners?: number; foot?: ReactNode; children: ReactNode }) {
  return screen
    ? <Screen code={code} roomLabel={roomLabel} title={title ? <QuizMeta>{title}</QuizMeta> : undefined} timer={timer} corners={corners} foot={foot}>{children}</Screen>
    : <PhoneFrame head={title} timer={timer} bar={bar} slot={slot} foot={foot}>{children}</PhoneFrame>;
}
