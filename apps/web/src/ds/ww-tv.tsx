import { useEffect, useRef, type CSSProperties } from "react";
import type { RoomView } from "@canape/core";
import type { RoleId, WwLogEntry, WwView } from "@canape/game-werewolf";
import { Avatar } from "../avatar";
import { PhaseTimer } from "./phase";
import { t } from "../i18n";
import { SoundWarning } from "../pages/QuizView";
import { ROLE_META } from "../ww/roles";
import { ww } from "../ww/text";
import { foldVoters, headTitle, hintText, leaders, narrationText, nightDeaths, ovalPos, seatSize, statusLine } from "../ww/tv-logic";
import { useWwAudio } from "../ww/tv-audio";
import { Screen } from "./index";
import "./ww-tv.css";

const AV = { lg: 96, md: 74, sm: 66, xs: 54, xxs: 44 } as const;
const G = "\uFE0E"; // présentation texte (pas d'emoji coloré)

/** Soleil ou lune (dessin simple, couleur du texte). */
function Astre({ night, size = 1 }: { night: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={`${size}em`} height={`${size}em`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      {night ? <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>}
    </svg>
  );
}

const LOG_ICON: Record<WwLogEntry["kind"], string> = { phase: "", death: "†", vote: "✓", mayor: "★", info: "" };

/** Étiquette de rôle (camp en couleur). */
function RoleTag({ role }: { role: RoleId }) {
  const m = ROLE_META[role];
  return <span className="wwtv-role" data-camp={m.camp}><img src={m.icon} alt="" draggable={false} />{m.name}</span>;
}

/** Écran partagé de Loup-Garou (télé, PC de l'hôte sans carte) : village en ovale, journal public, narration, voix et musique. Vue publique : aucun secret. */
export function WwTv({ view, g }: { view: RoomView; g: WwView; big?: boolean }) {
  const pseudo = (id: string) => view.players.find((p) => p.playerId === id)?.pseudo ?? "?";
  const avatar = (id: string) => view.players.find((p) => p.playerId === id)?.avatar ?? id;
  const n = g.seats.length;
  const size = seatSize(n);
  const night = g.phase === "night" || g.phase === "deal";
  const sentence = narrationText(g, pseudo);
  useWwAudio(g, sentence, view.you.role === "display" || view.mode === "host");

  const votes = g.phase === "vote" || g.phase === "reveal" ? g.votes : undefined;
  const lead = new Set(leaders(votes));
  const winners = new Set(g.winner?.players ?? []);
  const candidates = new Set(g.phase === "mayor" ? g.candidates ?? [] : []);
  const caller = g.phase === "power" ? [...g.log].reverse().find((l) => l.key === "ww.log.hunterDies" || l.key === "ww.log.mayorDies")?.args?.player : undefined;
  const dawn = g.phase === "dawn";
  const deaths = dawn ? nightDeaths(g.log) : [];
  const timed = g.endsAt > 0 && g.phase !== "done";
  const total = Math.max(1, g.endsAt - g.startedAt);

  const logRef = useRef<HTMLOListElement>(null);
  useEffect(() => { logRef.current?.scrollTo({ top: 0 }); }, [g.log.length]); // le plus récent est en haut : toujours visible
  const entries = [...g.log].reverse();

  return (
    <div className="ww-tv" data-night={night ? "true" : "false"} data-size={size} data-dawn={dawn ? "true" : undefined}>
      <div className="wwtv-bg" aria-hidden><i data-bg="night" /><i data-bg="day" /></div>
      {dawn && <div key={g.day} className="wwtv-flash" aria-hidden />}
      <Screen code={view.code} roomLabel={t.roomLabel} corners={view.you.role === "host" ? 2 : 1}
        title={<span className="wwtv-title"><Astre night={night} />{headTitle(g)}</span>}
        tools={<SoundWarning />}
        timer={timed ? <PhaseTimer endsAt={g.endsAt} totalMs={total} tone={g.phase === "day" || g.phase === "vote" || g.phase === "mayor" ? "active" : "passive"} /> : undefined}
        foot={<p className="wwtv-status" role="status" aria-live="polite">{statusLine(g, pseudo)}</p>}>
        <div className="wwtv-main">
          <section className="wwtv-village" aria-label="Village" style={{ ["--au" as string]: "var(--s)" }}>
            <ul className="wwtv-seats">
              {g.seats.map((seat, i) => {
                const { x, y } = ovalPos(i, n);
                const v = votes?.[seat.playerId] ?? [];
                const fold = foldVoters(v, n);
                const dead = !seat.alive;
                return (
                  <li key={seat.playerId} className="wwtv-seat" data-dead={dead ? "true" : undefined} data-away={seat.away ? "true" : undefined}
                    data-lead={lead.has(seat.playerId) ? "true" : undefined} data-win={winners.has(seat.playerId) ? "true" : undefined}
                    data-call={candidates.has(seat.playerId) || caller === seat.playerId ? "true" : undefined}
                    style={{ ["--cx" as string]: x.toFixed(4), ["--cy" as string]: y.toFixed(4) } as CSSProperties}>
                    <span className="wwtv-av">
                      <Avatar seed={avatar(seat.playerId)} size={AV[size]} />
                      {seat.mayor && <img className="wwtv-mayor" src="/ww/bg/badge.svg" alt="Maire" />}
                      {dead && <span className="wwtv-cross" aria-label="mort">†</span>}
                      {v.length > 0 && <b className="wwtv-count" aria-label={`${v.length} voix`}>{v.length}</b>}
                    </span>
                    <span className="wwtv-name">{pseudo(seat.playerId)}</span>
                    {seat.role && (dead || g.finalRoles) && <RoleTag role={seat.role} />}
                    {candidates.has(seat.playerId) && <span className="wwtv-cand">Candidat</span>}
                    {v.length > 0 && (
                      <span className="wwtv-voters" aria-label={`Votent contre : ${v.map(pseudo).join(", ")}`}>
                        {fold.shown.map((id) => <span key={id} className="wwtv-voter"><Avatar seed={avatar(id)} size={AV[size] * 0.34} /></span>)}
                        {fold.more > 0 && <small>+{fold.more}</small>}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="wwtv-center">
              <span className="wwtv-astre" data-night={night ? "true" : "false"}><Astre night={night} size={1} /></span>
              {g.options.voice !== "off" && <span className="wwtv-narrator"><svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /></svg>Narrateur</span>}
              <h1 className="wwtv-say ds-display ds-balance" key={g.narration?.n ?? g.phase}>{sentence}</h1>
              {hintText(g.phase) && <p className="wwtv-hint ds-balance">{hintText(g.phase)}</p>}
            </div>
            {dawn && (
              <div className="wwtv-dawn" role="status">
                <p className="wwtv-dawn-t ds-display ds-balance">{deaths.length === 0 ? "Le jour se lève… personne n'est mort cette nuit." : `Le jour se lève… ${deaths.length === 1 ? "un joueur a été tué" : `${deaths.length} joueurs ont été tués`} cette nuit.`}</p>
                <ul className="wwtv-dead">
                  {deaths.map((d) => (
                    <li key={d.id}>
                      <span className="wwtv-dead-av"><Avatar seed={avatar(d.id)} size={96} /></span>
                      <span className="wwtv-dead-txt">
                        <b className="ds-display">{pseudo(d.id)}</b>
                        <span>est mort cette nuit</span>
                        {d.role && <RoleTag role={d.role} />}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <aside className="wwtv-log" aria-label="Journal du village">
            <h2 className="ds-display">Journal du village</h2>
            <ol ref={logRef}>
              {entries.map((l, i) => (
                <li key={l.id} data-kind={l.kind} data-last={i === 0 ? "true" : undefined}>
                  <span className="wwtv-ico" aria-hidden>{l.kind === "phase" ? <Astre night={l.key === "ww.log.night"} /> : l.kind === "info" ? <i className="wwtv-i">i</i> : `${LOG_ICON[l.kind]}${G}`}</span>
                  <span>{ww(l.key, l.args, pseudo)}</span>
                </li>
              ))}
            </ol>
            <p className="wwtv-pub">Public : aucune action secrète n'y figure.</p>
          </aside>
        </div>
      </Screen>
    </div>
  );
}
