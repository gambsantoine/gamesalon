import type { ButtonHTMLAttributes, ReactNode } from "react";
import { conn } from "../net";
import { t } from "../i18n";
import { Button } from "./index";

/** Bouton d'hôte : dans la barre du bas du grand écran (`wide`) il se range après les icônes. */
export function HostBtn({ wide, style, ...p }: { wide?: boolean; variant?: "lime" | "ghost" } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <Button {...p} style={{ ...(wide ? { order: 1 } : null), ...style }} />;
}

/** Commande d'hôte envoyée au moteur du jeu. */
export const hostCmd = (name: string, data?: unknown) => () => conn.send({ t: "host.cmd", name, data });

/** Boutons de l'hôte communs à tous les jeux : `before`, action principale « libellé › » (commande `skip`), puis « Terminer la partie ». */
export function HostActions({ wide, skip, before, after, end = true }: { wide?: boolean; skip: string; before?: ReactNode; after?: ReactNode; end?: boolean }) {
  return (
    <>
      {before}
      <HostBtn wide={wide} onClick={hostCmd("skip")}>{skip} ›</HostBtn>
      {after}
      {end && <HostBtn wide={wide} variant="ghost" onClick={hostCmd("end")}>{t.endGame}</HostBtn>}
    </>
  );
}
