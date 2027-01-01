import { Timer } from "../Timer";
import { useLayout } from "./useLayout";
import "./quiz.css";

/** Chrono de tous les jeux : `head` = anneau (grand écran) ou pastille (téléphone) dans l'en-tête ; `bar` = barre fine sous l'en-tête du téléphone. */
export function PhaseTimer({ endsAt, totalMs, tone = "active", active = true, part = "head" }: { endsAt: number; totalMs: number; tone?: "active" | "passive"; active?: boolean; part?: "head" | "bar" }) {
  const layout = useLayout();
  const tp = { endsAt, totalMs: Math.max(1, totalMs), active, tone } as const;
  if (part === "bar") return <div className="dq-bar" aria-hidden><Timer {...tp} variant="bar" className="!h-2" /></div>;
  return <Timer {...tp} variant={layout === "wide" ? "ring" : "pill"} size="max(3.5rem, calc(72 * var(--s)))" />;
}
