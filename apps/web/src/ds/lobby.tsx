import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { PlayerInfo, RoomView } from "@canape/core";
import { Avatar } from "../avatar";
import { conn } from "../net";
import { t } from "../i18n";
import { ConfirmModal, useDialog } from "../Modal";
import { Button, PlayerChip } from "./index";
import { useAutoScroll } from "./useLayout";
import "./lobby.css";

function useQr(url: string) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width: 900 }).then((d) => { if (alive) setQr(d); }).catch(() => { if (alive) setQr(""); });
    return () => { alive = false; };
  }, [url]);
  return qr;
}

const absent = (p: PlayerInfo) => (p.present ? undefined : <span className="sr-only"> ({t.absent})</span>);

/** Classement de soirée : trié par score, puis victoires, puis pseudo ; inchangé (ordre d'arrivée) tant que personne n'a marqué. */
function standings(players: PlayerInfo[]): { list: PlayerInfo[]; ranked: boolean } {
  if (!players.some((p) => p.score > 0)) return { list: players, ranked: false };
  return { list: [...players].sort((a, b) => b.score - a.score || (b.wins ?? 0) - (a.wins ?? 0) || a.pseudo.localeCompare(b.pseudo, "fr")), ranked: true };
}
const pts = (p: PlayerInfo) => `${p.score.toLocaleString("fr-FR")} pts${p.wins > 0 ? ` · 🏆 ${p.wins}` : ""}`;

/** Pastilles joueurs (grand écran) : largeur = contenu de chaque pseudo, la liste défile seule (auto-défilement sur la TV). `onPick` : toucher un joueur (exclusion). */
export function LobbyPlayers({ players, autoScroll, pickId, onPick }: { players: PlayerInfo[]; autoScroll?: boolean; pickId?: string; onPick?: (p: PlayerInfo) => void }) {
  const ref = useRef<HTMLUListElement>(null);
  useAutoScroll(ref, !!autoScroll, players.length);
  if (players.length === 0) return <p role="status" className="lob-empty ds-t-sub">{t.waitingPlayers}</p>;
  const { list, ranked } = standings(players);
  return (
    <ul ref={ref} aria-label={t.players} className="ds-players" data-scroll="true">
      {list.map((p) => {
        const chip = <PlayerChip avatar={p.avatar} name={p.pseudo} mark={<>{absent(p)}{ranked && <b className="lob-pts">{pts(p)}</b>}</>} off={!p.present} />;
        return (
          <li key={p.playerId} className="pop-in">
            {onPick && p.playerId !== pickId
              ? <button type="button" className="lob-kick" onClick={() => onPick(p)} aria-label={`${t.kick} ${p.pseudo}`} title={`${t.kick} ${p.pseudo}`}>{chip}</button>
              : chip}
          </li>
        );
      })}
    </ul>
  );
}

