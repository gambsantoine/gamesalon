import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import type { PlayerInfo, RoomView } from "@canape/core";
import { Avatar, type Profile } from "../avatar";
import { conn, useLostText } from "../net";
import { t, tb, tw } from "../i18n";
import { ConfirmModal } from "../Modal";
import { PlayerTiles } from "../ds/lobby";
import { QuizSetup, themeLabel, useQuizOptions } from "./QuizView";
import { BlindSetup, blindThemeLabel, useBlindOptions } from "./BlindTestView";
import { WhoSetup, useWhoOptions } from "./WhoIsMostView";
import { useChoosing, useDraftSync, useOpenCategory } from "../display";
import { Button } from "../ds";
import { Alert, GAMES, GameCard, Games, Hint, Wizard } from "../ds/form";
import { FullscreenButton } from "../Install";
import { WW_STEP_VIEW, WwCards, WwCardsTools, WwRecap, WwSettings, WwTotal, useWwOptions, wwCardsNote, wwDev, wwFlat } from "../ds/ww-pick";
import { checkPick } from "../ww/pick-logic";
import { twp } from "../ww/pick-text";

/** Écrans de l'hôte sur son téléphone en mode salon : lobby (TelHote), choix du jeu (TelChoixJeu), thème du quiz (TelChoixQuiz). */

const joinUrl = (code: string) => `${location.origin}/play/${code}`;
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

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

/** En-tête du téléphone (maquettes Tel*) : « Canapé Club » et pastille du profil verrouillé (on ne change pas de profil dans une room). */
export function PhoneNav({ profile, onEdit }: { profile: Profile; onEdit?: () => void }) {
  return (
    <header className="shrink-0">
      <nav aria-label="Navigation principale" className="flex items-center justify-between gap-2 px-4 py-3">
        <span className="shrink-0 font-display text-xl font-extrabold">{t.appName}</span>
        <span className="flex min-w-0 items-center gap-1">
        <FullscreenButton />
        {onEdit ? (
          <button type="button" onClick={onEdit} aria-label={`${t.editProfile} (${profile.pseudo})`} title={t.editProfile} className="flex min-h-11 min-w-0 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-3.5 text-sm font-bold active:scale-95">
            <Avatar seed={profile.avatar} size={32} /> <span className="min-w-0 max-w-[9rem] leading-tight [overflow-wrap:anywhere]">{profile.pseudo}</span>
            <svg viewBox="0 0 24 24" width="14" height="14" {...stroke} strokeWidth={2.4} className="shrink-0 text-soft" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
          </button>
        ) : (
        <span className="flex min-h-11 min-w-0 items-center gap-2 rounded-full bg-panel py-1 pl-1 pr-3.5 text-sm font-bold">
          <Avatar seed={profile.avatar} size={32} /> <span className="min-w-0 max-w-[9rem] leading-tight [overflow-wrap:anywhere]">{profile.pseudo}</span>
          <svg viewBox="0 0 24 24" width="14" height="14" {...stroke} strokeWidth={2.4} className="shrink-0 text-soft" role="img" aria-label="Profil verrouillé dans la room"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        </span>
        )}
        </span>
      </nav>
    </header>
  );
}

