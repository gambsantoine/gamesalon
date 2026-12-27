import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import QRCode from "qrcode";
import { REACTIONS, type PlayerInfo, type RoomView } from "@salon/core";
import { THEMES } from "@salon/game-quiz";
import { BLIND_THEMES } from "@salon/game-blindtest/meta";
import { Avatar, Crown, hueColor } from "./avatar";
import { conn } from "./net";
import { GameView } from "./pages/GameView";
import { StageRoom, fz, gameLabel, quizThemeRows, u, useChoosing, type ThemeItem } from "./display";
import { ConfirmModal, useDialog } from "./Modal";
import { QuizHostControls, QuizSetup, QuizSettings, quizStatus, tq, useQuizOptions, type QuizViewData } from "./pages/QuizView";
import { WhoHostControls, WhoSetup, whoStatus, useWhoOptions } from "./pages/WhoIsMostView";
import { UywHostControls, UywSetup, uywStatus, useUywOptions } from "./pages/UywView";
import { BlindHostControls, BlindSetup, blindStatus, blindThemeCount, blindThemeLabel, useBlindOptions } from "./pages/BlindTestView";
import { t, tb, tu, tw } from "./i18n";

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

export function PhaseBanner({ view, big, text }: { view: RoomView; big?: boolean; text?: string | null }) {
  const isHost = view.you.role === "host";
  return (
    <div role="status" aria-live="polite"
      className={`flex flex-wrap items-center justify-center gap-3 bg-panel px-4 text-center font-bold ${big ? "rounded-full py-[1.2vmin] text-[clamp(1.1rem,2.6vmin,2.2rem)]" : "rounded-3xl py-3 text-base"}`}>
      <span className="chip-room text-[0.75em]">{t.roomLabel} {view.code}</span>
      <span className="chip-mode text-[0.75em]">{t.modeLabels[view.mode]}</span>
      <span className="min-w-0">{text ?? phaseText(view, isHost)}</span>
    </div>
  );
}

/** « Rejoins sur … avec le code … » + QR : en haut de l'écran principal, ou de l'écran unique en mode distance. */
export function JoinBanner({ view, size = "tv" }: { view: RoomView; size?: "tv" | "compact" }) {
  const [qr, setQr] = useState("");
  const url = `${location.origin}/play/${view.code}`;
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width: 400 }).then((d) => { if (alive) setQr(d); }).catch(() => { if (alive) setQr(""); });
    return () => { alive = false; };
  }, [url]);
  const big = size === "tv";
  return (
    <header className={`flex shrink-0 items-center justify-between gap-6 bg-panel ${big ? "rounded-[36px] px-[3vmin] py-[1.6vmin]" : "rounded-[28px] px-[2.5vmin] py-[1.2vmin]"}`}>
      <div className="grid min-w-0 gap-[0.5vmin]">
        <p className={big ? "text-[clamp(1.25rem,3vmin,2.75rem)]" : "text-[clamp(1rem,2vmin,1.75rem)]"}>{t.joinAt} <b>{location.host}/play</b></p>
        {big && <p className="text-[clamp(1rem,2.2vmin,2rem)] text-soft">{t.orWithCode}</p>}
      </div>
      <p aria-label={`Code ${view.code.split("").join(" ")}`} className={`flex font-display font-extrabold text-ink ${big ? "gap-[1vmin] text-[clamp(2rem,8vmin,6.5rem)]" : "gap-[.8vmin] text-[clamp(1.4rem,4vmin,3rem)]"}`}>
        {view.code.split("").map((c, i) => (
          <span key={i} aria-hidden className={`flex items-center justify-center bg-lime ${big ? "h-[1.25em] w-[.95em] rounded-[.28em]" : "h-[1.3em] w-[1em] rounded-[.25em]"}`}>{c}</span>
        ))}
      </p>
      {qr && <img src={qr} alt={`QR code de la room ${view.code}`}
        className={`shrink-0 rounded-[22px] bg-white p-2 ${big ? "h-[clamp(5rem,17vmin,14rem)] w-[clamp(5rem,17vmin,14rem)]" : "h-[clamp(4rem,10vmin,8rem)] w-[clamp(4rem,10vmin,8rem)]"}`} />}
    </header>
  );
}

/** Pastille façon Kahoot : proportions déduites du diamètre `s` de l'avatar. */
const tileFont = (s: number) => Math.max(12, s * 0.42);
const tilePad = (s: number) => Math.max(4, s * 0.14);

/** Taille maximale de l'avatar d'une pastille (px), même avec très peu de joueurs. */
const MAX_AVATAR = 160;

/** Plus grand avatar (≤ MAX_AVATAR) pour que `n` pastilles tiennent dans w×h ; la largeur d'une pastille suit le pseudo le plus long. */
function fitAvatar(n: number, longest: number, w: number, h: number): number {
  const chars = Math.min(Math.max(longest, 4), 16);
  const max = Math.min(MAX_AVATAR, Math.max(56, Math.round(Math.min(w, h) * 0.22)));
  for (let s = max; s > 28; s -= 4) {
    const pad = tilePad(s), gap = Math.max(6, s * 0.1);
    const tileW = s + pad * 3 + chars * tileFont(s) * 0.58 + gap, tileH = s + pad * 2 + gap;
    const cols = Math.max(1, Math.floor(w / tileW));
    if (Math.ceil(n / cols) * tileH <= h) return s;
  }
  return 28;
}

/** Joueurs inscrits façon Kahoot : un rectangle arrondi par joueur, avatar à gauche, pseudo à droite, la boîte s'arrête au pseudo.
 *  Les pastilles sont centrées ; leur taille diminue pour que tout tienne à l'écran. */
