import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { RoomView } from "@salon/core";
import { THEMES } from "@salon/game-quiz";
import { hueColor } from "./avatar";
import { conn, useNet } from "./net";
import { t, tb, tu, tw } from "./i18n";
import { ThemeGallery } from "./ThemeGallery";
import { QuizAnswers, QuizTimer, SoundToggle, SpeedBoard, quizStatus, tq, type QuizViewData } from "./pages/QuizView";
import { AnsweredStack, QuizImage, QuizMeta, QuizNote, Verdict } from "./ds/quiz";
import { GameView } from "./pages/GameView";
import { useQuizSounds } from "./sound";
/** Reste monté pendant toute la partie (y compris les résultats) : joue les sons du quiz sur l'écran principal. */
function SoundDriver({ view }: { view: RoomView }) { useQuizSounds(view, true); return null; } // le son se débloque avec le bouton de l’en-tête (SoundToggle)
import { WideLobby } from "./ds/lobby";
import { Button, Prompt, Screen, useAutoScroll } from "./ds";
import { GAMES, GameCard, Games, Hint, Recap, Wizard } from "./ds/pick";
import { cornerCount } from "./ds/shell";
import { FinalRanking, resultRows } from "./ds/results";
import { BLIND_THEMES } from "@salon/game-blindtest/meta";
import { blindStatus } from "./pages/BlindTestView";
import { WhoSetup, whoStatus } from "./pages/WhoIsMostView";
import { uywStatus } from "./pages/UywView";
import { undercoverStatus } from "./pages/UndercoverView";

/**
 * Grand écran (TV, Host, Distanciel sur ordinateur/tablette) : mise en page des maquettes exprimée en « u ».
 *  - TV : maquettes 1280×720 → `--u` de index.css (min(vw/1280, vh/720)).
 *  - Host / Distanciel : maquettes 1440×900 → classe `.u-host` (min(vw/1440, vh/900)).
 * L'écran se remplit en entier (flex) : pas de cadre fixe ni de bandes.
 */
export const u = (n: number) => `calc(${n} * var(--u))`;
/** Taille de police en u, avec un plancher lisible quand la fenêtre est petite. */
export const fz = (n: number) => `max(${n <= 20 ? 12 : n <= 30 ? 15 : n <= 50 ? 20 : 26}px, ${u(n)})`;
/** `true` sous un écran TV (maquettes 1280×720), `false` pour Host / Distanciel (maquettes 1440×900). */
export const ScaleCtx = createContext(false);
export const useTv = () => useContext(ScaleCtx);
/** Valeur de `--u` en pixels (pour les calculs d'ajustement), identique à celle de la feuille de style. */
function unitPx(tv: boolean): number {
  // Téléphone : même formule que `--u` dans index.css (clamp(.82px, min(.2564vw, .1185vh), 1.3px)).
  if (innerWidth < 768 || innerHeight <= 420) return Math.min(1.3, Math.max(0.82, Math.min(innerWidth * 0.002564, innerHeight * 0.001185)));
  const s = Math.min(innerWidth / (tv ? 1280 : 1440), innerHeight / (tv ? 720 : 900));
  return Math.max(0.3, tv ? s : Math.min(s, 0.18 + 0.82 * s));
}

/** Noms affichables des jeux ; un jeu inconnu s'affiche par son identifiant. */
const GAME_LABELS: Record<string, string> = { demo: "Démo buzz", quiz: "Quiz", blindtest: "Blind test", whoismost: "Le Grand Vote", uyw: "Use Your Words", undercover: "Undercover" };
export const gameLabel = (id: string) => GAME_LABELS[id] ?? id;

const display: CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };
/** Barre du bas : mode + statut du lobby à gauche, actions de l'hôte / réactions à droite. Le code de room est dans l'en-tête, jamais ici. */
function Bar({ view, left, note, children }: { view: RoomView; left: ReactNode; note?: string; children?: ReactNode }) {
  const lobby = view.phase === "lobby";
  if (!lobby && !note && !children) return null;
  return (
    <div className="sh-bar" data-solo={lobby ? undefined : "true"}>
      {lobby && (
        <div className="sh-bar-left" aria-hidden>
          <span className="sh-mode">{t.modeLabels[view.mode]}</span>
          <span>{left}</span>
        </div>
      )}
      {(note || children) && (
        <div className="sh-bar-right">
          {note && <span className="sh-note">{note}</span>}
          {children}
        </div>
      )}
    </div>
  );
}

