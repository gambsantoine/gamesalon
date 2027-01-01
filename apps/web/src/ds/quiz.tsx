import { Children, useRef, type ReactNode } from "react";
import { Avatar } from "../avatar";
import { useAutoScroll } from "./useLayout";
import "./quiz.css";

/** Le choix n°i porte la couleur n°i et la forme n°i (le texte seul ne suffit pas à se repérer de loin). */
const COLORS = ["#5B3FD6", "#FF5C9D", "#3DDCFF", "#FFB43D", "#C6FF3D", "#FF7A59"];
const INK = ["#fff", "#0F0B24", "#0F0B24", "#0F0B24", "#0F0B24", "#0F0B24"]; // texte lisible sur chaque couleur
const SHAPES = [
  <polygon key="t" points="12,3 22,20 2,20" />,
  <polygon key="l" points="12,2 22,12 12,22 2,12" />,
  <circle key="r" cx="12" cy="12" r="10" />,
  <rect key="c" x="3" y="3" width="18" height="18" rx="1" />,
  <polygon key="e" points="12,2 14.9,8.6 22,9.3 16.6,14 18.2,21 12,17.3 5.8,21 7.4,14 2,9.3 9.1,8.6" />,
  <polygon key="h" points="12,2 20.5,7 20.5,17 12,22 3.5,17 3.5,7" />,
];
const SHAPE_NAMES = ["triangle", "losange", "rond", "carré", "étoile", "hexagone"];

/** Repère de l'écran : « Question 3/15 » et, si besoin, une étiquette. */
export const QuizMeta = ({ children, tag }: { children: ReactNode; tag?: string }) => (
  <span className="dq-meta">{children}{tag && <span className="dq-tag">{tag}</span>}</span>
);
/** Consigne ou information de phase, sous la question. */
/** Chiffres du joueur sous le verdict : temps, rang, points (trois pastilles, même rendu dans tous les jeux à réponses). */
export function VerdictStats({ items }: { items: { label: string; value: string; tone?: "gain" }[] }) {
  return (
    <dl className="dq-stats">
      {items.map((s) => <div key={s.label} data-tone={s.tone}><dd>{s.value}</dd><dt>{s.label}</dt></div>)}
    </dl>
  );
}
/** Temps / rang / points d'un joueur à partir de ses lignes de vitesse (rang = position parmi ceux qui ont répondu). */
export function myStats(mine: { ms: number | null } | undefined, rank: number, gain: number, fmt: (ms: number) => string, txt: { time: string; rank: string; points: string; none: string }) {
  const answered = mine?.ms != null;
  return [
    { label: txt.time, value: answered ? fmt(mine!.ms!) : txt.none },
    ...(answered && rank >= 0 ? [{ label: txt.rank, value: rank === 0 ? "1er" : `${rank + 1}e` }] : []),
    { label: txt.points, value: `+${gain}`, tone: "gain" as const },
  ];
}

export const QuizNote = ({ children }: { children: ReactNode }) => <p className="dq-note">{children}</p>;
export const QuizImage = ({ src }: { src: string }) => <img className="dq-img" src={src} alt="" draggable={false} />;

export type AnswerState = "idle" | "picked" | "right" | "dim";
/** Carte de réponse : bouton si `onClick`, sinon simple affichage. `box` = case à cocher (plusieurs réponses), `count` = votes (résultat). */
export function AnswerCard({ i, text, image, state = "idle", mine, box, checked, count, onClick }: {
  i: number; text?: string; image?: string; state?: AnswerState; mine?: boolean; box?: boolean; checked?: boolean; count?: number; onClick?: () => void;
}) {
  const label = [`Réponse ${i + 1} : ${SHAPE_NAMES[i]}`, text, state === "right" && "bonne réponse", count !== undefined && `${count} votes`].filter(Boolean).join(", ");
  const body = (
    <>
      <span aria-hidden className="dq-shape"><svg viewBox="0 0 24 24" fill={INK[i]}>{SHAPES[i]}</svg></span>
      {box && <span aria-hidden className="dq-box" data-on={checked ? "true" : undefined}>{checked ? "✓" : ""}</span>}
      {image && <img className="dq-ans-img" src={image} alt="" draggable={false} />}
      {text && <span className="dq-ans-text">{text}</span>}
      {count !== undefined && <span aria-hidden className="dq-count">{state === "right" && "✓ "}{count}</span>}
    </>
  );
  const common = { className: "dq-ans", "data-state": state, "data-mine": mine ? "true" : undefined, style: { ["--c" as string]: COLORS[i], ["--k" as string]: INK[i] } };
  return onClick
    ? <button type="button" {...common} onClick={onClick} aria-pressed={box ? !!checked : undefined} aria-label={label}>{body}</button>
    : <div {...common} role="img" aria-label={label}>{body}</div>;
}