export function PlayerGrid({ players, hostId, big }: { players: PlayerInfo[]; hostId: string | null; big?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el || !big) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [big]);
  if (players.length === 0)
    return <p className={`grid h-full place-items-center text-center text-soft ${big ? "text-[clamp(1.5rem,4vmin,3.5rem)]" : ""}`}>{t.waitingPlayers}</p>;
  const longest = Math.max(...players.map((p) => p.pseudo.length));
  if (!big)
    return (
      <ul aria-label={t.players} className="grid grid-cols-2 content-start gap-3">
        {players.map((p) => (
          <li key={p.playerId} className={`pop-in flex h-[9.5rem] min-w-0 flex-col items-center justify-center gap-2.5 rounded-[28px] bg-card px-2 py-4 ${p.present ? "" : "opacity-50"}`}>
            <Avatar seed={p.avatar} size={80} />
            <span className="flex max-w-full items-center gap-1.5 font-display text-[22px] font-extrabold">
              <span className="truncate">{p.pseudo}</span>{hostId === p.playerId && <Crown size={22} />}
            </span>
          </li>
        ))}
      </ul>
    );
  const size = fitAvatar(players.length, longest, box.w || 1000, box.h || 500);
  const gap = Math.max(6, size * 0.1);
  return (
    <ul ref={ref} aria-label={t.players} style={{ gap }}
      className={`flex flex-wrap content-center items-center justify-center ${big ? "h-full" : ""}`}>
      {players.map((p) => (
        <li key={p.playerId}
          className={`pop-in inline-flex max-w-full items-center rounded-full bg-card font-display font-extrabold ${p.present ? "" : "opacity-50"}`}
          style={{ gap: tilePad(size), padding: tilePad(size), paddingRight: tilePad(size) * 2, fontSize: tileFont(size) }}>
          <Avatar seed={p.avatar} size={size} />
          <span className="truncate">{p.pseudo}</span>
          {hostId === p.playerId && <Crown size={Math.round(tileFont(size) * 0.9)} />}
        </li>
      ))}
    </ul>
  );
}

