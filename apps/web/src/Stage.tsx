import type { ReactNode } from "react";
import type { RoomView } from "@salon/core";
import { fz, u } from "./display";
import { t } from "./i18n";

/** Échelle d'un avatar sur le grand écran (maquettes 1280×720). */
export const stagePx = (n: number) => Math.round(n * Math.max(0.5, Math.min(innerWidth / 1280, innerHeight / 720)));
export const stageFont = "'Bricolage Grotesque', system-ui, sans-serif";

/** Cadre commun des jeux sur grand écran, comme le quiz : code de room à gauche, repère au centre, chrono à droite, contenu dessous. */
export function Stage({ view, label, timer, children }: { view: RoomView; label: ReactNode; timer?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, width: "100%", gap: u(16) }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: u(16), flex: "none", minHeight: u(96) }}>
        <span style={{ justifySelf: "start", fontFamily: stageFont, background: "#C6FF3D", color: "#0F0B24", borderRadius: 999, padding: `${u(6)} ${u(16)}`, fontSize: fz(22), fontWeight: 800, whiteSpace: "nowrap" }}>{t.roomLabel} {view.code}</span>
        <span style={{ fontSize: fz(26), fontWeight: 700, color: "#C4BCEE", textAlign: "center" }}>{label}</span>
        <span style={{ justifySelf: "end" }}>{timer}</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: u(28), textAlign: "center" }}>{children}</div>
    </div>
  );
}
