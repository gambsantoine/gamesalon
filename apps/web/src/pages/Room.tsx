import { useEffect, useRef, useState } from "react";
import { conn, device, store, useNet } from "../net";
import { GameView } from "./GameView";
import { Avatar, loadProfile, ProfileForm, saveProfile, type Profile } from "../avatar";
import { NavBar } from "../NavBar";
import { AdminPanel, DisplayRoom, PhaseBanner, ReactionsMenu, Results, useWide } from "../room-ui";
import { ConfirmModal } from "../Modal";
import { navigate } from "../main";
import { t, tb } from "../i18n";
import { useWakeLock } from "../wakelock";
import { FullscreenButton } from "../Install";
import type { QuizViewData } from "./QuizView";
import type { BlindViewData } from "./BlindTestView";
import { UywHostControls } from "./UywView";
import { UndercoverHostControls } from "./UndercoverView";
import { SuggestBox, WhoHostControls } from "./WhoIsMostView";
import { HostLobbyActions, HostLobbyBody, HostPicker, PhoneLobbyGrid, PhoneNav, type HostStep } from "./PhoneHost";

/** /room/ID : la room en cours. Un appareil n'a qu'une room active ; l'adresse porte le roomId, jamais le code (ROOM-16). */
export function Room({ id }: { id?: string }) {
  const { view, error, status } = useNet();
  const [profile, setProfile] = useState<Profile | null>(loadProfile());
  const [confirmClose, setConfirmClose] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [editing, setEditing] = useState(false);
  const [hostStep, setHostStep] = useState<HostStep>("lobby");
  const [slot, setSlot] = useState<HTMLElement | null>(null); // emplacement du chrono dans l'en-tête de jeu du téléphone
  const wide = useWide(); // le format d'affichage dépend de l'appareil (ordinateur/tablette/TV ou téléphone), pas du mode de la room

  // Écran allumé pendant toute la room (réacquis à la reconnexion) ; la page ne défile jamais (cf. .room-lock dans index.css).
  useWakeLock(true, status);
  useEffect(() => {
    document.documentElement.classList.add("room-lock");
    return () => document.documentElement.classList.remove("room-lock");
  }, []);
  useEffect(() => {
    if (!profile) { navigate("/play"); return; }
    if (!conn.getSnapshot().view) conn.start({ t: "resume", ...device() }); // rafraîchissement ou lien direct
  }, []);
  // Dans une room, le bouton « retour » du navigateur est neutralisé : on ne sort que par « Quitter » ou « Clôturer ».
  useEffect(() => {
    const roomPath = location.pathname + location.search; // chemin /room/ID mémorisé au montage
    history.pushState({ room: true }, "", location.href);
    const block = (e: Event) => {
      if (!e.isTrusted || location.pathname.startsWith("/room")) return; // navigate() est non fiable : il passe
      e.stopImmediatePropagation();
      history.pushState({ room: true }, "", roomPath); // pas d'entrée suivante après F5 / lien direct : on restaure l'URL
    };
    window.addEventListener("popstate", block, true);
    return () => window.removeEventListener("popstate", block, true);
  }, []);
  // Le profil affiché est celui du serveur (pseudo refusé = on garde l'ancien) ; mémorisé pour les prochaines rooms.
  useEffect(() => {
    const me = view?.players.find((p) => p.playerId === view.you.playerId);
    if (me && profile && (me.pseudo !== profile.pseudo || me.avatar !== profile.avatar)) { const p = { pseudo: me.pseudo, avatar: me.avatar }; saveProfile(p); setProfile(p); }
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  // La partie a démarré (ou fini) : on quitte le choix du jeu / du thème.
  useEffect(() => { if (view && view.phase !== "lobby") setHostStep("lobby"); }, [view?.phase]);
  // L'appareil est dans une autre room que celle de l'adresse : on le ramène dans la sienne.
  useEffect(() => { if (view && id !== view.roomId) navigate(`/room/${view.roomId}`); }, [view, id]);

  // L'hôte ne répond plus (ou a quitté) : la room est fermée pour tous, on revient à l'entrée avec le message.
  useEffect(() => {
    if (error?.code === "room_closed" || error?.code === "kicked" || error?.code === "room_not_found") { store.remove("hasRoom"); navigate("/play"); }
  }, [error]);

  const leave = () => { conn.send({ t: "leave" }); conn.stop(); store.remove("hasRoom"); navigate("/play"); };
  // L'hôte ne « quitte » pas : il clôture la room pour tous (après confirmation). Les autres quittent seulement.
  const leaveButton = (className: string, icon?: boolean) => view?.you.role === "host" ? (
    <>
      {icon ? (
        <button onClick={() => setConfirmClose(true)} aria-label={t.closeRoom} title={t.closeRoom} className="d-icon">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#FF8FB8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v8" /><path d="M6.6 6.6a8 8 0 1 0 10.8 0" /></svg>
        </button>
      ) : <button onClick={() => setConfirmClose(true)} className={className}>{t.closeRoom}</button>}
      {confirmClose && (
        <ConfirmModal title={t.closeRoomTitle} confirmLabel={t.closeRoomConfirm} cancelLabel={t.cancel} danger
          onConfirm={leave} onCancel={() => setConfirmClose(false)}>
          <p>{t.closeRoomText}</p>
        </ConfirmModal>
      )}
    </>
  ) : icon ? (
    <button onClick={leave} aria-label={t.leaveRoom} title={t.leaveRoom} className="d-icon">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#FF8FB8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 4H5v16h5" /><path d="M16 8l4 4-4 4" /><path d="M20 12H9" /></svg>
    </button>
  ) : <button onClick={leave} className={className}>{t.leaveRoom}</button>;
  const shell = (children: React.ReactNode) => (<><NavBar profile={profile} locked />{children}</>);

  if (!profile) {
    return shell(
      <main className="mx-auto flex max-w-5xl px-4 py-6">
        <ProfileForm initial={profile} submitLabel={t.save} onDone={(p) => { saveProfile(p); setProfile(p); }} />
      </main>,
    );
  }
  if (!view) {
    return shell(
      <main className="mx-auto grid max-w-md gap-4 p-6 text-center text-soft">
        {error?.code === "room_not_found" ? (
          <>
            <p role="alert">{t.roomGone}</p>
            <button onClick={() => navigate("/play")} className="btn-lime px-6 py-3">{t.backToPlay}</button>
          </>
        ) : (
          <>
            <p role="status">{t.reconnecting}</p>
            <OfflineExit />
          </>
        )}
      </main>,
    );
  }

  const isHost = view.you.role === "host";
  const canEdit = view.phase === "lobby" && !!view.you.playerId; // pseudo et avatar : modifiables tant que la partie n'est pas lancée
  const editor = editing && canEdit && <ProfileForm initial={profile} submitLabel={t.save} onCancel={() => setEditing(false)} onDone={(p) => { conn.send({ t: "profile", ...p }); setEditing(false); }} />;
  // Appareil large (ordinateur, tablette) : affichage « grand écran » des maquettes, quel que soit le mode de la room.
  // Hôte : les contrôles d'animation sont dans la barre du bas ; les autres joueurs répondent dans le jeu.
  if (wide) {
    const animator = view.mode === "host" && isHost; // l'écran de l'animateur est l'écran principal : pas de réactions à envoyer
    return (
      <DisplayRoom view={view} status={status}>
        {canEdit && <button type="button" onClick={() => setEditing(true)} aria-label={t.editProfile} title={t.editProfile} className="d-icon" style={{ order: -3 }}><Avatar seed={profile.avatar} size={36} /></button>}
        {isHost ? <AdminPanel view={view} wide /> : <span />}
        {animator ? <span /> : <ReactionsMenu />}
        <span className="corner corner-1">{leaveButton("d-pinkline", view.phase !== "results")}</span>
        {editor}
      </DisplayRoom>
    );
  }
  // Téléphone (quel que soit le mode) : maquettes « Tel* ».
  // Salon (TV) : le téléphone ne montre que les choix ; pleine hauteur (dvh), zones sûres, réactions en bas.
  const playing = view.phase === "playing";
  const hostLobby = isHost && view.phase === "lobby";
  // « Le Grand Vote » choisi ou en cours de choix : chacun peut proposer des questions au lobby.
  const suggestBox = view.phase === "lobby" && !!view.you.playerId && (view.choosing?.game === "whoismost" || view.selectedGame === "whoismost") ? <SuggestBox view={view} /> : null;
  const quizPhase = (view.game?.view as QuizViewData | undefined)?.phase;
  const blindPhase = (view.game?.view as BlindViewData | undefined)?.phase;
  const wrap = (children: React.ReactNode) => (
    <div className="mx-auto flex h-dvh w-full max-w-xl flex-col"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      {children}
    </div>
  );
  // Hôte : choix du jeu puis du thème en plein écran (maquettes TelChoixJeu / TelChoixQuiz).
  if (hostLobby && hostStep !== "lobby") {
    return wrap(<HostPicker view={view} step={hostStep} setStep={setHostStep} error={error?.message} status={status} />);
  }
  return wrap(
    <>
      {!playing && <PhoneNav profile={profile} onEdit={canEdit ? () => setEditing(true) : undefined} />}
      <main className={`flex min-h-0 flex-1 flex-col overflow-x-hidden px-4 ${hostLobby ? "gap-[1.125rem] overflow-y-auto pt-1" : view.phase === "lobby" ? "gap-3.5 overflow-hidden pt-2" : "gap-3 overflow-y-auto pt-2"}`}>
        {playing && (
          <div className="flex min-h-11 shrink-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex shrink-0 overflow-hidden rounded-full leading-none ring-[3px] ring-lime"><Avatar seed={profile.avatar} size={44} /></span>
              <span className="chip-room min-w-0 truncate whitespace-nowrap text-sm" style={{ padding: "6px 12px" }}>{t.roomLabel} {view.code}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <FullscreenButton />
              <span ref={setSlot} className="inline-flex" />
              {isHost && <button type="button" onClick={() => setSheet(true)} aria-label={t.hostOptions} aria-haspopup="dialog" className="grid h-11 w-11 place-items-center rounded-full text-soft hover:bg-card active:bg-card">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
              </button>}
            </div>
          </div>
        )}
        {status !== "open" && <p role="status" className="shrink-0 rounded-2xl bg-amber/20 p-2 text-center font-bold text-amber">{t.reconnecting}</p>}
        {error && <p role="alert" className="shrink-0 rounded-2xl bg-pink/20 p-3 text-pink">{error.message}</p>}
        {hostLobby ? <><HostLobbyBody view={view} status={status} />{suggestBox}</> : (
          <>
            {!playing && <PhaseBanner view={view} />}
            <div className={`flex min-h-0 flex-1 flex-col gap-4 ${playing ? "" : "justify-start"} ${view.phase === "results" ? "!flex-none" : ""}`}>
              {view.phase === "lobby" && <PhoneLobbyGrid players={view.players} hostId={view.hostId} />}
              {playing && slot && <GameView view={view} timerSlot={slot} />}
              {view.phase === "results" && <Results view={view} />}
            </div>
            {suggestBox}
            {isHost && !playing && <AdminPanel view={view} />}
            {!playing && leaveButton("inline-flex min-h-11 shrink-0 items-center self-start text-sm font-bold text-soft underline hover:text-[#F6F3FF]")}
          </>
        )}
      </main>
      {sheet && isHost && playing && (
        <HostSheet quizPhase={view.game?.id === "quiz" ? quizPhase : view.game?.id === "blindtest" ? (blindPhase === "listen" ? "question" : blindPhase) : undefined} blind={view.game?.id === "blindtest"} onClose={() => setSheet(false)}
          controls={view.game?.id === "whoismost" ? <WhoHostControls view={view} /> : view.game?.id === "uyw" ? <UywHostControls view={view} /> : view.game?.id === "undercover" ? <UndercoverHostControls view={view} /> : null}
          onSkip={() => conn.send({ t: "host.cmd", name: "skip" })} onQuit={() => setConfirmQuit(true)} onCloseRoom={() => setConfirmClose(true)} />
      )}
      {confirmClose && (playing || hostLobby) && (
        <ConfirmModal title={t.closeRoomTitle} confirmLabel={t.closeRoomConfirm} cancelLabel={t.cancel} danger onConfirm={leave} onCancel={() => setConfirmClose(false)}>
          <p>{t.closeRoomText}</p>
        </ConfirmModal>
      )}
      {confirmQuit && (
        <ConfirmModal title={t.quitGameTitle} confirmLabel={t.quitGameConfirm} cancelLabel={t.cancel} danger
          onConfirm={() => { conn.send({ t: "host.lobby" }); setConfirmQuit(false); }} onCancel={() => setConfirmQuit(false)}>
          <p>{t.quitGameText}</p>
        </ConfirmModal>
      )}
      {editor}
      <div className="shrink-0 border-t-2 border-card px-4 pt-1.5" style={{ paddingBottom: "max(.5rem, env(safe-area-inset-bottom))" }}>
        {hostLobby && <div className="pb-2 pt-1.5"><HostLobbyActions view={view} onPickGame={() => setHostStep("games")} onClose={() => setConfirmClose(true)} /></div>}
        <ReactionsMenu />
      </div>
    </>,
  );
}

/** Connexion toujours absente après 8 s : on propose de revenir à l'entrée (sinon l'écran reste bloqué). */
function OfflineExit() {
  const [late, setLate] = useState(false);
  useEffect(() => { const id = setTimeout(() => setLate(true), 8000); return () => clearTimeout(id); }, []);
  if (!late) return null;
  return (
    <>
      <p className="text-base">{t.offlineLeave}</p>
      <button onClick={() => navigate("/play")} className="btn-ghost px-6 py-3 text-base">{t.backToPlay}</button>
    </>
  );
}

const sheetIcons = {
  skip: "M5 4l10 8-10 8zM19 5v14",
  back: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  power: "M12 3v8M6.5 6.5a8 8 0 1 0 11 0",
};

/** Options de l'hôte pendant la partie (maquette TelBonneHoteMenu) : feuille du bas, Échap pour fermer, focus rendu au bouton « … ». */
function HostSheet({ quizPhase, blind, controls, onClose, onSkip, onQuit, onCloseRoom }: {
  quizPhase?: QuizViewData["phase"]; blind?: boolean; controls?: React.ReactNode; onClose: () => void; onSkip: () => void; onQuit: () => void; onCloseRoom: () => void;
}) {
  const closeFn = useRef(onClose);
  closeFn.current = onClose;
  const closeRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFn.current();
      if (e.key !== "Tab") return;
      const f = Array.from(boxRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []);
      if (!f.length) return;
      const first = f[0]!, last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, []);
  const skip = quizPhase && quizPhase !== "done" ? (
    quizPhase === "intro" ? (blind ? [tb.skipIntroTitle, tb.skipIntroSub] : [t.skipIntroTitle, t.skipIntroSub])
      : quizPhase === "question" ? [t.skipTimerTitle, t.skipTimerSub]
        : blind ? [tb.skipResultsTitle, tb.skipResultsSub] : [t.skipResultsTitle, t.skipResultsSub]
  ) : null;
  const item = (icon: string, title: string, sub: string, onClick: () => void, danger?: boolean) => (
    <button type="button" onClick={() => { onClose(); onClick(); }}
      className={`flex min-h-16 w-full items-center gap-3.5 rounded-[22px] bg-card px-4 text-left ${danger ? "text-[#FF9C85]" : ""}`}>
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-panel">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
      </span>
      <span className="grid"><span className="text-lg font-extrabold">{title}</span><span className="text-sm font-medium text-soft">{sub}</span></span>
    </button>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-ink/[.72]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="host-sheet-title" className="mx-auto grid max-h-[92dvh] w-full max-w-xl gap-3 overflow-y-auto rounded-t-[36px] bg-panel px-4 pt-3 shadow-[0_-2px_0_#3A2F82]" style={{ paddingBottom: "max(1.75rem, env(safe-area-inset-bottom))" }}>
        <span aria-hidden className="mx-auto h-[0.3125rem] w-11 rounded-full bg-line2" />
        <div className="flex items-center justify-between">
          <h2 id="host-sheet-title" className="font-display text-2xl font-extrabold">{t.hostOptions}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t.close} className="grid h-11 w-11 place-items-center rounded-full bg-card"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
        {/* « Qui est le plus » et « Use Your Words » : leurs propres boutons ; la feuille se ferme après l'action. */}
        {controls && <div className="grid gap-2" onClick={onClose}>{controls}</div>}
        {skip && item(sheetIcons.skip, skip[0]!, skip[1]!, onSkip)}
        {item(sheetIcons.back, t.quitGameTitle.replace(" ?", ""), t.quitGameSub, onQuit)}
        {item(sheetIcons.power, t.closeRoom, t.closeRoomSub, onCloseRoom, true)}
      </section>
    </div>
  );
}