/** Grille des réponses : 2 colonnes en grand écran, 1 sur téléphone ; la taille du texte suit le nombre et la longueur des choix. */
export function AnswerGrid({ n, longest, children }: { n: number; longest: number; children: ReactNode }) {
  return (
    <ul className="dq-grid" data-n={n > 4 ? "many" : "few"} data-len={longest > 40 ? "l" : longest > 24 ? "m" : "s"}>
      {Children.map(children, (c) => <li>{c}</li>)}
    </ul>
  );
}

const VERDICT_ICON = { ok: <path d="M5 12.5l4.5 4.5L19 7.5" />, part: <path d="M5 12h14" />, ko: <path d="M6 6l12 12M18 6L6 18" /> };
/** Résultat d'une réponse : pastille + titre (+ détail). `row` = version compacte en ligne. */
export function Verdict({ kind, title, row, children }: { kind: "ok" | "part" | "ko"; title: string; row?: boolean; children?: ReactNode }) {
  return (
    <div className="dq-verdict" data-row={row ? "true" : undefined}>
      <span aria-hidden className="dq-vi" data-kind={kind}>
        <svg viewBox="0 0 24 24" fill="none" stroke="#0F0B24" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">{VERDICT_ICON[kind]}</svg>
      </span>
      <div><p className={row ? "ds-t-sub" : "ds-t-title"}>{title}</p>{children}</div>
    </div>
  );
}

/** Explication de la bonne réponse, affichée aux résultats de la question. */
export function Explain({ text }: { text?: string }) {
  if (!text) return null;
  return <aside className="dq-explain" role="note"><b><span aria-hidden>💡</span> Explication</b><p>{text}</p></aside>;
}

/** Rien à faire pour le moment : sablier, titre, détail. */
export function WaitPanel({ title, sub, as: Tag = "h1" }: { title: string; sub?: string; as?: "h1" | "h2" }) {
  return (
    <div className="dq-center">
      <span aria-hidden className="dq-hourglass">
        <svg viewBox="0 0 24 24" fill="none" stroke="#C6FF3D" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h12M6 21h12M7 3v3.5a5 5 0 0 0 2 4L12 12l-3 1.5a5 5 0 0 0-2 4V21M17 3v3.5a5 5 0 0 1-2 4L12 12l3 1.5a5 5 0 0 1 2 4V21" /></svg>
      </span>
      <Tag className="ds-t-title" style={{ margin: 0 }}>{title}</Tag>
      {sub && <p className="ds-t-body" style={{ margin: 0, color: "var(--ds-soft)" }}>{sub}</p>}
    </div>
  );
}

export interface RankItem { id: string; rank: string; avatar: string; name: string; value: string; gain?: string; ok?: boolean; first?: boolean; me?: boolean; off?: boolean }
/** Classement : le pseudo passe à la ligne, la liste défile (`auto` = défilement automatique sur la TV). */
export function RankList({ rows, auto }: { rows: RankItem[]; auto?: boolean }) {
  const ref = useRef<HTMLOListElement>(null);
  useAutoScroll(ref, !!auto, rows.length);
  return (
    <ol ref={ref} className="dq-rank">
      {rows.map((r) => (
        <li key={r.id} className="dq-row" data-first={r.first ? "true" : undefined} data-me={r.me ? "true" : undefined} data-off={r.off ? "true" : undefined}>
          <b>{r.rank}</b><Avatar seed={r.avatar} size={40} /><span className="dq-name">{r.name}</span>
          <span className="dq-meta"><span className="dq-val">{r.value}</span><span className="dq-gain">{r.gain}</span></span>
          {r.ok === undefined ? <span /> : <span role="img" aria-label={r.ok ? "bonne réponse" : "mauvaise réponse"} className="dq-ok" data-ko={r.ok ? undefined : "true"}>{r.ok ? "✓" : "✗"}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Avatars de ceux qui ont déjà répondu + compteur. */
export function AnsweredStack({ avatars, label }: { avatars: string[]; label: string }) {
  return (
    <span className="dq-answered">
      <span aria-hidden className="dq-stack">{avatars.map((a, k) => <span key={k}><Avatar seed={a} size={32} /></span>)}</span>
      <span>{label}</span>
    </span>
  );
}
