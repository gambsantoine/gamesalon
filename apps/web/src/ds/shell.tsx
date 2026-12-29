import type { ReactNode } from "react";
import type { RoomView } from "@canape/core";
import { Button } from "./index";
import "./shell.css";

/** Le verrou de la room n'existe que pour l'hôte, au lobby ; avec « quitter » il fait 2 icônes d'angle, sinon 1. */
export const hasLock = (view: RoomView) => view.you.role === "host" && view.phase === "lobby";
/** Icônes d'angle réellement affichées : la TV n'en a aucune (pas de quitter), l'hôte au lobby en a 2, les autres 1. */
export const cornerCount = (view: RoomView) => (view.you.role === "display" ? 0 : hasLock(view) ? 2 : 1);

/** Icône 26 px dessinée en traits (couleur du texte, ou `color`). */
export const Icon = ({ children, color = "currentColor", fill = "none" }: { children: ReactNode; color?: string; fill?: string }) => (
  <svg className="sh-ico" viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
);

/** Bouton d'icône de la coque : `Button` rond du design system, libellé accessible obligatoire. */
export function IconButton({ label, onClick, children, ...p }: { label: string; onClick: () => void; children: ReactNode; "aria-pressed"?: boolean; "aria-expanded"?: boolean; "aria-haspopup"?: "true" | "dialog"; className?: string }) {
  return <Button variant="icon" aria-label={label} title={label} onClick={onClick} {...p}>{children}</Button>;
}

export const LockIcon = ({ locked }: { locked: boolean }) => <Icon><rect x="5" y="11" width="14" height="10" rx="2" />{locked ? <path d="M8 11V8a4 4 0 0 1 8 0v3" /> : <path d="M8 11V8a4 4 0 0 1 7.5-2" />}</Icon>;
export const PowerIcon = ({ color }: { color?: string }) => <Icon color={color}><path d="M12 3v8" /><path d="M6.6 6.6a8 8 0 1 0 10.8 0" /></Icon>;
export const ExitIcon = ({ color }: { color?: string }) => <Icon color={color}><path d="M10 4H5v16h5" /><path d="M16 8l4 4-4 4" /><path d="M20 12H9" /></Icon>;
