import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import type { PlayerInfo, RoomView } from "@salon/core";
import { Avatar, type Profile } from "../avatar";
import { conn } from "../net";
import { t, tb, tu, tw } from "../i18n";
import { ConfirmModal } from "../Modal";
import { QuizSetup, themeLabel, useQuizOptions } from "./QuizView";
import { BlindSetup, blindThemeLabel, useBlindOptions } from "./BlindTestView";
import { WhoSetup, useWhoOptions } from "./WhoIsMostView";
import { useChoosing, useDraftSync } from "../display";
import { FullscreenButton } from "../Install";

/** Écrans de l'hôte sur son téléphone en mode salon : lobby (TelHote), choix du jeu (TelChoixJeu), thème du quiz (TelChoixQuiz). */

const joinUrl = (code: string) => `${location.origin}/play/${code}`;
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Bouton rond 44 px « retour » des en-têtes plein écran. */
function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Retour" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-card">
      <svg viewBox="0 0 24 24" width="22" height="22" {...stroke} strokeWidth={2.4} aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
    </button>
  );
}

/** Boîte de dialogue simple : Échap ou touche hors de la boîte pour fermer, focus sur « Fermer ». */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab") return;
      const f = Array.from(boxRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []);
      if (!f.length) return;
      const first = f[0]!, last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/[.72]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={boxRef} role="dialog" aria-modal="true" aria-label={title} className="grid max-h-[92dvh] w-full max-w-xl gap-3 overflow-y-auto rounded-t-[36px] bg-panel px-4 pt-3 shadow-[0_-2px_0_#3A2F82]" style={{ paddingBottom: "max(1.75rem, env(safe-area-inset-bottom))" }}>
        <span aria-hidden className="mx-auto h-[0.3125rem] w-11 rounded-full bg-line2" />
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-extrabold">{title}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t.close} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-card">
            <svg viewBox="0 0 24 24" width="22" height="22" {...stroke} aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

/** En-tête du téléphone (maquettes Tel*) : « Salon Game » et pastille du profil verrouillé (on ne change pas de profil dans une room). */
export function PhoneNav({ profile, onEdit }: { profile: Profile; onEdit?: () => void }) {
  return (
    <header className="shrink-0">
      <nav aria-label="Navigation principale" className="flex items-center justify-between px-4 py-3">
        <span className="shrink-0 font-display text-xl font-extrabold">{t.appName}</span>
        <span className="flex min-w-0 items-center gap-1">
        <FullscreenButton />
        {onEdit ? (
          <button type="button" onClick={onEdit} aria-label={`${t.editProfile} (${profile.pseudo})`} title={t.editProfile} className="flex h-10 min-w-0 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-3.5 text-sm font-bold active:scale-95">
            <Avatar seed={profile.avatar} size={32} /> <span className="max-w-[8rem] truncate">{profile.pseudo}</span>
            <svg viewBox="0 0 24 24" width="14" height="14" {...stroke} strokeWidth={2.4} className="shrink-0 text-soft" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
          </button>
        ) : (
        <span className="flex h-10 min-w-0 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-3.5 text-sm font-bold">
          <Avatar seed={profile.avatar} size={32} /> <span className="max-w-[8rem] truncate">{profile.pseudo}</span>
          <svg viewBox="0 0 24 24" width="14" height="14" {...stroke} strokeWidth={2.4} className="shrink-0 text-soft" role="img" aria-label="Profil verrouillé dans la room"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        </span>
        )}
        </span>
      </nav>
    </header>
  );
}

