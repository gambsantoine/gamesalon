import { useEffect, useRef, useState, type ReactNode } from "react";
import { REACTIONS, type PlayerInfo, type RoomView } from "@canape/core";
import { THEMES } from "@canape/game-quiz";
import { BLIND_THEMES } from "@canape/game-blindtest/meta";
import { Avatar } from "./avatar";
import { FinalRanking, resultRows } from "./ds/results";
import { werewolfEnd } from "./ww/end";
import { UndercoverResults } from "./pages/UndercoverView";
import { conn } from "./net";
import { HostBtn, hostCmd } from "./ds/host";
import { Button } from "./ds";
import { GAMES, GameCard, Games, Hint, Wizard } from "./ds/form";
import { Recap } from "./ds/pick";
import { StageRoom, gameLabel, useChoosing, useDraftSync, useOpenCategory } from "./display";
import { ConfirmModal, useDialog } from "./Modal";
import { useLayout } from "./ds";
import { Icon, IconButton } from "./ds/shell";
import { QuizSetup, tq, useQuizOptions, type QuizViewData } from "./pages/QuizView";
import { WhoHostControls, WhoSetup, useWhoOptions } from "./pages/WhoIsMostView";
import { UywHostControls } from "./pages/UywView";
import { UndercoverHostControls } from "./pages/UndercoverView";
import { WerewolfHostControls } from "./pages/WerewolfView";
import { BlindHostControls, BlindSetup, blindThemeCount, blindThemeLabel, useBlindOptions } from "./pages/BlindTestView";
import { t, tb, tw } from "./i18n";
import { WW_STEP_VIEW, WwCards, WwCardsTools, WwRecap, WwSettings, WwTotal, wwCardsNote, wwDev, wwFlat, useWwOptions } from "./ds/ww-pick";
import { checkPick } from "./ww/pick-logic";
import { twp } from "./ww/pick-text";

export { gameLabel };
const fmt = (s: string, game: string) => s.replace("{game}", gameLabel(game));

/** Texte d'état partagé par la TV et les téléphones : où en est la room ? */
export function phaseText(view: RoomView, isHost: boolean): string {
  switch (view.phase) {
    case "lobby":
      if (!view.selectedGame) return isHost ? "Tu choisis le jeu" : t.waitingForChoice;
      return fmt(t.chosenWaiting, view.selectedGame);
    case "playing": return fmt(t.inGame, view.game?.id ?? view.selectedGame ?? "");
    case "results": return t.resultsWaiting;
    default: return "";
  }
}

export function PhaseBanner({ view, text }: { view: RoomView; text?: string | null }) {
  return (
    <div role="status" aria-live="polite" className="sh-phase">
      <span className="ds-chip-room">{t.roomLabel} {view.code}</span>
      <span className="sh-mode">{t.modeLabels[view.mode]}</span>
      <span className="ds-t-body" style={{ minWidth: 0 }}>{text ?? phaseText(view, view.you.role === "host")}</span>
    </div>
  );
}

/** Fin de partie : points de la partie (locaux) et score global de la room. Podium + classement. */
/** `hideRanking` : téléphone avec une TV ou un animateur (le classement est sur le grand écran). */
export function Results({ view, hideRanking }: { view: RoomView; hideRanking?: boolean }) {
  // « Qui est le plus… ? » ne compte pas de points : pas de classement à zéro.
  if (view.game?.id === "whoismost") return <p className="ds-t-title ds-display" style={{ margin: 0, textAlign: "center" }}>Partie terminée</p>;
  if (view.game?.id === "undercover") return <UndercoverResults view={view} />;
  const qv = view.game?.view as QuizViewData | undefined;
  const end = werewolfEnd(view);
  return <FinalRanking rows={resultRows(view, qv?.rights, qv?.total).map((r) => ({ ...r, tag: end?.tags[r.id] }))} headline={end?.headline} hideRanking={hideRanking} />;
}

