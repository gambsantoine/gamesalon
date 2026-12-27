import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChoiceCard, Choices, useAutoScroll } from "./index";
import "./uyw.css";

/** Lettre d'une réponse : A, B, C… (z au-delà de 26 : jamais atteint, 10 joueurs + le House Censor). */
export const letter = (i: number) => String.fromCharCode(65 + i);

/**
 * Scène muette : clip en boucle, jamais de son. Retombe sur l'image fixe (poster) si la vidéo échoue ou si le mouvement est réduit,
 * puis sur un cadre avec la description si l'image manque aussi.
 */
export function SceneClip({ src, poster, label }: { src?: string; poster?: string; label: string }) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [still] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => { setVideoFailed(false); setImageFailed(false); }, [src, poster]);
  const video = src && !videoFailed && !still;
  return (
    <div className="ds-clip uy-clip">
      {video
        ? <video key={src} src={src} poster={poster} autoPlay muted loop playsInline controls={false} aria-label={label} onError={() => setVideoFailed(true)} />
        : poster && !imageFailed
          ? <img src={poster} alt={label} onError={() => setImageFailed(true)} />
          : <div className="uy-nofile" role="img" aria-label={label}><span aria-hidden>🎬</span>{label}</div>}
    </div>
  );
}

/** Clip à gauche et contenu à droite sur grand écran ; empilés sur téléphone. */
export const Split = ({ children }: { children: ReactNode }) => <div className="uy-split">{children}</div>;

export interface AnswerItem { id: string; text: string }
/** Réponses lettrées, cliquables si `onPick`. La sienne est grisée (« Ta réponse »). La liste défile seule (automatiquement sur la TV avec `auto`). */
export function Answers({ items, mine, picked, onPick, ownLabel, auto }: { items: AnswerItem[]; mine?: string[]; picked?: string | null; onPick?: (id: string) => void; ownLabel: string; auto?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useAutoScroll(ref, !!auto, items.length);
  return (
    <div ref={ref} className="uy-list">
      <Choices>
        {items.map((c, i) => {
          const own = !!mine?.includes(c.id);
          return <ChoiceCard key={c.id} badge={<b className="uy-letter" aria-hidden>{letter(i)}</b>} text={own ? `${c.text} (${ownLabel})` : c.text}
            state={own ? "wrong" : picked === c.id ? "picked" : "idle"} onClick={onPick && !own && !picked ? () => onPick(c.id) : undefined} />;
        })}
      </Choices>
    </div>
  );
}