/** Grille des joueurs du lobby (maquette TelLobby : 2 colonnes, tuiles 150 px). La hauteur des tuiles s'adapte pour que 8 joueurs tiennent ; au-delà, défilement. */
export function PhoneLobbyGrid({ players, hostId }: { players: PlayerInfo[]; hostId: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0); // hauteur disponible en unités de maquette (px ÷ unité fluide)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setH(el.clientHeight / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  const rows = Math.max(1, Math.ceil(players.length / 2));
  const gap = 12;
  const rowH = h ? Math.max(92, Math.min(150, Math.floor((h - gap * (rows - 1)) / rows))) : 150;
  const k = rowH / 150;
  const avatar = Math.round(80 * k), font = Math.max(17, Math.round(22 * k));
  const uu = (n: number) => `calc(${n} * var(--u))`;
  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
      {players.length === 0
        ? <p className="grid h-full place-items-center text-center text-soft">{t.waitingPlayers}</p>
        : (
          <ul aria-label={t.players} className="grid grid-cols-2 content-start" style={{ gap: uu(gap) }}>
            {players.map((p) => (
              <li key={p.playerId} className={`pop-in flex min-w-0 flex-col items-center justify-center rounded-[28px] bg-card px-2 ${p.present ? "" : "opacity-50"}`} style={{ height: uu(rowH), gap: uu(Math.round(10 * k)) }}>
                <Avatar seed={p.avatar} size={avatar} />
                <span className="flex max-w-full items-center gap-1.5 font-display font-extrabold leading-none" style={{ fontSize: uu(font) }}>
                  <span className="truncate">{p.pseudo}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

function QrSheet({ code, onClose }: { code: string; onClose: () => void }) {
  const [qr, setQr] = useState("");
  const url = joinUrl(code);
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 480 }).then(setQr).catch(() => setQr("")); }, [url]);
  return (
    <Sheet title="QR code de la room" onClose={onClose}>
      <div className="grid justify-items-center gap-3 pb-2 text-center">
        {qr ? <img src={qr} alt={`QR code de la room ${code}`} className="h-[min(16rem,40dvh)] w-[min(16rem,40dvh)] rounded-[22px] bg-white p-2" /> : <p className="text-soft">Génération du QR code…</p>}
        <p className="break-all text-sm text-soft">{url}</p>
      </div>
    </Sheet>
  );
}

/** Corps du lobby de l'hôte : code de la room, copie du lien, QR, liste des joueurs. */
export function HostLobbyBody({ view, status }: { view: RoomView; status: string }) {
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState(false);
  const [kick, setKick] = useState<PlayerInfo | null>(null);
  const url = joinUrl(view.code);
  useEffect(() => { if (!copied) return; const id = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(id); }, [copied]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setQr(true); } // pas de presse-papiers (HTTP, refus) : le QR affiche le lien
  };
  const invite = async () => {
    if (navigator.share) { try { await navigator.share({ title: "Salon Game", url }); return; } catch { /* annulé */ } }
    void copy();
  };
  const others = view.players.filter((p) => p.playerId !== view.you.playerId);
  const online = status === "open";
  return (
    <>
      <section aria-label="Code de la room" className="grid shrink-0 gap-3.5 rounded-[32px] bg-panel px-5 py-[1.125rem] [@media(max-height:640px)]:gap-2 [@media(max-height:640px)]:py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-soft">Code de la room</span>
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1 text-sm font-bold">
            <span aria-hidden className={`h-2 w-2 rounded-full ${online ? "bg-[#3DFFB4]" : "bg-amber"}`} />{online ? "Connecté" : "Reconnexion…"}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 [@media(max-height:640px)]:flex-nowrap">
          <span aria-label={`Code ${view.code.split("").join(" ")}`} className="font-display text-[clamp(2.5rem,13vw,3.25rem)] font-extrabold leading-none tracking-[.06em] text-lime [@media(max-height:640px)]:text-[2rem]">{view.code}</span>
          <div className="flex gap-2.5">
            <button type="button" onClick={() => void copy()} aria-label={copied ? "Lien copié" : "Copier le lien d’invitation"} className="grid h-12 w-12 place-items-center rounded-full bg-card">
              {copied
                ? <svg viewBox="0 0 24 24" width="22" height="22" {...stroke} stroke="#C6FF3D" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                : <svg viewBox="0 0 24 24" width="22" height="22" {...stroke} aria-hidden><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a1 1 0 0 1 1-1h10" /></svg>}
            </button>
            <button type="button" onClick={() => setQr(true)} aria-label="Afficher le QR code" aria-haspopup="dialog" className="grid h-12 w-12 place-items-center rounded-full bg-card">
              <svg viewBox="0 0 24 24" width="22" height="22" {...stroke} aria-hidden><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v6h-4M14 18v2" /></svg>
            </button>
          </div>
        </div>
        <p role="status" aria-live="polite" className={`text-sm font-bold text-lime ${copied ? "" : "sr-only"}`}>{copied ? "Lien copié" : ""}</p>
      </section>

      <section aria-labelledby="hl-players" className="grid min-h-0 content-start gap-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="hl-players" className="font-display text-[1.375rem] font-extrabold">{t.players}</h2>
          <span aria-live="polite" className="text-[0.9375rem] font-bold text-soft">{view.players.length} dans la room</span>
        </div>
        <ul className="grid grid-cols-2 gap-3">
          {view.players.map((p) => {
            const mine = p.playerId === view.you.playerId;
            const inner = (
              <>
                <Avatar seed={p.avatar} size={44} />
                <span className="flex min-w-0 items-center gap-1.5 text-[1.0625rem] font-extrabold"><span className="truncate">{p.pseudo}</span></span>
              </>
            );
            return (
              <li key={p.playerId} className={`pop-in min-w-0 ${p.present ? "" : "opacity-50"}`}>
                {mine
                  ? <div className="flex min-h-[4.25rem] items-center gap-3 rounded-3xl bg-panel p-3">{inner}</div>
                  : <button type="button" onClick={() => setKick(p)} aria-label={`${p.pseudo}${p.present ? "" : ` (${t.absent})`} : exclure de la room`} className="flex min-h-[4.25rem] w-full items-center gap-3 rounded-3xl bg-panel p-3 text-left active:bg-card">{inner}</button>}
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => void invite()} className="flex min-h-[4.25rem] w-full items-center justify-center gap-2 rounded-3xl border-[3px] border-dashed border-line p-3 text-[0.9375rem] font-bold text-soft">
              <svg viewBox="0 0 24 24" width="20" height="20" {...stroke} aria-hidden><path d="M12 5v14M5 12h14" /></svg> {t.invite}
            </button>
          </li>
        </ul>
        {others.length > 0 && <p className="text-sm text-soft">Touche un joueur pour l’exclure.</p>}
      </section>
      {qr && <QrSheet code={view.code} onClose={() => setQr(false)} />}
      {kick && (
        <ConfirmModal title={`Exclure ${kick.pseudo} ?`} confirmLabel="Exclure" cancelLabel={t.cancel} danger
          onConfirm={() => { conn.send({ t: "host.kick", playerId: kick.playerId }); setKick(null); }} onCancel={() => setKick(null)}>
          <p>{kick.pseudo} sera retiré de la room.</p>
        </ConfirmModal>
      )}
    </>
  );
}

/** Pied du lobby de l'hôte : « Choisir un jeu », verrouiller, clôturer (zone du pouce). */
export function HostLobbyActions({ view, onPickGame, onClose }: { view: RoomView; onPickGame: () => void; onClose: () => void }) {
  const lockLabel = view.locked ? t.unlock : t.lock;
  return (
    <div className="grid gap-3 pb-1 [@media(max-height:500px)]:grid-cols-[1.2fr_1fr] [@media(max-height:500px)]:items-center [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:pb-0">
      <button type="button" onClick={onPickGame} className="btn-lime !min-h-[max(44px,clamp(2.75rem,7.8dvh,4.25rem))] text-[clamp(1.25rem,3dvh,1.625rem)] shadow-[0_5px_0_#7FA600]">Choisir un jeu ›</button>
      <div className="flex gap-2.5">
        <button type="button" onClick={() => conn.send({ t: "host.lock", locked: !view.locked })} aria-pressed={view.locked}
          className={`btn-ghost min-h-12 flex-1 gap-2 text-base ${view.locked ? "ring-2 ring-lime" : ""}`}>
          <svg viewBox="0 0 24 24" width="20" height="20" {...stroke} aria-hidden><rect x="5" y="11" width="14" height="9" rx="2" />{view.locked ? <path d="M8 11V8a4 4 0 0 1 8 0v3" /> : <path d="M8 11V8a4 4 0 0 1 7.5-2" />}</svg>{lockLabel}
        </button>
        <button type="button" onClick={onClose} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full border-2 border-[#5B3A5F] text-base font-bold text-[#FF9C85]">
          <svg viewBox="0 0 24 24" width="20" height="20" {...stroke} aria-hidden><path d="M12 3v8M6.5 6.5a8 8 0 1 0 11 0" /></svg>Clôturer
        </button>
      </div>
    </div>
  );
}

// ---- Choix du jeu / du thème (plein écran) ----------------------------------------------------------------------
const GAMES = [
  { id: "quiz", name: "Quiz", desc: "Des questions par thème, le plus rapide marque.", bg: "#5B3FD6", fg: "#fff", chip: "rgba(255,255,255,.2)", icon: "M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01" },
  { id: "blindtest", name: "Blind test", desc: "Retrouve le titre et l’artiste avant les autres.", bg: "#FF5C9D", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M9 18V6l10-2v12M6.5 15.5a2.5 2.5 0 1 0 .01 0M16.5 13.5a2.5 2.5 0 1 0 .01 0" },
  { id: "whoismost", name: "Le Grand Vote", desc: "Vote pour la personne qui correspond le mieux.", bg: "#FFB43D", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M12 4a4 4 0 1 0 .01 0M5 20a7 7 0 0 1 14 0" },
  { id: "uyw", name: "Use Your Words", desc: "3 jeux d’écriture et une finale, la réponse la plus drôle gagne.", bg: "#3DDCFF", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M4 5h16v11H10l-5 4v-4H4z" },
  { id: "undercover", name: "Undercover", desc: "Un mot secret pour chacun : trouve l’intrus.", bg: "#FF6B8B", fg: "#0F0B24", chip: "rgba(15,11,36,.15)", icon: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 3.6-7 8-7s8 3 8 7M9 7.5h6" },
  { id: "demo", name: "Démo buzz", desc: "Teste le buzzer sur vos téléphones.", bg: "#271E5E", fg: "#F6F3FF", chip: "rgba(255,255,255,.14)", icon: "M12 4a8 8 0 1 0 .01 0M12 9a3 3 0 1 0 .01 0" },
];

export type HostStep = "lobby" | "games" | "theme";

/** Plein écran de l'hôte : choix du jeu puis, pour le quiz, du thème. Lance la partie (`host.start` n'envoie que `themeId`). */
export function HostPicker({ view, step, setStep, error, status }: { view: RoomView; step: "games" | "theme"; setStep: (s: HostStep) => void; error?: string; status: string }) {
  const quiz = useQuizOptions();
  const blind = useBlindOptions();
  const who = useWhoOptions();
  const groupSize = view.players.length + (view.mode === "host" ? 1 : 0); // dans ces jeux, l'hôte joue aussi
  const available = GAMES.filter((g) => view.games.includes(g.id));
  const [pick, setPick] = useState(view.selectedGame && view.games.includes(view.selectedGame) ? view.selectedGame : available[0]?.id ?? "");
  const isBlind = pick === "blindtest", isWho = pick === "whoismost", isUyw = pick === "uyw", isUc = pick === "undercover";
  useChoosing(step === "theme" ? (isWho ? "settings" : "theme") : "game", isBlind ? `bt:${blind.themeId}` : quiz.themeId); // l'écran principal affiche « L'hôte choisit… »
  useDraftSync(pick, pick === "quiz" ? quiz.options : isBlind ? blind.options : isWho ? who.options : {});
  const [launching, setLaunching] = useState(false);
  useEffect(() => { if (!launching) return; const id = setTimeout(() => setLaunching(false), 4000); return () => clearTimeout(id); }, [launching]); // erreur serveur : on rouvre le bouton
  const launch = (game: string) => {
    if (launching) return; // anti double-appui
    setLaunching(true);
    conn.send({ t: "host.select", game });
    conn.send({ t: "host.start", game, options: game === "quiz" ? quiz.options : game === "blindtest" ? blind.options : game === "whoismost" ? who.options : { rounds: 3 } });
  };
  const selected = GAMES.find((g) => g.id === pick);
  const notice = (
    <>
      {status !== "open" && <p role="status" className="shrink-0 rounded-2xl bg-amber/20 p-2 text-center font-bold text-amber">{t.reconnecting}</p>}
      {error && <p role="alert" className="shrink-0 rounded-2xl bg-pink/20 p-3 text-pink">{error}</p>}
    </>
  );
  const footer = "shrink-0 border-t border-card bg-ink px-4 pt-3";
  const footerPad = { paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" };
  const cta = "btn-lime !min-h-14 w-full text-[1.3125rem] shadow-[0_4px_0_#7FA600]";

  if (step === "theme") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-4">
          <BackButton onClick={() => setStep("games")} />
          <h1 className="font-display text-[1.625rem] font-extrabold leading-[1.1]">{isWho ? tw.chooseMode : isBlind ? tb.chooseTheme : "Quiz : choisis un thème"}</h1>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-2 px-4">{notice}{isWho ? <WhoSetup o={who} full players={groupSize} /> : isBlind ? <BlindSetup o={blind} full /> : <QuizSetup o={quiz} full />}</div>
        <footer className={footer} style={footerPad}>
          {isBlind && <p className="mb-2 text-center text-sm text-soft">{tb.startsOnValidate}</p>}
          <button type="button" disabled={launching || (isWho && groupSize < 3)} aria-busy={launching} onClick={() => launch(isWho ? "whoismost" : isBlind ? "blindtest" : "quiz")} className={cta}>{launching ? t.launching : isWho ? `${tw.launch} ›` : <>Sélectionner {isBlind ? blindThemeLabel(blind.themeId) : themeLabel(quiz.themeId)}</>}</button>
        </footer>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-4">
        <BackButton onClick={() => setStep("lobby")} />
        <h1 className="font-display text-[1.75rem] font-extrabold leading-[1.1]">Choisis le jeu</h1>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-3">
        {notice}
        <div role="radiogroup" aria-label="Jeu" className="-mx-1.5 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden p-1.5">
          {GAMES.map((g) => {
            const ok = view.games.includes(g.id), on = pick === g.id;
            return (
              <button key={g.id} type="button" role="radio" aria-checked={on} aria-disabled={!ok} onClick={() => ok && setPick(g.id)}
                className={`flex max-h-[9.375rem] min-h-[4.5rem] flex-1 items-center gap-4 rounded-[28px] px-5 text-left ${on ? "ring-[5px] ring-lime" : ""}`}
                style={{ background: g.bg, color: g.fg }}>
                <span aria-hidden className="grid h-[3.25rem] w-[3.25rem] shrink-0 place-items-center rounded-full" style={{ background: g.chip }}>
                  <svg viewBox="0 0 24 24" width="26" height="26" {...stroke} strokeWidth={2.4} aria-hidden><path d={g.icon} /></svg>
                </span>
                <span className="grid min-w-0 gap-0.5">
                  <span className="font-display text-[1.1875rem] font-extrabold leading-[1.1]">{g.name}{ok ? "" : <span className="sr-only"> (bientôt disponible)</span>}</span>
                  <span className="text-sm leading-tight opacity-90">{g.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <footer className={footer} style={footerPad}>
        {pick === "quiz" || isBlind || isWho
          ? <button type="button" onClick={() => setStep("theme")} className={cta}>Sélectionner {isWho ? tw.gameName : isBlind ? tb.gameName : "Quiz"}</button>
          : <button type="button" disabled={!pick || launching || ((isUyw && (groupSize < 3 || groupSize > 10)) || (isUc && (groupSize < 3 || groupSize > 12)))} aria-busy={launching} onClick={() => launch(pick)} className={cta}>{launching ? t.launching : selected ? `Lancer ${selected.name} ›` : "Choisis un jeu"}</button>}
      </footer>
    </div>
  );
}