/** Réactions flottantes affichées sur l'écran principal (TV ou écran unique). */
export function EmojiLayer({ players }: { players: PlayerInfo[] }) {
  const [items, setItems] = useState<{ id: string; playerId: string; emoji: string; x: number }[]>([]);
  useEffect(() => {
    const timeouts = new Set<ReturnType<typeof setTimeout>>();
    const off = conn.onEmoji((e) => {
      const item = { ...e, x: 5 + Math.random() * 85 };
      setItems((l) => [...l.slice(-30), item]);
      const id = setTimeout(() => { timeouts.delete(id); setItems((l) => l.filter((i) => i.id !== item.id)); }, 3000);
      timeouts.add(id);
    });
    return () => { off(); timeouts.forEach(clearTimeout); };
  }, []);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {items.map((i) => {
        const p = players.find((x) => x.playerId === i.playerId);
        return (
          <div key={i.id} className="emoji-float absolute bottom-0 flex flex-col items-center" style={{ left: `${i.x}%` }}>
            <span className="text-[clamp(3rem,9vmin,7rem)]">{i.emoji}</span>
            {p && <span className="flex items-center gap-1 rounded-full bg-ink/80 px-2 py-0.5 text-sm font-bold"><Avatar seed={p.avatar} size={18} />{p.pseudo}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Bouton « Réactions » : ouvre une bulle d'emojis (vers le haut depuis la barre du bas, `down` depuis un en-tête). */
export function ReactionsMenu({ down }: { down?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); ref.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <span ref={ref} className="sh-anchor">
      <IconButton label={t.reactions} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true">
        <Icon><circle cx="12" cy="12" r="9" /><path d="M8 14c1 2 3 3 4 3s3-1 4-3" /><path d="M9 9.5h.01M15 9.5h.01" /></Icon>
      </IconButton>
      {open && (
        <div role="group" aria-label={t.reactions} className="sh-pop sh-emojis" data-up={!down}>
          {REACTIONS.map((e) => <button key={e} type="button" aria-label={`${t.react} ${e}`} onClick={() => { conn.send({ t: "emoji", emoji: e }); setOpen(false); }}>{e}</button>)}
        </div>
      )}
    </span>
  );
}

/** Assistant de l'hôte (fenêtre sur grand écran, plein écran sur téléphone) : jeu → thème / playlist / mode → récapitulatif (quiz, blind test). */
function WideWizard({ view, quiz, onClose }: { view: RoomView; quiz: ReturnType<typeof useQuizOptions>; onClose: () => void }) {
  const dev = wwDev(view);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(dev?.step ?? 1);
  const [pick, setPick] = useState(view.selectedGame ? view.selectedGame : "quiz");
  const box = useDialog<HTMLElement>(onClose);
  const blind = useBlindOptions();
  const who = useWhoOptions();
  const isWw = pick === "werewolf";
  const wwo = useWwOptions(view.players.length + (view.mode === "host" ? 1 : 0), dev?.o);
  const isBlind = pick === "blindtest", isWho = pick === "whoismost", isUyw = pick === "uyw", isQuiz = pick === "quiz";
  const groupSize = view.players.length + (view.mode === "host" ? 1 : 0); // dans ces jeux, l'hôte joue aussi
  const skipClear = useChoosing(step === 1 ? "game" : isWw ? (step === 2 ? "theme" : "settings") : step === 3 || isWho ? "settings" : "theme", isBlind ? `bt:${blind.themeId}` : quiz.themeId); // l'écran principal suit l'assistant
  useDraftSync(pick, isWw ? wwFlat(wwo.o, WW_STEP_VIEW[Math.max(0, step - 2)]!) : isQuiz ? quiz.options : isBlind ? blind.options : isWho ? who.options : {});
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(); return; } // pas sur « Fermer » à l'ouverture
    box.current?.querySelector<HTMLElement>("#wiz-title")?.focus();
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const launch = () => {
    skipClear.current = true; // le noyau remet `choosing` à zéro au lancement
    conn.send({ t: "host.select", game: pick });
    conn.send({ t: "host.start", game: pick, options: isWw ? wwo.o : isQuiz ? quiz.options : isBlind ? blind.options : isWho ? who.options : { rounds: 3 } });
    onClose();
  };
  const theme = THEMES.find((th) => th.id === quiz.themeId);
  const themeName = isBlind ? blindThemeLabel(blind.themeId) : theme?.name ?? tq.allThemes;
  const themeCount = isBlind ? blindThemeCount(blind.themeId) : theme ? theme.questions.length : THEMES.reduce((n, th) => n + th.questions.length, 0);
  const themeEmoji = isBlind ? (BLIND_THEMES.find((th) => th.id === blind.themeId)?.emoji ?? "🎲") : theme?.emoji ?? "🎲";
  const unit = isBlind ? "morceau" : "question";
  const steps = isWw ? twp.steps : isQuiz ? ["Jeu", "Thème", "Réglages"] : isBlind ? ["Jeu", "Playlist"] : isWho ? ["Jeu", "Mode"] : ["Jeu"];
  const wwCheck = checkPick(wwo.o.composition, groupSize);
  const lobbyBlocked = (isWw && groupSize < 5) || (isUyw && (groupSize < 3 || groupSize > 10)) || (pick === "undercover" && (groupSize < 3 || groupSize > 12));
  const title = isWw && step > 1 ? [twp.cardsTitle, twp.settingsTitle, twp.recapTitle][step - 2]! : step === 1 ? "Choisis un jeu" : step === 3 ? (isBlind ? tb.settings : "Quiz : réglages") : isWho ? tw.chooseMode : isBlind ? "Blind test : choisis une playlist" : "Quiz : choisis un thème";
  const [category, setCategory] = useOpenCategory(); // « Retour » dans une catégorie de thèmes : retour à la liste des catégories
  const wwNext = step === 4
    ? <Button className="ww-launch" onClick={launch}>{twp.launch}</Button>
    : <Button disabled={step === 1 ? lobbyBlocked : step === 2 && !wwCheck.ok} onClick={() => setStep((step + 1) as 2 | 3 | 4)}>{[twp.next.cards, twp.next.settings, twp.next.recap][step - 1]}</Button>;
  const next = isWw ? wwNext : step === 1
    ? <Button disabled={!pick || lobbyBlocked} onClick={() => (isQuiz || isBlind || isWho ? setStep(2) : launch())}>{isQuiz || isBlind || isWho ? `Sélectionner ${gameLabel(pick)}` : `Lancer ${gameLabel(pick)} ›`}</Button>
    : step === 2
      ? <Button disabled={isWho && groupSize < 3} onClick={() => (isBlind || isWho ? launch() : setStep(3))}>{isBlind ? `${tb.launch} ›` : isWho ? `${tw.launch} ›` : `Sélectionner ${themeName} ›`}</Button>
      : <Button onClick={launch}>{isBlind ? `${tb.launch} ›` : "Lancer le quiz ›"}</Button>;
  return (
    <Wizard boxRef={box} steps={steps} now={step - 1} title={title} onClose={onClose} onBack={step === 1 ? onClose : step === 2 && category && !isWho ? () => setCategory(null) : () => setStep((step - 1) as 1 | 2 | 3)} next={next}
      skin={isWw && step >= 2 ? "ww" : undefined} aside={isWw && step === 2 ? <><WwCardsTools o={wwo.o} set={wwo.set} n={groupSize} /><WwTotal c={wwCheck} n={groupSize} /></> : undefined}
      note={isWw ? (step === 1 ? (groupSize < 5 ? twp.tooFew(groupSize) : twp.playersIn(groupSize)) : step === 2 ? wwCardsNote(wwCheck, groupSize) : step === 3 ? twp.settingsNote : twp.recapNote) : undefined}>
      {step === 1 && <Games>{GAMES.filter((g) => view.games.includes(g.id)).map((g) => <GameCard key={g.id} g={g} on={pick === g.id} onPick={() => setPick(g.id)} />)}</Games>}
      {step === 1 && isWw && <Hint>{twp.gameNote}</Hint>}
      {isWw && step === 2 && <WwCards o={wwo.o} set={wwo.set} n={groupSize} edit />}
      {isWw && step === 3 && <WwSettings o={wwo.o} set={wwo.set} />}
      {isWw && step === 4 && <WwRecap o={wwo.o} n={groupSize} players={view.players} />}
      {!isWw && step === 2 && (isWho ? <WhoSetup o={who} players={groupSize} /> : isBlind ? <BlindSetup o={blind} /> : <QuizSetup o={quiz} />)}
      {!isWw && step === 3 && (
        <>
          <Recap emoji={themeEmoji} label={tq.theme} name={`${themeName} · ${themeCount} ${unit}${themeCount > 1 ? "s" : ""}`} />
          <Hint>{isBlind ? tb.settingsNote : "Chaque question s’affiche 5 s seule, puis les options apparaissent et le chrono démarre."}</Hint>
        </>
      )}
    </Wizard>
  );
}

/** Boutons de l'animateur pendant le quiz sur grand écran (HostLecture / HostQuestion / HostReveal). */
function HostQuizControls({ view, wide }: { view: RoomView; wide?: boolean }) {
  const g = view.game?.view as QuizViewData | undefined;
  if (!g || g.phase === "done") return null;
  if (g.phase === "summary") return <HostBtn wide={wide} variant="ghost" onClick={hostCmd("skip")}>{t.skipResults}</HostBtn>;
  if (g.phase === "intro") return <HostBtn wide={wide} onClick={hostCmd("skip")}>{tq.showOptions} ›</HostBtn>;
  if (g.phase === "question") return <HostBtn wide={wide} variant="ghost" onClick={hostCmd("skip")}>{t.skipTimer}</HostBtn>;
  return <HostBtn wide={wide} onClick={hostCmd("next")}>{g.index + 1 >= g.total ? t.seeResults : t.next} ›</HostBtn>;
}

/** Menu « … » de la barre du bas (en partie et aux résultats) : exclure un joueur, avec confirmation. */
function MoreMenu({ view }: { view: RoomView }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<PlayerInfo | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const others = view.players.filter((p) => p.playerId !== view.you.playerId);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); ref.current?.querySelector("button")?.focus(); } };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  if (others.length === 0) return null;
  return (
    <span ref={ref} className="sh-anchor">
      <IconButton label="Plus d’actions" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true">
        <Icon fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></Icon>
      </IconButton>
      {open && (
        <div role="group" aria-label={t.kickTitle} className="sh-pop sh-kick" data-up="true">
          <p className="sh-pop-title ds-t-small">{t.kickTitle}</p>
          {others.map((p) => (
            <button key={p.playerId} type="button" className="sh-pop-row ds-t-body" onClick={() => { setOpen(false); setTarget(p); }} aria-label={`${t.kick} ${p.pseudo}`}>
              <Avatar seed={p.avatar} size={36} /><span>{p.pseudo}</span><span aria-hidden style={{ color: "var(--ds-pink-soft)" }}>{t.kick}</span>
            </button>
          ))}
        </div>
      )}
      {target && (
        <ConfirmModal title={t.kickTitle} confirmLabel={`${t.kick} ${target.pseudo}`} cancelLabel={t.cancel} danger
          onCancel={() => setTarget(null)} onConfirm={() => { conn.send({ t: "host.kick", playerId: target.playerId }); setTarget(null); }}>
          <p style={{ margin: 0 }}>{t.kickText.replace("{name}", target.pseudo)}</p>
        </ConfirmModal>
      )}
    </span>
  );
}

/** Outil de test (SALON_DEV_TOOLS) : ajoute des joueurs fictifs qui jouent seuls ; absent en production. */
function BotsButton() {
  const [ok, setOk] = useState(false);
  useEffect(() => { fetch("/api/dev/enabled").then((r) => r.json()).then((j: { enabled?: boolean }) => setOk(j.enabled === true), () => {}); }, []);
  return ok ? <>{[4, 12].map((n) => <Button key={n} variant="ghost" onClick={() => conn.send({ t: "dev.bots", n })}>+ {n} bots</Button>)}</> : null;
}

/**
 * Contrôles de l'hôte. `wide` = barre du bas du grand écran (icônes d'abord, puis actions) ; sinon téléphone, après la partie :
 * rejouer / retour au lobby (choix du jeu et lancement : lobby de l'hôte, exclusion : pastilles du lobby).
 */
export function AdminPanel({ view, wide }: { view: RoomView; wide?: boolean }) {
  const game = view.selectedGame;
  const quiz = useQuizOptions();
  const blind = useBlindOptions();
  const [wizard, setWizard] = useState(() => !!wwDev(view));
  const lobby = () => conn.send({ t: "host.lobby" });
  const undercover = view.game?.id === "undercover";
  const replay = <Button wide={!wide} onClick={() => conn.send({ t: "host.start", game: "undercover" })}>{t.replay}</Button>;
  const toLobby = <Button wide={!wide} variant={undercover ? "ghost" : "lime"} onClick={lobby}>{t.backToLobby}</Button>;
  if (!wide) {
    return view.phase === "results" ? <div className="sh-stack">{undercover && replay}{toLobby}</div> : null;
  }
  // `display: contents` : les boutons se rangent directement dans la barre du bas.
  return (
    <div style={{ display: "contents" }}>
      {view.phase === "lobby" && (
        <>
          {view.mode === "host" && <ReactionsMenu />}
          <BotsButton />
          <Button onClick={() => setWizard(true)}>{game ? "Changer de jeu" : "Choisir un jeu"} ›</Button>
          {wizard && <WideWizard view={view} quiz={quiz} onClose={() => setWizard(false)} />}
        </>
      )}
      {view.phase !== "lobby" && <MoreMenu view={view} />}
      {view.phase === "playing" && (
        <IconButton label={t.backToLobby} onClick={lobby}><Icon><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /></Icon></IconButton>
      )}
      {view.phase === "playing" && view.game?.id === "quiz" && <HostQuizControls view={view} wide />}
      {view.phase === "playing" && view.game?.id === "blindtest" && <BlindHostControls view={view} wide />}
      {view.phase === "playing" && view.game?.id === "whoismost" && <WhoHostControls view={view} wide />}
      {view.phase === "playing" && view.game?.id === "uyw" && <UywHostControls view={view} wide />}
      {view.phase === "playing" && undercover && <UndercoverHostControls view={view} wide />}
      {view.phase === "playing" && view.game?.id === "werewolf" && <WerewolfHostControls view={view} wide />}
      {view.phase === "results" && undercover && replay}
      {view.phase === "results" && toLobby}
    </div>
  );
}

/** Grand écran (TV, PC, tablette) ou téléphone : une seule décision, `useLayout` (jamais le mode de la room). */
export const useWide = () => useLayout() === "wide";

/**
 * Affichage principal plein écran : TV, écran de l'animateur (mode host) ou écran de chacun en distanciel.
 * `corners` = icônes d'angle (verrou, quitter), `children` = contrôles de la barre du bas.
 */
/** Bannière du grand écran : l'hôte ne répond plus, la room va être fermée (compte à rebours). */
const HOST_WARN_S = 15;
function HostAwayBanner({ closeAt }: { closeAt: number }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(id); }, []);
  const left = Math.max(0, Math.ceil((closeAt - conn.serverNow()) / 1000));
  if (left > HOST_WARN_S) return null; // l'avertissement n'apparaît que sur les dernières secondes
  return <div className="host-away" role="alert">{t.hostAway.replace("{n}", String(left))}</div>;
}

export function DisplayRoom({ view, status, corners, children }: { view: RoomView; status: string; corners?: ReactNode; children?: ReactNode }) {
  return (<>{view.hostCloseAt && view.you.role !== "host" && <HostAwayBanner closeAt={view.hostCloseAt} />}<EmojiLayer players={view.players} /><StageRoom view={view} status={status} corners={corners}>{children}</StageRoom></>);
}
