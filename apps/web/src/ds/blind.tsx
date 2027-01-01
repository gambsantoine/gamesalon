import { useEffect, useState } from "react";
import "./blind.css";

/** Vinyle décoratif : tourne pendant l'écoute. */
export function Vinyl({ spin }: { spin?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 320 320" className="bt-art bt-vinyl" data-spin={spin ? "true" : undefined}>
      <circle cx="160" cy="160" r="157" fill="#0F0B24" stroke="#3A2F82" strokeWidth="6" />
      {[138, 124, 110, 96, 82].map((r) => <circle key={r} cx="160" cy="160" r={r} fill="none" stroke="#271E5E" strokeWidth="1.6" />)}
      <circle cx="160" cy="160" r="54" fill="#FF5C9D" />
      <circle cx="160" cy="160" r="7" fill="#0F0B24" />
    </svg>
  );
}

/** Pochette (relais du serveur) ou carré neutre si elle n'existe pas. */
export function Cover({ src, alt, noneLabel }: { src: string | null; alt: string; noneLabel: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  return src && !bad
    ? <img src={src} alt={alt} draggable={false} onError={() => setBad(true)} className="bt-art bt-cover" />
    : <span role="img" aria-label={noneLabel} className="bt-art bt-cover">♪</span>;
}

const EQ_COLORS = ["#C6FF3D", "#FF5C9D", "#3DDCFF", "#FFB43D", "#5B3FD6"];
/** Équaliseur animé : aucune pochette avant la révélation. */
export function Equalizer({ on, label }: { on: boolean; label: string }) {
  return (
    <div role="img" aria-label={label} className="bt-eq" data-on={on ? "true" : undefined}>
      {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ ["--c" as string]: EQ_COLORS[i % EQ_COLORS.length], animationDelay: `${(i * 97) % 700}ms`, animationDuration: `${520 + ((i * 53) % 480)}ms` }} />)}
    </div>
  );
}