// ---- Quiz ---------------------------------------------------------------------------------------------------------------
/** Écran principal du quiz (TV, hôte, distanciel sur grand écran) : repère, question, réponses, action. Le téléphone est `PhoneQuiz` (même hiérarchie). */
function StageQuiz({ view }: { view: RoomView }) {
  const g = view.game?.view as QuizViewData | undefined;
  const [picked, setPicked] = useState<number[]>([]);
  useEffect(() => setPicked([]), [g?.question.id]);
  if (!g) return null;
  const q = g.question;
  const intro = g.phase === "intro", summary = g.phase === "summary";
  const revealed = g.phase === "reveal" || summary || g.phase === "done";
  const tv = view.you.role === "display";
  const isPlayer = !tv && g.iAnswered !== undefined;
  const canAnswer = isPlayer && !g.iAnswered && g.phase === "question";
  const send = (choices: number[]) => conn.send({ t: "play.act", name: "answer", data: { choices } });
  const onPick = (i: number) => {
    if (!canAnswer) return;
    if (!q.multiple) { send([i]); return; }
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  };
  const gain = g.gain ?? 0;
  let foot: ReactNode = null;
  if (canAnswer && q.multiple) foot = <><span className="dq-note">{tq.pickMany}</span><Button disabled={picked.length === 0} onClick={() => send(picked)}>{tq.validate}{picked.length > 0 ? ` (${picked.length})` : ""}</Button></>;
  else if (canAnswer) foot = <QuizNote>{tq.pickOne}</QuizNote>;
  else if (isPlayer && g.phase === "question") foot = <QuizNote>{tq.yourAnswer} · {tq.waitOthers}</QuizNote>;
  else if (isPlayer && g.phase === "reveal") foot = <Verdict row kind={g.correct ? "ok" : gain > 0 ? "part" : "ko"} title={g.correct ? tq.right : gain > 0 ? tq.partial : tq.wrong}><p className="dq-note">+{gain} {tq.points}</p></Verdict>;
  else if (tv && g.phase === "question") foot = <Answered view={view} g={g} />; // la barre du bas n'existe pas sur la TV
  return (
    <Screen code={view.code} roomLabel={t.roomLabel} foot={foot}
      title={<QuizMeta tag={q.multiple ? tq.multiple : undefined}>{tq.question} {g.index + 1}/{g.total}</QuizMeta>}
      timer={<QuizTimer g={g} />} tools={<SoundToggle />}>
      {summary ? <SpeedBoard view={view} rows={g.speeds ?? []} auto={tv} /> : (
        <>
          <Prompt text={q.text} />
          {q.image && <QuizImage src={q.image} />}
          {intro ? <QuizNote>{tq.reading}</QuizNote>
            : <QuizAnswers g={g} state={revealed ? "reveal" : g.iAnswered ? "locked" : "open"} picked={picked} onPick={canAnswer ? onPick : undefined} />}
        </>
      )}
    </Screen>
  );
}

// ---- Résultats ------------------------------------------------------------------------------------------------------------
function StageResults({ view }: { view: RoomView }) {
  // « Qui est le plus… ? » ne compte pas de points : pas de classement à zéro.
  if (view.game?.id === "whoismost") return <Screen code={view.code} roomLabel={t.roomLabel} corners={1}><Prompt text="Partie terminée" /><p className="ds-t-sub">L’hôte peut relancer un jeu depuis son écran.</p></Screen>;
  const qv = view.game?.view as QuizViewData | undefined;
  return <FinalRanking rows={resultRows(view, qv?.rights, qv?.total)} auto />;
}

/** Ceux qui ont déjà répondu (barre du bas de l'hôte, pied de la TV). */
function Answered({ view, g }: { view: RoomView; g: QuizViewData }) {
  const avatars = (g.answeredIds ?? []).slice(0, 6).flatMap((id) => view.players.find((x) => x.playerId === id)?.avatar ?? []);
  return <AnsweredStack avatars={avatars} label={`${g.answered}/${g.players} ${tq.answers}`} />;
}

