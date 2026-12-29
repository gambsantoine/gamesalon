import { useRef, type ReactNode } from "react";
import type { RoomView } from "@canape/core";
import { Avatar } from "../avatar";
import { t } from "../i18n";
import { useAutoScroll } from "./useLayout";
import "./results.css";

export interface ResultRowData { id: string; avatar: string; name: string; total: number; gain: number; rights?: string; tag?: string; raw?: number; wins?: number }
/** Détail discret sous le cumul : gain de soirée, points bruts, droits, victoires. */
const sub = (p: ResultRowData) => [t.gainPts(p.gain), p.raw ? t.rawPts(p.raw) : "", p.rights, p.wins ? `🏆 ${p.wins}` : ""].filter(Boolean).join(" · ");
const MEDALS = ["#C6FF3D", "#3DDCFF", "#FFB43D"]; // rang 1, 2, 3

/** Classement final : podium du Top 3 puis le reste en liste (défile seule, auto-défilement sur la TV). Même hiérarchie sur tous les écrans. */
export function FinalRanking({ rows, auto, headline }: { rows: ResultRowData[]; auto?: boolean; headline?: ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);
  useAutoScroll(ref, !!auto, rows.length);
  const top = rows.slice(0, 3);
  const podium = [top[1], top[0], top[2]].map((p, k) => p && { p, rank: [2, 1, 3][k]! });
  return (
    <section className="res">
      <h1 className="sr-only">{t.results}</h1>
      {headline && <div className="res-headline">{headline}</div>}
      <ol className="res-podium" aria-label={t.rank} data-n={top.length}>
        {podium.map((x, k) => x ? (
          <li key={x.p.id} style={{ ["--rank" as string]: MEDALS[x.rank - 1] }} data-rank={x.rank}>
            <Avatar seed={x.p.avatar} size={56} />
            <span className="res-name">{x.p.name}{x.p.tag && <em className="res-tag">{x.p.tag}</em>}</span>
            <span className="res-block">
              <b className="ds-display res-rank">{x.rank}</b>
              <b className="ds-display res-total">{x.p.total}</b>
              <small title={x.p.wins ? `${x.p.wins} ${t.winsLabel}` : undefined}>{sub(x.p)}</small>
            </span>
          </li>
        ) : <li key={k} aria-hidden className="res-gap" />)}
      </ol>
      {rows.length > 3 && (
        <ol ref={ref} className="res-list" start={4}>
          {rows.slice(3).map((p, i) => (
            <li key={p.id}>
              <b className="ds-display res-n">{i + 4}</b>
              <Avatar seed={p.avatar} size={44} />
              <span className="res-name">{p.name}{p.tag && <em className="res-tag">{p.tag}</em>}<small>{sub(p)}</small></span>
              <b className="ds-display res-sum">{p.total}</b>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Lignes triées (points de soirée de la partie, sinon bruts, puis cumul) à partir de la vue de la room. */
export function resultRows(view: RoomView, rights?: Record<string, number>, total?: number): ResultRowData[] {
  const raw = view.game?.scores ?? {};
  const pts = view.game?.points ?? raw;
  return [...view.players].sort((a, b) => (pts[b.playerId] ?? 0) - (pts[a.playerId] ?? 0) || (raw[b.playerId] ?? 0) - (raw[a.playerId] ?? 0) || b.score - a.score)
    .map((p) => ({ id: p.playerId, avatar: p.avatar, name: p.pseudo, total: p.score, gain: view.game?.points?.[p.playerId] ?? 0, raw: raw[p.playerId], wins: p.wins, rights: rights ? `${rights[p.playerId] ?? 0}/${total}` : undefined }));
}