/** Fin de partie : points de la partie (locaux) et score global de la room. Podium + classement. */
export function Results({ view, big }: { view: RoomView; big?: boolean }) {
  const local = view.game?.scores ?? {};
  const qv = view.game?.view as QuizViewData | undefined;
  const rights = qv?.rights;
  const rows = [...view.players].sort((a, b) => (local[b.playerId] ?? 0) - (local[a.playerId] ?? 0) || b.score - a.score);
  const podium = rows.slice(0, 3);
  const podiumOrder = [podium[1], podium[0], podium[2]].map((p, k) => p && { p, rank: [2, 1, 3][k]! });
  const podiumColor = ["#C6FF3D", "#3DDCFF", "#FFB43D"]; // rang 1, 2, 3 (comme le podium du grand écran)
  const podiumH = ["h-[78%]", "h-[100%]", "h-[58%]"];
  const cell = (first: boolean) => (first ? "bg-lime text-ink" : "bg-panel text-[#F6F3FF]");
  // « Qui est le plus… ? » ne compte pas de points : pas de classement à zéro.
  if (view.game?.id === "whoismost") return <p className="m-0 rounded-[1.25rem] bg-card p-4 text-center font-display text-2xl font-extrabold">Partie terminée</p>;
  return (
    <section className={`mx-auto grid w-full content-start ${big ? "h-full max-w-[110rem] grid-cols-[minmax(0,1fr)_minmax(0,.7fr)] gap-[2vmin] text-[clamp(1rem,2.6vmin,2.2rem)]" : "gap-4"}`}>
      <div className="min-w-0">
        <h2 className={`font-display font-extrabold ${big ? "text-[clamp(2rem,6vmin,4.5rem)] leading-none" : "text-4xl"}`}>{t.results}</h2>
        <table className="w-full border-separate text-left" style={{ borderSpacing: "0 8px" }}>
          <thead className="text-[0.62em] text-soft"><tr><th className="pl-5 font-bold">{t.rank}</th><th />{rights && <th className="text-right font-bold">Bonnes réponses</th>}<th className="text-right font-bold">{t.localScore}</th><th className="pr-6 text-right font-bold">{t.globalScore}</th></tr></thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={p.playerId}>
                <td className={`rounded-l-full py-2 pl-5 font-display text-[1.25em] font-extrabold ${cell(i === 0)}`}>{i + 1}</td>
                <td className={`font-bold ${cell(i === 0)}`}><span className="flex min-w-0 items-center gap-3"><Avatar seed={p.avatar} size={big ? 48 : 36} /><span className="truncate">{p.pseudo}</span></span></td>
                {rights && <td className={`text-right font-bold ${cell(i === 0)}`}>{rights[p.playerId] ?? 0}/{qv?.total}</td>}
                <td className={`text-right font-bold ${cell(i === 0)}`}>+{local[p.playerId] ?? 0}</td>
                <td className={`rounded-r-full pr-6 text-right font-display text-[1.25em] font-extrabold ${cell(i === 0)}`}>{p.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {big && podium.length > 0 && (
        <div aria-hidden className="flex min-h-0 items-end justify-center gap-3 overflow-hidden rounded-[36px] bg-panel px-[2vmin] pt-[2vmin]">
          {podiumOrder.map((x, k) => x ? (
            <div key={x.p.playerId} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
              <Avatar seed={x.p.avatar} size={72} />
              <span className="max-w-full truncate font-display text-[1em] font-extrabold">{x.p.pseudo}</span>
              <div className={`flex w-full flex-col items-center rounded-t-3xl pt-3 text-ink ${podiumH[x.rank - 1]}`} style={{ background: podiumColor[x.rank - 1] }}>
                <span className="font-display text-[2.4em] font-extrabold leading-none">{x.rank}</span>
                <span className="text-[.7em] font-bold">{x.p.score} pts</span>
              </div>
            </div>
          ) : <div key={k} className="flex-1" />)}
        </div>
      )}
    </section>
  );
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

/** Barre de réactions : cibles tactiles de 44 px (ACC-02). `flat` = intégrée à une mise en page plein écran. */
export function EmojiBar({ flat, count }: { flat?: boolean; count?: number }) {
  return (
    <div role="group" aria-label={t.reactions}
      className={`flex justify-between gap-1 ${flat ? "" : "sticky bottom-0 -mx-4 border-t-2 border-card bg-ink/95 px-4 py-2"}`}>
      {(count ? REACTIONS.slice(0, count) : REACTIONS).map((e) => (
        <button key={e} aria-label={`${t.react} ${e}`} onClick={() => conn.send({ t: "emoji", emoji: e })}
          className="h-12 min-w-0 max-w-12 flex-1 rounded-xl text-[26px] hover:bg-card active:scale-90">{e}</button>
      ))}
    </div>
  );
}

/** Téléphone : un seul bouton « Réactions » (au lieu du bandeau d'emojis) qui ouvre toutes les réactions dans une bulle. */
export function ReactionsMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); ref.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div ref={ref} className="relative flex justify-end">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true"
        className="flex h-11 items-center gap-2 rounded-full bg-card px-4 text-[15px] font-bold active:scale-95">
        <span aria-hidden className="text-[22px] leading-none">😊</span>{t.reactions}
      </button>
      {open && (
        <div role="group" aria-label={t.reactions}
          className="absolute bottom-[calc(100%+.5rem)] right-0 z-40 grid w-[min(20rem,92vw)] grid-cols-5 gap-1 rounded-3xl bg-[#271E5E] p-2 shadow-[0_0_0_3px_#3A2F82]">
          {REACTIONS.map((e) => (
            <button key={e} type="button" aria-label={`${t.react} ${e}`} onClick={() => { conn.send({ t: "emoji", emoji: e }); setOpen(false); }}
              className="h-12 rounded-xl text-[26px] hover:bg-card active:scale-90">{e}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Modale de l'hôte en 2 étapes : « 1 Jeu » puis « 2 Réglages » (maquettes HostChoixJeu / HostReglages). */
function HostWizard({ view, quiz, onClose, phone }: { view: RoomView; quiz: ReturnType<typeof useQuizOptions>; onClose: () => void; phone?: boolean }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [pick, setPick] = useState(view.selectedGame && view.selectedGame !== "demo" ? view.selectedGame : "quiz");
  const box = useDialog<HTMLElement>(onClose);
  const blind = useBlindOptions();
  const who = useWhoOptions();
  const groupSize = view.players.length + (view.mode === "host" ? 1 : 0); // dans ces jeux, l'hôte joue aussi
  const uyw = useUywOptions();
  const isBlind = pick === "blindtest", isWho = pick === "whoismost", isUyw = pick === "uyw";
  const skipClear = useChoosing(step === 1 ? "game" : "theme", isBlind ? `bt:${blind.themeId}` : quiz.themeId);
  const launch = () => {
    skipClear.current = true;
    conn.send({ t: "host.select", game: pick });
    conn.send({ t: "host.start", game: pick, options: pick === "quiz" ? quiz.options : isBlind ? blind.options : isWho ? who.options : isUyw ? uyw.options : { rounds: 3 } });
    onClose();
  };
  const stepChip = (n: 1 | 2, label: string) => (
    <span className={`inline-flex items-center gap-2 rounded-full px-[1.1em] py-[.35em] text-base font-extrabold ${step === n ? "bg-lime text-ink" : "bg-violet text-white"}`}><b className="font-display">{n}</b>{label}</span>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/[.78] p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={box} role="dialog" aria-modal="true" aria-labelledby="wiz-title" className="grid max-h-[94dvh] w-full max-w-[min(calc(900*var(--u)),100%)] gap-4 overflow-y-auto rounded-[36px] bg-panel p-5 ring-[3px] ring-line sm:rounded-[44px] sm:p-9">
        <div className="flex items-center justify-between">
          <div className="flex gap-2.5">{stepChip(1, "Jeu")}{stepChip(2, "Réglages")}</div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="btn-icon !h-12 !w-12"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#F6F3FF" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
        {step === 1 ? (
          <>
            <h2 id="wiz-title" className="font-display text-3xl font-extrabold sm:text-4xl">Choisis un jeu</h2>
            <div role="group" aria-label="Jeu" className="grid gap-3.5 sm:grid-cols-3">
              {view.games.filter((g) => g !== "demo").map((g) => (
                <button key={g} type="button" aria-pressed={pick === g} onClick={() => setPick(g)}
                  className={`grid gap-1 rounded-[28px] bg-card px-6 py-5 text-left ${pick === g ? "ring-[3px] ring-lime" : ""}`}>
                  <span className="font-display text-[1.75rem] font-extrabold">{gameLabel(g)}</span>
                  <span className="text-[17px] text-soft">{g === "quiz" ? "Questions à choix, vite et juste." : g === "blindtest" ? tb.gameDescShort : g === "whoismost" ? tw.gameDescShort : g === "uyw" ? tu.gameDescShort : "Teste le buzzer sur vos téléphones."}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap justify-between gap-3">
              <button type="button" onClick={onClose} className="btn-ghost px-7 text-lg">‹ Retour</button>
              <button type="button" disabled={!pick} onClick={() => (pick === "quiz" || isBlind || isWho || isUyw ? setStep(2) : launch())} className="btn-lime px-10 py-3 text-[1.4rem]">{pick === "quiz" || isBlind || isWho || isUyw ? `Sélectionner ${gameLabel(pick)}` : `Lancer ${gameLabel(pick)} ›`}</button>
            </div>
          </>
        ) : (
          <>
            <h2 id="wiz-title" className="font-display text-3xl font-extrabold sm:text-4xl">{isBlind ? tb.settings : isUyw ? tu.settings : isWho ? tw.settings : "Quiz : réglages"}</h2>
            {isUyw ? <UywSetup o={uyw} players={groupSize} /> : isWho ? <WhoSetup o={who} players={groupSize} /> : isBlind ? <BlindSetup o={blind} /> : phone ? <QuizSetup o={quiz} /> : <QuizSettings o={quiz} />}
            <div className="flex flex-wrap justify-between gap-3">
              <button type="button" onClick={() => setStep(1)} className="btn-ghost px-7 text-lg">‹ Retour</button>
              <button type="button" onClick={launch} disabled={(isWho || isUyw) && groupSize < 3} className="btn-lime px-10 py-3 text-[1.4rem]">{isBlind ? `${tb.launch} ›` : isUyw ? `${tu.launch} ›` : isWho ? `${tw.launch} ›` : "Lancer le quiz ›"}</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// ---- Assistant de l'hôte sur grand écran (maquettes HostChoixJeu → HostChoixQuiz → HostReglages) -------------------------
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const display: CSSProperties = { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" };

function ThemeCard({ it, on, onPick }: { it: ThemeItem; on: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onPick}
      style={{ position: "relative", boxSizing: "border-box", minWidth: 0, height: u(84), minHeight: 56, borderRadius: u(20), padding: `0 ${u(12)} 0 ${u(16)}`, overflow: "hidden", border: 0, cursor: "pointer", display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "left",
        background: on ? "#C6FF3D" : `linear-gradient(135deg, ${it.color}66 0%, #271E5E 70%)`, color: on ? "#0F0B24" : "#F6F3FF" }}>
      <span aria-hidden style={{ position: "absolute", right: u(-6), bottom: u(-14), fontSize: `max(36px, ${u(64)})`, lineHeight: 1, opacity: 0.95, transform: "rotate(-12deg)", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.35))" }}>{it.emoji}</span>
      <span style={{ ...display, position: "relative", maxWidth: "100%", paddingRight: u(6), boxSizing: "border-box", fontSize: `max(11px, ${u(18)})`, lineHeight: 1.1, fontWeight: 800, overflowWrap: "break-word", hyphens: "auto" }}>{it.name}</span>
    </button>
  );
}

function ThemeStep({ o, blind }: { o: { themeId: string; setThemeId: (id: string) => void }; blind?: boolean }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const needle = norm(q.trim());
  const match = (n: string) => !needle || norm(n).includes(needle);
  const blindRows = (() => {
    const cats = new Map<string, ThemeItem[]>();
    for (const th of BLIND_THEMES) if (match(th.name)) cats.set(th.category ?? "Playlists", [...(cats.get(th.category ?? "Playlists") ?? []), { id: th.id, name: th.name, emoji: th.emoji, color: hueColor(th.hue) }]);
    const rows = [...cats].map(([name, items]) => ({ name, items }));
    if (match(tb.mix) && rows[0]) rows[0] = { ...rows[0], items: [...rows[0].items, { id: "", name: tb.mix, emoji: "🎲", color: "#C6FF3D" }] };
    return rows;
  })();
  const list = blind ? blindRows : quizThemeRows(match);
  const grid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(5,minmax(0,1fr))", gap: u(12) };
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: u(24), flex: "none" }}>
        <h2 id="wiz-title" tabIndex={-1} style={{ ...display, margin: 0, fontSize: fz(40), lineHeight: 1.1, fontWeight: 800, outline: "none" }}>{blind ? "Blind test : choisis une playlist" : "Quiz : choisis un thème"}</h2>
        <label className="search-wrap" style={{ display: "flex", alignItems: "center", gap: u(10), width: `min(${u(360)}, 100%)`, height: `max(44px, ${u(52)})`, boxSizing: "border-box", padding: `0 ${u(20)}`, borderRadius: 999, background: "#271E5E", border: "2px solid #5B4FA8" }}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#F6F3FF" strokeWidth="2.4" strokeLinecap="round" aria-hidden style={{ flex: "none" }}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={blind ? "Rechercher une playlist" : "Rechercher un thème"} placeholder={blind ? "Rechercher une playlist…" : "Rechercher un thème…"}
            style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: 0, color: "#F6F3FF", fontFamily: "inherit", fontSize: fz(18), fontWeight: 500 }} />
        </label>
      </div>
      <div role="group" aria-label={tq.theme} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: u(10), overflowY: "auto", overflowX: "hidden" }}>
        {list.map((c) => {
          const sel = c.items.findIndex((x) => x.id === o.themeId);
          const expanded = open === c.name || !!needle;
          const shown = expanded ? c.items : c.items.slice(sel > 4 ? sel - 4 : 0, (sel > 4 ? sel - 4 : 0) + 5);
          return (
            <section key={c.name} aria-label={c.name} style={{ display: "flex", flexDirection: "column", gap: u(6), flex: "none" }}>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                <h3 style={{ ...display, margin: 0, fontSize: fz(21), lineHeight: 1.2, fontWeight: 800 }}>{c.name}</h3>
                {c.items.length > 5 && !needle && <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : c.name)} style={{ background: "none", border: 0, minHeight: 44, margin: "-12px 0", padding: `0 ${u(4)}`, color: "#C6FF3D", fontSize: fz(15), fontWeight: 700, cursor: "pointer" }}>{expanded ? "Réduire" : "Voir tout ›"}</button>}
              </div>
              <div style={grid}>
                {shown.map((it) => <ThemeCard key={it.id || "mix"} it={it} on={o.themeId === it.id} onPick={() => o.setThemeId(it.id)} />)}
              </div>
            </section>
          );
        })}
        {list.length === 0 && <p role="status" style={{ margin: 0, color: "#C4BCEE", fontSize: fz(20) }}>Aucun thème ne correspond à « {q} ».</p>}
      </div>
    </>
  );
}

function WideWizard({ view, quiz, onClose }: { view: RoomView; quiz: ReturnType<typeof useQuizOptions>; onClose: () => void }) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [pick, setPick] = useState(view.selectedGame && view.selectedGame !== "demo" ? view.selectedGame : "quiz");
  const box = useDialog<HTMLElement>(onClose);
  const blind = useBlindOptions();
  const who = useWhoOptions();
  const uyw = useUywOptions();
  const isBlind = pick === "blindtest", isWho = pick === "whoismost", isUyw = pick === "uyw";
  const groupSize = view.players.length + (view.mode === "host" ? 1 : 0); // dans ces jeux, l'hôte joue aussi
  const skipClear = useChoosing(step === 1 ? "game" : "theme", isBlind ? `bt:${blind.themeId}` : quiz.themeId); // l'écran principal suit l'assistant
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; box.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(); return; } // pas sur « Fermer » à l'ouverture
    box.current?.querySelector<HTMLElement>("#wiz-title")?.focus();
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const isQuiz = pick === "quiz";
  const launch = () => {
    skipClear.current = true; // le noyau remet `choosing` à zéro au lancement
    conn.send({ t: "host.select", game: pick });
    conn.send({ t: "host.start", game: pick, options: isQuiz ? quiz.options : isBlind ? blind.options : isWho ? who.options : isUyw ? uyw.options : { rounds: 3 } });
    onClose();
  };
  const theme = THEMES.find((th) => th.id === quiz.themeId);
  const themeName = isBlind ? blindThemeLabel(blind.themeId) : theme?.name ?? tq.allThemes;
  const themeCount = isBlind ? blindThemeCount(blind.themeId) : theme ? theme.questions.length : THEMES.reduce((n, th) => n + th.questions.length, 0);
  const themeEmoji = isBlind ? (BLIND_THEMES.find((th) => th.id === blind.themeId)?.emoji ?? "🎲") : theme?.emoji ?? "🎲";
  const unit = isBlind ? "morceau" : "question";
  const steps = isQuiz ? ["Jeu", "Thème", "Réglages"] : isBlind ? ["Jeu", "Playlist"] : isWho ? ["Jeu", "Mode"] : isUyw ? ["Jeu", "Réglages"] : ["Jeu"];
  const chip = (n: number, label: string) => {
    const active = step === n, done = n < step;
    const st: CSSProperties = { display: "inline-flex", alignItems: "center", gap: u(8), borderRadius: 999, fontSize: fz(16), fontWeight: 800, boxSizing: "border-box",
      ...(active ? { background: "#C6FF3D", color: "#0F0B24", padding: `${u(6)} ${u(18)}` } : done ? { background: "#5B3FD6", color: "#fff", padding: `${u(6)} ${u(18)}` } : { border: "2px solid #5B4FA8", color: "#C4BCEE", padding: `${u(4)} ${u(16)}` }) };
    return <li key={n} aria-current={active ? "step" : undefined} style={st}><b style={display}>{n}</b>{label}</li>;
  };
  const wide2 = step === 2;
  const primary: CSSProperties = { padding: `0 ${u(40)}` };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/[.78] p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={box} role="dialog" aria-modal="true" aria-labelledby="wiz-title"
        style={{ display: "flex", flexDirection: "column", boxSizing: "border-box", gap: u(wide2 ? 14 : 18), width: `min(${u(wide2 ? 1040 : 900)}, 100%)`, minHeight: wide2 ? `min(${u(624)}, 94dvh)` : undefined, maxHeight: "94dvh", overflowY: "auto",
          background: "#1B1540", borderRadius: u(44), padding: `${u(wide2 ? 28 : 32)} ${u(36)}`, boxShadow: "0 0 0 3px #3A2F82" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flex: "none" }}>
          <ol aria-label="Étapes" style={{ display: "flex", gap: u(10), margin: 0, padding: 0, listStyle: "none" }}>{steps.map((l, k) => chip(k + 1, l))}</ol>
          <button type="button" onClick={onClose} aria-label="Fermer" className="btn-icon" style={{ width: `max(44px, ${u(48)})`, height: `max(44px, ${u(48)})` }}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#F6F3FF" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
        {step === 1 && (
          <>
            <h2 id="wiz-title" tabIndex={-1} style={{ ...display, margin: 0, fontSize: fz(40), fontWeight: 800, outline: "none" }}>Choisis un jeu</h2>
            <div role="group" aria-label="Jeu" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: u(14) }}>
              {([["quiz", "Questions à choix, vite et juste."], ["uyw", "Écris, vote, rigole."], ["blindtest", "Devine le morceau."], ["whoismost", "Vote pour qui correspond le mieux."]] as const).map(([g, d]) => view.games.includes(g) && (
                <button key={g} type="button" aria-pressed={pick === g} onClick={() => setPick(g)}
                  style={{ display: "grid", alignContent: "start", gap: u(4), borderRadius: u(28), padding: `${u(20)} ${u(24)}`, background: "#271E5E", border: 0, color: "#F6F3FF", textAlign: "left", cursor: "pointer", boxShadow: pick === g ? "0 0 0 3px #C6FF3D" : "none" }}>
                  <span style={{ ...display, fontSize: fz(28), fontWeight: 800, lineHeight: 1.1 }}>{gameLabel(g)}{pick === g && <span className="sr-only"> (sélectionné)</span>}</span>
                  <span style={{ fontSize: fz(17), color: "#C4BCEE" }}>{d}</span>
                </button>
              ))}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: u(12), marginTop: "auto" }}>
              <button type="button" onClick={onClose} className="d-ghost">‹ Retour</button>
              <button type="button" disabled={!pick} onClick={() => (isQuiz || isBlind || isWho || isUyw ? setStep(2) : launch())} className="d-lime" style={primary}>{isQuiz || isBlind || isWho || isUyw ? `Sélectionner ${gameLabel(pick)}` : `Lancer ${gameLabel(pick)} ›`}</button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            {isUyw ? <><h2 id="wiz-title" tabIndex={-1} style={{ ...display, margin: 0, fontSize: fz(40), fontWeight: 800, outline: "none" }}>{tu.settings}</h2><UywSetup o={uyw} players={groupSize} /></> : isWho ? <><h2 id="wiz-title" tabIndex={-1} style={{ ...display, margin: 0, fontSize: fz(40), fontWeight: 800, outline: "none" }}>{tw.chooseMode}</h2><WhoSetup o={who} players={groupSize} /></> : isBlind ? <ThemeStep o={blind} blind /> : <ThemeStep o={quiz} />}
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: u(12), flex: "none" }}>
              <button type="button" onClick={() => setStep(1)} className="d-ghost">‹ Retour</button>
              <button type="button" disabled={(isWho || isUyw) && groupSize < 3} onClick={() => (isBlind || isWho || isUyw ? launch() : setStep(3))} className="d-lime" style={primary}>{isBlind ? `${tb.launch} ›` : isUyw ? `${tu.launch} ›` : isWho ? `${tw.launch} ›` : `Sélectionner ${themeName} ›`}</button>
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <h2 id="wiz-title" tabIndex={-1} style={{ ...display, margin: 0, fontSize: fz(40), fontWeight: 800, outline: "none" }}>{isBlind ? tb.settings : "Quiz : réglages"}</h2>
            <div style={{ display: "flex", alignItems: "center", gap: u(16), background: "#271E5E", borderRadius: u(24), padding: `${u(12)} ${u(16)} ${u(12)} ${u(20)}` }}>
              <span aria-hidden style={{ fontSize: `max(28px, ${u(40)})`, lineHeight: 1 }}>{themeEmoji}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: fz(15), color: "#C4BCEE" }}>{tq.theme}</p>
                <p style={{ ...display, margin: 0, fontSize: fz(24), fontWeight: 800, overflowWrap: "anywhere" }}>{themeName} · {themeCount} {unit}{themeCount > 1 ? "s" : ""}</p>
              </div>
              <button type="button" onClick={() => setStep(2)} className="d-ghost" style={{ height: `max(44px, ${u(44)})`, padding: `0 ${u(22)}`, fontSize: fz(17) }}>Changer</button>
            </div>
            <p style={{ margin: 0, fontSize: fz(16), color: "#C4BCEE" }}>{isBlind ? tb.settingsNote : "Chaque question s’affiche 5 s seule, puis les options apparaissent et le chrono démarre."}</p>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: u(12), marginTop: "auto" }}>
              <button type="button" onClick={() => setStep(2)} className="d-ghost">‹ Retour</button>
              <button type="button" onClick={launch} className="d-lime" style={primary}>{isBlind ? `${tb.launch} ›` : "Lancer le quiz ›"}</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/** Bouton « Réactions » de l'animateur (HostLobby) : ouvre la barre d'emojis au-dessus de la barre du bas. */