/** Catégories « Netflix » regroupant les thèmes réels du quiz (assistant de l'hôte et écran principal). `""` = « Mélange » (tous les thèmes). */
export const CATEGORIES: { name: string; ids: string[] }[] = [
  { name: "Populaires", ids: ["culture-generale-plus", "films", "musique", "sport", ""] },
  { name: "Culture et loisirs", ids: ["histoire-monde", "geographie-monde", "gastronomie", "jeux-video", "litterature", "histoire-france", "geographie", "langue-francaise", "mythologie", "art-peinture", "series", "animes", "annees-80-90-2000", "europe-capitales", "culture-pop"] },
  { name: "Sciences et nature", ids: ["sciences-nature", "espace", "animaux-monde", "corps-humain", "tech-internet", "sciences", "animaux"] },
];
export interface ThemeItem { id: string; name: string; emoji: string; color: string }
/** Rangées de thèmes du quiz (la tuile « Mélange » est en dernier de « Populaires », comme la maquette) ; thèmes hors catégorie dans « Autres ». */
/** Rangées de la galerie du blind test (catégories des playlists + « Mélange » à la fin de la première). */
export function blindThemeRows(match: (name: string) => boolean = () => true): { name: string; items: ThemeItem[] }[] {
  const cats = new Map<string, ThemeItem[]>();
  for (const th of BLIND_THEMES) if (match(th.name)) cats.set(th.category ?? "Playlists", [...(cats.get(th.category ?? "Playlists") ?? []), { id: th.id, name: th.name, emoji: th.emoji, color: hueColor(th.hue) }]);
  const rows = [...cats].map(([name, items]) => ({ name, items }));
  if (match(tb.mix) && rows[0]) rows[0] = { ...rows[0], items: [...rows[0].items, { id: "", name: tb.mix, emoji: "🎲", color: "#C6FF3D" }] };
  return rows;
}

export function quizThemeRows(match: (name: string) => boolean = () => true): { name: string; items: ThemeItem[] }[] {
  const item = (th: (typeof THEMES)[number]): ThemeItem => ({ id: th.id, name: th.name, emoji: th.emoji, color: hueColor(th.hue) });
  const mix: ThemeItem = { id: "", name: "Mélange", emoji: "🎲", color: "#C6FF3D" };
  const rows = CATEGORIES.map((c) => ({
    name: c.name,
    items: c.ids.map((id) => (id === "" ? mix : THEMES.find((th) => th.id === id) && item(THEMES.find((th) => th.id === id)!))).filter((x): x is ThemeItem => !!x && match(x.name)),
  }));
  const known = new Set(CATEGORIES.flatMap((x) => x.ids));
  const other = THEMES.filter((th) => !known.has(th.id) && match(th.name)).map(item);
  if (other.length) rows.push({ name: "Autres", items: other });
  return rows.filter((r) => r.items.length > 0);
}

/**
 * Annonce à tout le monde que l'hôte est dans son assistant (jeu / thème) : `host.choosing`, un envoi par changement réel.
 * `step:null` au démontage (sauf si la partie a démarré : le noyau remet l'état à zéro). Renvoie un drapeau « ne pas effacer ».
 */
export type ChoosingDraft = { game?: string; q?: string; more?: string; opts?: Record<string, string | number | boolean> };
let draft: ChoosingDraft = {};
const draftListeners = new Set<() => void>();
/** Brouillon de l'assistant (jeu survolé, recherche, réglages) : alimenté par les écrans de l'hôte, recopié à la TV par `useChoosing`. */
export function setChoosingDraft(patch: ChoosingDraft) {
  const next = { ...draft, ...patch };
  if (JSON.stringify(next) === JSON.stringify(draft)) return;
  draft = next;
  draftListeners.forEach((f) => f());
}
/** Réglages d'un jeu → valeurs simples seulement (nombres, textes, booléens) : ce que la TV peut afficher. */
export const flatOpts = (o: object): Record<string, string | number | boolean> =>
  Object.fromEntries(Object.entries(o).map(([k, v]): [string, unknown] => [k, Array.isArray(v) ? v.join(",") : v]).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)).slice(0, 12)) as Record<string, string | number | boolean>;