/** Liste de joueurs du téléphone : 2 colonnes, la tuile grandit avec le pseudo, la liste défile. */
export function PlayerTiles({ players }: { players: PlayerInfo[] }) {
  if (players.length === 0) return <p role="status" className="lob-empty ds-t-sub">{t.waitingPlayers}</p>;
  const { list, ranked } = standings(players);
  return (
    <div className="lob-scroll">
      <ul aria-label={t.players} className="lob-tiles">
        {list.map((p) => (
          <li key={p.playerId} className="pop-in" data-off={p.present ? undefined : "true"}>
            <Avatar seed={p.avatar} size={56} />
            <span>{p.pseudo}{absent(p)}</span>
            {ranked && <b className="lob-pts">{pts(p)}</b>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** QR code en grand dans une fenêtre : Échap, clic dehors ou « Fermer » pour fermer. */
function QrModal({ src, code, onClose }: { src: string; code: string; onClose: () => void }) {
  const box = useDialog<HTMLElement>(onClose);
  return (
    <div className="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={box} role="dialog" aria-modal="true" aria-label={`QR code de la room ${code}`} className="dlg dlg-qr">
        <img src={src} alt={`QR code de la room ${code}`} />
        <p className="ds-t-sub" style={{ margin: 0 }}>{location.host}/play · code <b style={{ color: "var(--ds-lime)" }}>{code}</b></p>
        <Button variant="ghost" onClick={onClose}>Fermer</Button>
      </section>
    </div>
  );
}

/** « Rejoins sur … avec le code » + code en tuiles + QR (petit et cliquable sur ordinateur, grand à part sur la TV). */
function JoinCard({ code, qr, small }: { code: string; qr: string; small: boolean }) {
  const [big, setBig] = useState(false);
  return (
    <header className="lob-join">
      <div>
        <p className="ds-t-body">{t.joinAt} <b>{location.host}/play</b></p>
        <p className="ds-t-small" style={{ color: "var(--ds-soft)" }}>{t.orWithCode}</p>
      </div>
      <p className="lob-code">
        <span className="sr-only">{`Code ${code.split("").join(" ")}`}</span>
        {code.split("").map((c, i) => <span key={i} aria-hidden>{c}</span>)}
      </p>
      {small && qr && (
        <button type="button" className="lob-qr-btn" onClick={() => setBig(true)} aria-haspopup="dialog" aria-label={`Agrandir le QR code de la room ${code}`} title="Agrandir le QR code">
          <img src={qr} alt="" />
        </button>
      )}
      {big && qr && <QrModal src={qr} code={code} onClose={() => setBig(false)} />}
    </header>
  );
}

/** Lobby grand écran (TV, hôte, distanciel sur ordinateur) : le rôle choisit le contenu (QR géant sur la TV, rappel pour l'animateur), la liste de joueurs défile seule. */
export function WideLobby({ view }: { view: RoomView }) {
  const tv = view.you.role === "display";
  const canKick = view.you.role === "host";
  const qr = useQr(`${location.origin}/play/${view.code}`);
  const [target, setTarget] = useState<PlayerInfo | null>(null);
  const players = (
    <>
      {view.locked && <p role="status" className="lob-note ds-t-body" data-warn="true"><span aria-hidden>🔒</span>{t.roomLockedBanner}</p>}
      <div className="lob-list"><LobbyPlayers players={view.players} autoScroll={tv} pickId={view.you.playerId} onPick={canKick ? setTarget : undefined} /></div>
      {view.mode === "host" && canKick && (
        <p className="lob-note ds-t-body">
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="#C6FF3D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>
          <span>Tu es l’animateur : pour jouer aussi, rejoins avec ton téléphone et le code <b style={{ color: "var(--ds-text)" }}>{view.code}</b>.</span>
        </p>
      )}
    </>
  );
  return (
    <section className="lob" aria-label="Lobby">
      <h1 className="sr-only">{t.roomLabel} {view.code} · lobby</h1>
      <JoinCard code={view.code} qr={qr} small={!tv} />
      {tv ? (
        <div className="lob-main">
          {qr && (
            <figure className="lob-qr">
              <img src={qr} alt={`QR code de la room ${view.code}`} />
              <figcaption className="ds-t-body" style={{ color: "var(--ds-soft)", fontWeight: 700 }}>Scanne pour rejoindre</figcaption>
            </figure>
          )}
          <div className="lob-col">{players}</div>
        </div>
      ) : <div className="lob-col">{players}</div>}
      {target && (
        <ConfirmModal title={t.kickTitle} confirmLabel={`${t.kick} ${target.pseudo}`} cancelLabel={t.cancel} danger
          onCancel={() => setTarget(null)} onConfirm={() => { conn.send({ t: "host.kick", playerId: target.playerId }); setTarget(null); }}>
          <p>{t.kickText.replace("{name}", target.pseudo)}</p>
        </ConfirmModal>
      )}
    </section>
  );
}