/** Joueurs du lobby sur téléphone : 2 colonnes, la liste défile seule. */
export function PhoneLobbyGrid({ players }: { players: PlayerInfo[]; hostId: string | null }) {
  return <PlayerTiles players={players} />;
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
    if (navigator.share) { try { await navigator.share({ title: "Canapé Club", url }); return; } catch { /* annulé */ } }
    void copy();
  };
  const others = view.players.filter((p) => p.playerId !== view.you.playerId);
  const online = status === "open";
  return (
    <>
      <section aria-label="Code de la room" className="grid shrink-0 gap-3.5 rounded-[32px] bg-panel px-5 py-[1.125rem]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-soft">Code de la room</span>
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1 text-sm font-bold">
            <span aria-hidden className={`h-2 w-2 rounded-full ${online ? "bg-[#3DFFB4]" : "bg-amber"}`} />{online ? "Connecté" : "Reconnexion…"}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span aria-label={`Code ${view.code.split("").join(" ")}`} className="font-display text-[clamp(2.5rem,13vw,3.25rem)] font-extrabold leading-none tracking-[.06em] text-lime">{view.code}</span>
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

      <section aria-labelledby="hl-players" className="grid shrink-0 content-start gap-2.5">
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
                <span className="flex min-w-0 items-center gap-1.5 text-base font-extrabold"><span className="[overflow-wrap:anywhere]">{p.pseudo}</span></span>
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
export function HostLobbyActions({ view, onPickGame, onClose, children }: { view: RoomView; onPickGame: () => void; onClose: () => void; children?: React.ReactNode }) {
  return (
    <div className="grid gap-3 pb-1">
      <Button wide className="pk-cta" onClick={onPickGame}>Choisir un jeu ›</Button>
      <div className="flex gap-2.5">
        <Button variant="ghost" className="flex-1" aria-pressed={view.locked} style={view.locked ? { borderColor: "var(--ds-lime)" } : undefined} onClick={() => conn.send({ t: "host.lock", locked: !view.locked })}>
          <svg viewBox="0 0 24 24" width="20" height="20" {...stroke} aria-hidden><rect x="5" y="11" width="14" height="9" rx="2" />{view.locked ? <path d="M8 11V8a4 4 0 0 1 8 0v3" /> : <path d="M8 11V8a4 4 0 0 1 7.5-2" />}</svg>{view.locked ? t.unlock : t.lock}
        </Button>
        <Button variant="danger" className="flex-1" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="20" height="20" {...stroke} aria-hidden><path d="M12 3v8M6.5 6.5a8 8 0 1 0 11 0" /></svg>Clôturer
        </Button>
        {children}
      </div>
    </div>
  );
}

// ---- Choix du jeu / du thème (plein écran téléphone) -------------------------------------------------------------
export type HostStep = "lobby" | "games" | "theme";

/** Assistant de l'hôte sur son téléphone : choix du jeu puis, selon le jeu, du thème / de la playlist / du mode. Lance la partie. */
export function HostPicker({ view, step, setStep, error, status }: { view: RoomView; step: "games" | "theme"; setStep: (s: HostStep) => void; error?: string; status: string }) {
  const lost = useLostText(t);
  const quiz = useQuizOptions();
  const blind = useBlindOptions();
  const who = useWhoOptions();
  const groupSize = view.players.length + (view.mode === "host" ? 1 : 0); // dans ces jeux, l'hôte joue aussi
  const [pick, setPick] = useState(view.selectedGame && view.games.includes(view.selectedGame) ? view.selectedGame : GAMES.find((g) => view.games.includes(g.id))?.id ?? "");
  const isBlind = pick === "blindtest", isWho = pick === "whoismost", isUyw = pick === "uyw", isUc = pick === "undercover", isWw = pick === "werewolf";
  const dev = wwDev(view);
  const [category, setCategory] = useOpenCategory(); // catégorie de thèmes ouverte : « Retour » revient à la liste des catégories
  const [wwStep, setWwStep] = useState<2 | 3 | 4>(dev && dev.step > 1 ? (dev.step as 2 | 3 | 4) : 2); // Loup-Garou : cartes → réglages → lancement (dans l'étape « theme »)
  const wwo = useWwOptions(groupSize, dev?.o);
  const wwCheck = checkPick(wwo.o.composition, groupSize);
  useChoosing(step === "theme" ? (isWw ? (wwStep === 2 ? "theme" : "settings") : isWho ? "settings" : "theme") : "game", isBlind ? `bt:${blind.themeId}` : quiz.themeId); // l'écran principal affiche « L'hôte choisit… »
  useDraftSync(pick, isWw ? wwFlat(wwo.o, WW_STEP_VIEW[wwStep - 2]!) : pick === "quiz" ? quiz.options : isBlind ? blind.options : isWho ? who.options : {});
  const [launching, setLaunching] = useState(false);
  useEffect(() => { if (!launching) return; const id = setTimeout(() => setLaunching(false), 4000); return () => clearTimeout(id); }, [launching]); // erreur serveur : on rouvre le bouton
  const launch = (game: string) => {
    if (launching) return; // anti double-appui
    setLaunching(true);
    conn.send({ t: "host.select", game });
    conn.send({ t: "host.start", game, options: game === "werewolf" ? wwo.o : game === "quiz" ? quiz.options : game === "blindtest" ? blind.options : game === "whoismost" ? who.options : { rounds: 3 } });
  };
  const selected = GAMES.find((g) => g.id === pick);
  const steps = isWw ? twp.steps : isWho ? ["Jeu", "Mode"] : isBlind ? ["Jeu", "Playlist"] : pick === "quiz" ? ["Jeu", "Thème"] : ["Jeu"];
  const notice = (
    <>
      {status !== "open" && <Alert kind="warn">{lost}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
    </>
  );
  if (step === "theme" && isWw) {
    const last = wwStep === 4;
    return (
      <Wizard inline skin="ww" steps={steps} now={wwStep - 1} title={[twp.cardsTitle, twp.settingsTitle, twp.recapTitle][wwStep - 2]!} onBack={() => (wwStep === 2 ? setStep("games") : setWwStep((wwStep - 1) as 2 | 3))}
        aside={wwStep === 2 ? <><WwTotal c={wwCheck} n={groupSize} /><WwCardsTools o={wwo.o} set={wwo.set} n={groupSize} /></> : undefined}
        note={wwStep === 2 ? wwCardsNote(wwCheck, groupSize) : wwStep === 3 ? twp.settingsNote : twp.recapNote}
        next={<Button className={last ? "ww-launch" : undefined} disabled={launching || (wwStep === 2 && !wwCheck.ok)} aria-busy={launching} onClick={() => (last ? launch("werewolf") : setWwStep((wwStep + 1) as 3 | 4))}>{launching ? t.launching : last ? twp.launch : "Suivant ›"}</Button>}>
        {notice}
        {wwStep === 2 && <WwCards o={wwo.o} set={wwo.set} n={groupSize} edit />}
        {wwStep === 3 && <WwSettings o={wwo.o} set={wwo.set} />}
        {wwStep === 4 && <WwRecap o={wwo.o} n={groupSize} players={view.players} />}
      </Wizard>
    );
  }
  if (step === "theme") {
    return (
      <Wizard inline steps={steps} now={1} title={isWho ? tw.chooseMode : isBlind ? tb.chooseTheme : "Quiz : choisis un thème"} onBack={category && !isWho ? () => setCategory(null) : () => setStep("games")}
        next={<Button disabled={launching || (isWho && groupSize < 3)} aria-busy={launching} onClick={() => launch(isWho ? "whoismost" : isBlind ? "blindtest" : "quiz")}>{launching ? t.launching : "Lancer ›"}</Button>}>
        {notice}
        {isWho ? <WhoSetup o={who} full players={groupSize} /> : isBlind ? <BlindSetup o={blind} /> : <QuizSetup o={quiz} />}
        {isBlind && <Hint>{tb.startsOnValidate}</Hint>}
      </Wizard>
    );
  }
  return (
    <Wizard inline steps={steps} now={0} title="Choisis le jeu" onBack={() => setStep("lobby")}
      note={isWw ? (groupSize < 5 ? twp.tooFew(groupSize) : twp.playersIn(groupSize)) : undefined}
      next={isWw ? <Button disabled={groupSize < 5} onClick={() => { setWwStep(2); setStep("theme"); }}>Suivant ›</Button> : pick === "quiz" || isBlind || isWho
        ? <Button onClick={() => setStep("theme")}>Suivant ›</Button>
        : <Button disabled={!pick || launching || ((isUyw && (groupSize < 3 || groupSize > 10)) || (isUc && (groupSize < 3 || groupSize > 12)))} aria-busy={launching} onClick={() => launch(pick)}>{launching ? t.launching : selected ? "Lancer ›" : "Choisis un jeu"}</Button>}>
      {notice}
      <Games>{GAMES.map((g) => <GameCard key={g.id} g={g} on={pick === g.id} ok={view.games.includes(g.id)} onPick={() => setPick(g.id)} />)}</Games>
    </Wizard>
  );
}