/** Recopie à la TV le jeu survolé et ses réglages (à appeler là où `pick` et les options sont connus). */
export function useDraftSync(game: string, options: object) {
  const key = JSON.stringify(options);
  useEffect(() => { setChoosingDraft({ game, opts: flatOpts(options) }); }, [game, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useChoosing(step: "game" | "theme" | "settings", theme?: string) {
  const skip = useRef(false);
  const last = useRef("");
  const { status } = useNet();
  const [d, setD] = useState(draft);
  useEffect(() => {
    const f = () => setD(draft);
    draftListeners.add(f); f();
    return () => { draftListeners.delete(f); };
  }, []);
  useEffect(() => {
    if (status !== "open") { last.current = ""; return; } // conn.send ignore les messages hors connexion : on renverra à la réouverture
    const msg = { t: "host.choosing" as const, step, ...(step !== "game" ? { theme: theme ?? "" } : {}), ...(d.game ? { game: d.game } : {}), ...(d.q ? { q: d.q.slice(0, 40) } : {}), ...(d.more ? { more: d.more } : {}), ...(d.opts ? { opts: d.opts } : {}) };
    const key = JSON.stringify(msg);
    if (key === last.current) return;
    // la frappe dans la recherche est groupée (un envoi toutes les 150 ms au plus)
    const id = setTimeout(() => { last.current = key; conn.send(msg); }, d.q ? 150 : 0);
    return () => clearTimeout(id);
  }, [step, theme, status, d]);
  useEffect(() => () => {
    last.current = ""; draft = {};
    if (!skip.current && conn.getSnapshot().view?.phase === "lobby") conn.send({ t: "host.choosing", step: null });
  }, []);
  return skip;
}

/** Fenêtre en lecture seule « L'hôte choisit… » (maquettes TvChoixJeu / TvChoixQuiz), vue par la TV et par les non-hôtes : même assistant que celui de l'hôte. */
function Choosing({ view }: { view: RoomView }) {
  const c = view.choosing!;
  const theme = c.step === "theme", settings = c.step === "settings";
  const selId = c.game ?? (view.selectedGame && view.selectedGame !== "demo" ? view.selectedGame : "quiz"); // le jeu survolé par l'hôte, sinon le dernier choisi (la démo n'est jamais présélectionnée)
  const needle = (c.q ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const match = (n: string) => !needle || n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(needle);
  const noTheme = c.game === "whoismost"; // pas de thème : « Jeu » puis « Réglages »
  const noop = () => {};
  const rawTheme = c.theme ?? "";
  const stepLabels = noTheme ? ["Jeu", "Réglages"] : ["Jeu", rawTheme.startsWith("bt:") || c.game === "blindtest" ? "Playlist" : "Thème", "Réglages"];
  const stepNow = c.step === "game" ? 0 : c.step === "theme" ? 1 : stepLabels.length - 1;
  const blind = rawTheme.startsWith("bt:"); // thème d'un blind test (préfixe « bt: » posé par l'assistant de l'hôte)
  const themeId = blind ? rawTheme.slice(3) : rawTheme;
  const qTheme = THEMES.find((x) => x.id === (rawTheme.startsWith("bt:") ? "" : rawTheme));
  const bTheme = BLIND_THEMES.find((x) => x.id === rawTheme.slice(3));
  const recapEmoji = blind ? bTheme?.emoji ?? "🎲" : qTheme?.emoji ?? "🎲";
  const recapName = blind ? bTheme?.name ?? tb.mix : qTheme?.name ?? tq.allThemes;
  const recapCount = blind ? (bTheme?.count ?? BLIND_THEMES.reduce((n, x) => n + x.count, 0)) : qTheme ? qTheme.questions.length : THEMES.reduce((n, x) => n + x.questions.length, 0);
  const allRows = blind ? blindThemeRows(match) : quizThemeRows(match);
  const title = settings ? (c.game === "whoismost" ? tw.chooseMode : c.game === "blindtest" ? tb.settings : "Quiz : réglages") : theme ? (blind ? "Blind test : choisis une playlist" : "Quiz : choisis un thème") : "Choisis le jeu";
  const next = settings ? "Lancer ›" : `Sélectionner ${theme ? recapName : gameLabel(selId)} ›`;
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">{settings ? "L’hôte règle la partie" : theme ? `L’hôte choisit le thème : ${(blind ? BLIND_THEMES : THEMES).find((x) => x.id === themeId)?.name ?? tq.allThemes}` : "L’hôte choisit le jeu"}</p>
      <Wizard mirror steps={stepLabels} now={stepNow} title={title} next={<Button tabIndex={-1} aria-hidden>{next}</Button>}
        note={`L’hôte ${settings ? "règle la partie" : theme ? "choisit le thème" : "choisit le jeu"} sur son téléphone ou son ordinateur`}>
        {!theme && !settings ? (
          <Games>{GAMES.filter((g) => g.id !== "demo" && view.games.includes(g.id)).map((g) => <GameCard key={g.id} g={g} on={selId === g.id} />)}</Games>
        ) : settings && noTheme ? (
          <div inert aria-label="Réglages">
            <WhoSetup o={{ mode: (c.opts?.mode as "kids" | "normal" | "spicy") ?? "normal", setMode: noop, voteSeconds: Number(c.opts?.voteSeconds ?? 20), setVoteSeconds: noop, allowSkip: c.opts?.allowSkip !== false, setAllowSkip: noop, categories: String(c.opts?.categories ?? "").split(",").filter(Boolean), setCategories: noop, options: {} as never }} players={view.players.length + (view.mode === "host" ? 1 : 0)} />
          </div>
        ) : settings ? (
          <>
            <Recap emoji={recapEmoji} label={blind ? "Playlist" : "Thème"} name={`${recapName} · ${recapCount} ${blind ? "morceau" : "question"}${recapCount > 1 ? "s" : ""}`} />
            <Hint>{blind ? "Chaque morceau est joué quelques secondes, le plus rapide à trouver marque le plus de points." : "Chaque question s’affiche 5 s seule, puis les options apparaissent et le chrono démarre."}</Hint>
          </>
        ) : (
          <>
            {c.q && <p aria-label="Recherche" className="pk-query">🔍 {c.q}</p>}
            <ThemeGallery rows={allRows} selectedId={themeId} expanded={c.more || null} expandAll={!!needle} windowRows={3} label={blind ? "Playlists" : tq.theme} emptyText={`Aucun thème ne correspond à « ${c.q} ».`} />
          </>
        )}
      </Wizard>
    </>
  );
}

export function StageRoom({ view, status, corners, children }: { view: RoomView; status: string; corners?: ReactNode; children?: ReactNode }) {
  const isHost = view.you.role === "host";
  const tv = view.you.role === "display";
  const quiz = view.game?.id === "quiz";
  const blind = view.game?.id === "blindtest";
  const g = quiz ? (view.game?.view as QuizViewData | undefined) : undefined;
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  let left: ReactNode;
  if (view.phase === "playing" && blind) left = blindStatus(view);
  else if (view.phase === "playing" && view.game?.id === "whoismost") left = whoStatus(view);
  else if (view.phase === "playing" && view.game?.id === "uyw") left = uywStatus(view);
  else if (view.phase === "playing" && view.game?.id === "undercover") left = undercoverStatus(view);
  else if (view.phase === "playing" && quiz && g) {
    const st = quizStatus(view);
    left = g.phase === "question" ? <Answered view={view} g={g} /> : st;
  } else if (view.phase === "results") left = t.results;
  else if (view.phase === "playing") left = view.selectedGame ? gameLabel(view.selectedGame) : "";
  else left = view.selectedGame ? `Jeu choisi : ${gameLabel(view.selectedGame)}` : t.waitingForChoice;
  const bphase = blind ? (view.game?.view as { phase?: string } | undefined)?.phase : undefined;
  const tvQuizPlaying = tv && view.phase === "playing" && (view.game?.id === "uyw" || view.game?.id === "undercover" || view.game?.id === "whoismost" || (quiz && !!g) || (blind && bphase !== "reveal")); // TvJeu / TvBtEcoute : pas de barre du bas
  return (
    <ScaleCtx.Provider value={tv}>
      {/* .u-host / ScaleCtx : provisoires, tant que des écrans de la salle (liste, choix du jeu) utilisent encore u()/fz() */}
      <main className={`sh-room${tv ? "" : " u-host"}`} style={{ ["--sh-corners" as string]: cornerCount(view) }}>
        {corners && <div className="sh-corners">{corners}</div>}
        {status !== "open" && <p role="status" className="sh-offline">{t.reconnecting}</p>}
        {(quiz || blind || view.game?.id === "uyw" || view.game?.id === "whoismost") && <SoundDriver view={view} />}
        {view.phase === "lobby" && <WideLobby view={view} />}
        {view.phase === "playing" && (quiz ? <StageQuiz view={view} /> : <div style={{ flex: 1, minHeight: 0, display: "flex", justifyContent: "center" }}><GameView view={view} big /></div>)}
        {view.phase === "results" && <StageResults view={view} />}
        {view.phase === "lobby" && view.choosing && !isHost && <Choosing view={view} />}
        <p role="status" aria-live="polite" className="sr-only">{tvQuizPlaying && quiz && g && g.phase === "intro" ? `${tq.question} ${g.index + 1}/${g.total} : ${g.question.text}` : tvQuizPlaying && quiz ? quizStatus(view) : tvQuizPlaying ? blindStatus(view) : left}</p>
        {!tvQuizPlaying && <Bar view={view} left={left} note={tv && view.phase === "results" ? "L’hôte revient au lobby depuis son écran" : undefined}>{children}</Bar>}
      </main>
    </ScaleCtx.Provider>
  );
}