function ReactionsButton() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); ref.current?.querySelector("button")?.focus(); } };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <span ref={ref} style={{ position: "relative", order: -2, display: "inline-flex" }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={t.reactions} title={t.reactions} aria-expanded={open} aria-haspopup="true" className="d-icon">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#F6F3FF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M8 14c1 2 3 3 4 3s3-1 4-3" /><path d="M9 9.5h.01M15 9.5h.01" /></svg>
      </button>
      {open && (
        <div style={{ position: "absolute", right: 0, bottom: "calc(100% + 10px)", zIndex: 30, width: `min(${REACTIONS.length * 52 + 16}px, 90vw)`, boxSizing: "border-box", padding: 8, background: "#271E5E", borderRadius: 28, boxShadow: "0 0 0 3px #3A2F82" }}>
          <EmojiBar flat />
        </div>
      )}
    </span>
  );
}

/** Boutons de l'animateur pendant le quiz sur grand écran (HostLecture / HostQuestion / HostReveal). */
function HostQuizControls({ view }: { view: RoomView }) {
  const g = view.game?.view as QuizViewData | undefined;
  if (!g || g.phase === "done") return null;
  const send = () => conn.send({ t: "host.cmd", name: "skip" });
  if (g.phase === "summary") return <button type="button" onClick={send} className="d-ghost" style={{ order: 1 }}>Passer les résultats</button>;
  if (g.phase === "intro") return <button type="button" onClick={send} className="d-lime" style={{ order: 1 }}>{tq.showOptions} ›</button>;
  if (g.phase === "question") return <button type="button" onClick={send} className="d-ghost" style={{ order: 1 }}>{tq.skip}</button>;
  const last = g.index + 1 >= g.total;
  return <button type="button" onClick={() => conn.send({ t: "host.cmd", name: "next" })} className="d-lime" style={{ order: 1 }}>{last ? tq.seeResults : tq.next} ›</button>;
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
    <span ref={ref} style={{ position: "relative", order: -1, display: "inline-flex" }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Plus d’actions" title="Plus d’actions" aria-expanded={open} aria-haspopup="true" className="d-icon">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="#F6F3FF" aria-hidden><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </button>
      {open && (
        <div role="group" aria-label={t.kickTitle} style={{ position: "absolute", left: 0, bottom: "calc(100% + 10px)", zIndex: 30, width: "min(320px, 90vw)", maxHeight: "50vh", overflowY: "auto", boxSizing: "border-box", padding: 8, background: "#271E5E", borderRadius: 24, boxShadow: "0 0 0 3px #3A2F82", display: "grid", gap: 4 }}>
          <p style={{ margin: 0, padding: "6px 12px", fontSize: 15, fontWeight: 700, color: "#C4BCEE" }}>{t.kickTitle}</p>
          {others.map((p) => (
            <button key={p.playerId} type="button" onClick={() => { setOpen(false); setTarget(p); }} aria-label={`${t.kick} ${p.pseudo}`}
              style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "4px 12px 4px 6px", border: 0, borderRadius: 999, background: "transparent", color: "#F6F3FF", fontSize: 18, fontWeight: 700, textAlign: "left", cursor: "pointer" }}>
              <Avatar seed={p.avatar} size={36} /><span style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.pseudo}</span><span aria-hidden style={{ color: "#FF8FB8", fontSize: 15 }}>{t.kick}</span>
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

/** Contrôles de l'admin : choix du jeu, lancement, verrouillage, retour au lobby, exclusion. `wide` = barre du bas du grand écran. */
export function AdminPanel({ view, wide }: { view: RoomView; wide?: boolean }) {
  const game = view.selectedGame;
  const others = view.players.filter((p) => p.playerId !== view.you.playerId);
  const row = wide ? "flex flex-wrap items-center gap-3" : "grid gap-3";
  const btn = wide ? "px-6 py-3 text-lg" : "px-5 py-3 text-lg";
  const quiz = useQuizOptions();
  const blind = useBlindOptions();
  const [wizard, setWizard] = useState(false);
  const lockLabel = view.locked ? t.unlock : t.lock;
  const lockBtn = (
    <button type="button" onClick={() => conn.send({ t: "host.lock", locked: !view.locked })} aria-label={`${t.lock} la room`} title={`${t.lock} la room`} aria-pressed={view.locked} className={`d-icon ${view.locked ? "ring-2 ring-lime" : ""}`} style={{ order: -3 }}>
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#F6F3FF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="11" width="14" height="10" rx="2" />{view.locked ? <path d="M8 11V8a4 4 0 0 1 8 0v3" /> : <path d="M8 11V8a4 4 0 0 1 7.5-2" />}</svg>
    </button>
  );
  if (wide) {
    // `display: contents` : les boutons se rangent directement dans la barre du bas, dans l'ordre des maquettes (CSS `order`).
    return (
      <div style={{ display: "contents" }}>
        {view.phase === "lobby" && (
          <>
            {lockBtn}
            {view.mode === "host" && <ReactionsButton />}
            <button type="button" onClick={() => setWizard(true)} className="d-lime" style={{ order: 1 }}>{game ? "Changer de jeu" : "Choisir un jeu"} ›</button>
            {wizard && <WideWizard view={view} quiz={quiz} onClose={() => setWizard(false)} />}
          </>
        )}
        {view.phase === "playing" && view.game?.id === "quiz" && <HostQuizControls view={view} />}
        {view.phase === "playing" && view.game?.id === "blindtest" && <BlindHostControls view={view} wide />}
        {view.phase === "playing" && view.game?.id === "whoismost" && <WhoHostControls view={view} wide />}
        {view.phase === "playing" && view.game?.id === "uyw" && <UywHostControls view={view} wide />}
        {view.phase !== "lobby" && <MoreMenu view={view} />}
        {view.phase === "playing" && (
          <button type="button" onClick={() => conn.send({ t: "host.lobby" })} aria-label={t.backToLobby} title={t.backToLobby} className="d-icon" style={{ order: -1 }}><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#F6F3FF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /></svg></button>
        )}
        {view.phase === "results" && (
          <button type="button" onClick={() => conn.send({ t: "host.lobby" })} className="d-lime" style={{ order: 1 }}>{t.backToLobby}</button>
        )}
      </div>
    );
  }
  return (
    <div className={row}>
      {view.phase === "lobby" && (
        <>
          <div className="grid min-h-[8rem] place-items-center gap-1 rounded-[32px] border-[3px] border-dashed border-line p-4 text-center">
            <span className="font-display text-[1.75rem] font-extrabold leading-tight">{game ? gameLabel(game) : "Aucun jeu choisi"}</span>
            <span className="text-base text-soft">{game ? "Jeu sélectionné" : "Quiz, blind test ou Use Your Words"}</span>
          </div>
          <button onClick={() => setWizard(true)} className="btn-lime min-h-16 text-2xl">{game ? "Changer de jeu" : "Choisir un jeu"} ›</button>
          {game && game !== "demo" && <button onClick={() => (game === "whoismost" || game === "uyw" ? setWizard(true) : conn.send({ t: "host.start", game, options: game === "quiz" ? quiz.options : game === "blindtest" ? blind.options : { rounds: 3 } }))} className="btn-lime min-h-14 text-xl">{t.launch.replace("{game}", gameLabel(game))} ›</button>}
          <button onClick={() => conn.send({ t: "host.lock", locked: !view.locked })} className="btn-ghost min-h-[52px] px-5">{lockLabel}</button>
          {wizard && <HostWizard view={view} quiz={quiz} phone onClose={() => setWizard(false)} />}
        </>
      )}
      {view.phase === "playing" && view.game?.id === "quiz" && <QuizHostControls view={view} />}
      {view.phase === "playing" && view.game?.id === "blindtest" && <BlindHostControls view={view} />}
      {view.phase === "playing" && view.game?.id === "whoismost" && <WhoHostControls view={view} />}
      {view.phase === "playing" && view.game?.id === "uyw" && <UywHostControls view={view} />}
      {view.phase === "playing" && (
        <button onClick={() => conn.send({ t: "host.lobby" })} className={`btn-ghost ${btn}`}>{t.backToLobby}</button>
      )}
      {view.phase === "results" && (
        <button onClick={() => conn.send({ t: "host.lobby" })} className={`btn-lime ${btn}`}>{t.backToLobby}</button>
      )}
      {others.map((p) => (
        <button key={p.playerId} onClick={() => conn.send({ t: "host.kick", playerId: p.playerId })} className="btn-soft min-h-11 px-3 text-left text-sm">{t.kick} {p.pseudo}</button>
      ))}
    </div>
  );
}

/**
 * Affichage principal plein écran (toute la hauteur et la largeur) : TV, écran de l'animateur (mode host)
 * ou écran de chacun en distanciel. `children` = contrôles, placés dans la barre du bas (maquettes Host*).
 */
/** Grand écran (ordinateur, tablette, TV) ou téléphone : décidé par la TAILLE de l'appareil, jamais par le mode de la room. */
export const WIDE_QUERY = "(min-width: 768px) and (min-height: 421px)";
export function useWide(): boolean {
  const [wide, setWide] = useState(() => matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const m = matchMedia(WIDE_QUERY);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

export function DisplayRoom({ view, status, children }: { view: RoomView; status: string; children?: ReactNode }) {
  const wide = useWide();
  // Ordinateur, tablette, TV : mise en page des maquettes ; très petit écran (distanciel sur téléphone) : version compacte ci-dessous.
  if (wide) return (<><EmojiLayer players={view.players} /><StageRoom view={view} status={status}>{children}</StageRoom></>);
  const isHost = view.you.role === "host";
  const text = view.phase === "playing" ? (view.game?.id === "quiz" ? quizStatus(view) : view.game?.id === "blindtest" ? blindStatus(view) : view.game?.id === "whoismost" ? whoStatus(view) : view.game?.id === "uyw" ? uywStatus(view) : null) : null;
  return (
    <div className="flex h-dvh w-full flex-col gap-[1.5vmin] overflow-hidden p-[2vmin]"
      style={{ paddingBottom: "max(2vmin, env(safe-area-inset-bottom))", paddingLeft: "max(2vmin, env(safe-area-inset-left))", paddingRight: "max(2vmin, env(safe-area-inset-right))", paddingTop: "max(2vmin, env(safe-area-inset-top))" }}>
      <EmojiLayer players={view.players} />
      {status !== "open" && <p className="shrink-0 text-center font-bold text-amber">{t.reconnecting}</p>}
      {view.phase === "lobby" && <JoinBanner view={view} size="tv" />}
      <section className="min-h-0 flex-1">
        {view.phase === "lobby" && <div className="h-full overflow-hidden"><PlayerGrid players={view.players} hostId={view.hostId} big /></div>}
        {view.phase === "playing" && <div className="flex h-full min-h-0 items-stretch justify-center overflow-hidden"><GameView view={view} big /></div>}
        {view.phase === "results" && <div className="h-full overflow-y-auto"><Results view={view} big /></div>}
      </section>
      {view.phase === "lobby" && view.mode === "host" && isHost && (
        <p className="mx-auto flex shrink-0 items-center gap-3 rounded-full bg-card px-[2.4vmin] py-[1vmin] text-center text-[clamp(.85rem,2.2vmin,1.5rem)] text-soft">
          <svg aria-hidden viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#C6FF3D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>
          <span>Tu es l’animateur : pour jouer aussi, rejoins avec ton téléphone et le code <b className="text-[#F6F3FF]">{view.code}</b>.</span>
        </p>
      )}
      <div role="status" aria-live="polite" className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[28px] bg-panel py-[1vmin] pl-[2.4vmin] pr-[1.2vmin] font-bold sm:rounded-full">
        <div className="flex min-w-0 flex-wrap items-center gap-[1.2vmin] text-[clamp(.95rem,2.8vmin,2.1rem)]">
          <span className="chip-room whitespace-nowrap text-[.8em]">{t.roomLabel} {view.code}</span>
          <span className="chip-mode whitespace-nowrap text-[.8em]">{t.modeLabels[view.mode]}</span>
          <span className="min-w-0">{text ?? phaseText(view, isHost)}</span>
        </div>
        {children && <div className="flex flex-wrap items-center justify-end gap-3">{children}</div>}
      </div>
    </div>
  );
}
