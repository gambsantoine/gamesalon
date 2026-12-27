import { useEffect, useState, type CSSProperties } from "react";
import { conn } from "./net";

/**
 * Minuteur unique de l'application (quiz, blind test, toutes les phases : lecture, question/écoute, résultat, récapitulatif).
 * Il décroît de façon continue : une transition CSS linéaire (sans re-rendu à chaque image) part de la fraction restante
 * vers 0 pour exactement le temps restant, calée sur l'horloge du serveur. Les secondes affichées sont rafraîchies 4 fois par seconde.
 */
export type TimerTone = "active" | "passive";
export type TimerVariant = "ring" | "bar" | "pill";

const LIME = "#C6FF3D", ORANGE = "#FFB43D", PINK = "#FF5C9D", SOFT = "#C4BCEE";
const TRACK = "#271E5E";

/** Couleur selon la progression : phases passives (lecture, résultat, récap) en violet clair ; active : lime, orange sous 50 %, rose sous 5 s. */
export function timerColor(tone: TimerTone, frac: number, left: number): string {
  if (tone === "passive") return SOFT;
  if (left <= 5000) return PINK;
  return frac <= 0.5 ? ORANGE : LIME;
}

/** Fraction restante (0..1) et secondes entières, échantillonnées sur l'horloge du serveur. */
export function timerState(endsAt: number, totalMs: number, now: number): { left: number; frac: number; secs: number } {
  const left = Math.max(0, endsAt - now);
  return { left, frac: totalMs > 0 ? Math.min(1, left / totalMs) : 0, secs: Math.ceil(left / 1000) };
}

function useTimer(endsAt: number, totalMs: number, active: boolean) {
  const sample = () => timerState(endsAt, totalMs, conn.serverNow());
  const [s, setS] = useState(sample);
  useEffect(() => {
    setS(sample());
    if (!active || conn.isFrozen()) return;
    const id = setInterval(() => setS(sample()), 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endsAt, totalMs, active]);
  return active ? s : { left: 0, frac: 0, secs: 0 };
}

/** Valeur de départ (fraction restante) et durée de la descente linéaire vers 0 ; `go` passe à vrai une fois la valeur de départ peinte. */
function useDrain(endsAt: number, totalMs: number, active: boolean) {
  const [go, setGo] = useState(false);
  const start = timerState(endsAt, totalMs, conn.serverNow());
  useEffect(() => {
    setGo(false);
    if (!active) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setGo(true)));
    return () => cancelAnimationFrame(id);
  }, [endsAt, totalMs, active]);
  return { from: active ? start.frac : 0, duration: Math.max(0, start.left), go: go && active && !conn.isFrozen() };
}

export interface TimerProps {
  endsAt: number; totalMs: number; active: boolean;
  tone?: TimerTone; variant?: TimerVariant;
  /** Taille de l'anneau (valeur CSS), par défaut fluide. */
  size?: string; className?: string; label?: string;
}

export function Timer({ endsAt, totalMs, active, tone = "active", variant = "bar", size, className = "", label }: TimerProps) {
  const t = useTimer(endsAt, totalMs, active);
  const d = useDrain(endsAt, totalMs, active);
  const color = timerColor(tone, t.frac, t.left);
  const urgent = active && tone === "active" && t.left > 0 && t.left <= 5000;
  const hot = active && tone === "active" && t.left > 0 && t.left <= 4000; // animation « dernières secondes »
  const aria = `${t.secs} secondes restantes`;
  const trans = (prop: string): CSSProperties => ({ transition: d.go ? `${prop} ${d.duration}ms linear, stroke .4s, background-color .4s` : "none" });

  if (variant === "bar") {
    return (
      <div role="timer" aria-label={label ?? aria} className={`h-2.5 w-full overflow-hidden rounded-full ${className}`} style={{ background: TRACK }}>
        <div className="h-full w-full origin-left rounded-full motion-reduce:!transition-none" style={{ backgroundColor: color, transform: `scaleX(${d.go ? 0 : d.from})`, ...trans("transform") }} />
      </div>
    );
  }

  if (variant === "pill") {
    return (
      <span role="timer" aria-label={label ?? aria} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-panel px-3.5 py-1.5 font-display text-xl font-extrabold tabular-nums ${hot ? "timer-urgent" : ""} ${className}`} style={{ color: urgent ? color : undefined }}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" aria-hidden style={{ transition: "stroke .4s" }}><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 3h6" /></svg>{t.secs} s
      </span>
    );
  }

  // ring : anneau SVG qui se vide en continu, nombre de secondes au centre.
  const R = 44, C = 2 * Math.PI * R;
  const dim = size ?? "clamp(3.5rem,13vmin,7rem)";
  return (
    <span role="timer" aria-label={label ?? aria} className={`relative inline-grid shrink-0 place-items-center ${hot ? "timer-urgent" : ""} ${className}`} style={{ width: dim, height: dim }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" stroke={TRACK} strokeWidth="9" />
        <circle cx="50" cy="50" r={R} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={C}
          className="motion-reduce:!transition-none" style={{ strokeDashoffset: C * (1 - (d.go ? 0 : d.from)), ...trans("stroke-dashoffset") }} />
      </svg>
      <span key={hot ? t.secs : "n"} className={`relative font-display font-extrabold leading-none tabular-nums ${hot ? "timer-tick" : ""}`} style={{ fontSize: `calc(${dim} * .4)`, color: urgent ? color : "#F6F3FF" }}>{t.secs}</span>
    </span>
  );
}
