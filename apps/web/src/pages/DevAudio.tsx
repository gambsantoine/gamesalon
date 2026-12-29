import { useEffect, useRef, useState } from "react";
import { playWwSound, previewLoop, previewSound, setAmbience, setMuted, unlockAudio, useSoundState, type SoundName } from "../sound";
import { sfxFile } from "../ww/sfx";
import { TEXTS } from "../ww/text";
import { say, stopVoice, voiceFile } from "../ww/voice";
import type { PackName } from "../soundSynth";
import { Timer } from "../Timer";

/**
 * Outils de test audio du laboratoire /dev :
 *  - `DevSounds`  : panneau pour réécouter chaque son du jeu (bips, alarme, fanfare…), dans /dev ;
 *  - `DevMusic`   : page /dev/music, chargement d'une musique par URL et saut à 1:00 (même principe que stream_v2.py :
 *                   le navigateur demande des plages d'octets `Range`, la source doit les accepter pour pouvoir se placer à 1:00).
 */

const SOUNDS: { name: SoundName; label: string; rate?: number }[] = [
  { name: "intro", label: "Intro" },
  { name: "go", label: "Go" },
  { name: "tick", label: "Bip décompte" },
  { name: "tick", label: "Bip décompte (rapide ×1,64)", rate: 1.64 },
  { name: "tickLast", label: "Dernier bip ×1,64", rate: 1.64 },
  { name: "timeUp", label: "Alarme fin du chrono" },
  { name: "right", label: "Bonne réponse" },
  { name: "wrong", label: "Mauvaise réponse" },
  { name: "recap", label: "Récap" },
  { name: "first", label: "Premier" },
  { name: "fanfare", label: "Fanfare" },
];

const btn = "min-h-11 rounded-xl bg-[#271E5E] px-4 py-2 text-left font-bold active:scale-95";

const STYLES: { id: PackName; label: string }[] = [
  { id: "plateau", label: "Plateau TV (en jeu)" }, { id: "arcade", label: "Arcade" }, { id: "doux", label: "Doux (ancien)" },
];

function StylePicker({ pack, onPick }: { pack: PackName; onPick: (p: PackName) => void }) {
  return (
    <div role="radiogroup" aria-label="Style de sons" className="mb-3 flex flex-wrap gap-2">
      {STYLES.map((s) => <button key={s.id} type="button" role="radio" aria-checked={pack === s.id} onClick={() => onPick(s.id)} className={`${btn} ${pack === s.id ? "!bg-lime text-ink" : ""}`}>{s.label}</button>)}
    </div>
  );
}

export function DevSounds({ pack = "plateau" }: { pack?: PackName }) {
  const { muted } = useSoundState();
  const [last, setLast] = useState("");
  const play = (name: SoundName, label: string, rate = 1) => {
    unlockAudio();
    // L'AudioContext démarre au premier geste : on laisse un instant avant de jouer.
    setTimeout(() => { previewSound(pack, name, 0, rate); setLast(`${label} · ${new Date().toLocaleTimeString()}`); }, 60);
  };
  const countdown = () => {
    unlockAudio();
    setTimeout(() => {
      [5, 4, 3, 2, 1].forEach((n, i) => previewSound(pack, n === 1 ? "tickLast" : "tick", i * 1, 1 + i * 0.16));
      previewSound(pack, "timeUp", 5);
      setLast("Décompte 5→1 puis alarme");
    }, 60);
  };
  return (
    <section aria-label="Test des sons" className="mt-3 rounded-2xl bg-[#1B1540] p-4">
      <h2 className="font-display text-xl font-extrabold">Sons du jeu</h2>
      <p className="text-sm text-soft">Chaque bouton joue le son réel du jeu (bus maître + limiteur). Le volume de l’appareil reste réglé de votre côté.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {SOUNDS.map((s) => <button key={s.label} type="button" onClick={() => play(s.name, s.label, s.rate)} className={btn}>{s.label}</button>)}
        <button type="button" onClick={countdown} className={`${btn} bg-lime text-ink`}>Décompte 5 → 1 + alarme</button>
      </div>
      <label className="mt-3 flex items-center gap-2 font-bold"><input type="checkbox" checked={muted} onChange={(e) => setMuted(e.target.checked)} /> Son coupé (muet)</label>
      <p role="status" className="mt-2 min-h-5 text-sm text-soft">{last && `Dernier son : ${last}`}</p>
      <a href="/dev/music" className="mt-1 inline-block font-bold underline">Tester le chargement d’une musique par URL →</a>
    </section>
  );
}

const WW_SFX = ["night", "dawn", "howl", "death", "vote"] as const;
const SAY_KEYS = Object.keys(TEXTS).filter((k) => k.startsWith("ww.say."));

/** Loup-Garou : effets (fichier ou synthèse), ambiances, et chaque phrase du narrateur (fichier enregistré ou voix du navigateur). */
function WwSounds() {
  const [amb, setAmb] = useState<"night" | "day" | null>(null);
  useEffect(() => () => { setAmbience(null); stopVoice(); }, []);
  const go = (f: () => void) => { unlockAudio(); setTimeout(f, 60); };
  const ambience = (k: "night" | "day" | null) => go(() => { setAmbience(k); setAmb(k); });
  const fx = (n: (typeof WW_SFX)[number]) => go(() => {
    const url = sfxFile(n);
    if (url) void new Audio(url).play(); else if (n !== "night") playWwSound(n);
  });
  return (
    <section aria-label="Sons du Loup-Garou" className="mt-3 rounded-2xl bg-[#1B1540] p-4">
      <h2 className="font-display text-xl font-extrabold">Loup-Garou</h2>
      <p className="text-sm text-soft">Effets : « fichier » = ton enregistrement (ww/sfx), sinon synthèse. Phrases : « fichier » = ww/voice, sinon voix du navigateur.</p>
      <h3 className="mt-3 font-bold">Effets</h3>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {WW_SFX.map((n) => <button key={n} type="button" onClick={() => fx(n)} className={btn}>{n} <span className="text-xs text-soft">· {sfxFile(n) ? "fichier" : n === "night" ? "aucun" : "synthèse"}</span></button>)}
      </div>
      <h3 className="mt-3 font-bold">Ambiance (boucle)</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => ambience("night")} className={`${btn} ${amb === "night" ? "!bg-lime text-ink" : ""}`}>Nuit</button>
        <button type="button" onClick={() => ambience("day")} className={`${btn} ${amb === "day" ? "!bg-lime text-ink" : ""}`}>Jour</button>
        <button type="button" onClick={() => ambience(null)} className={btn}>Arrêt</button>
        <button type="button" onClick={() => go(() => { setAmbience(amb ?? "night", true); setTimeout(() => setAmbience(amb ?? "night", false), 3000); })} className={btn}>Test : musique baissée 3 s (pendant la voix)</button>
      </div>
      <h3 className="mt-3 font-bold">Phrases du narrateur ({SAY_KEYS.length})</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {SAY_KEYS.map((k) => (
          <button key={k} type="button" onClick={() => go(() => { stopVoice(); say(TEXTS[k]!, k); })} className={btn}>
            <span className="text-xs text-soft">{k.replace("ww.say.", "")} · {voiceFile(k) ? "fichier" : "navigateur"}</span><br />{TEXTS[k]}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => { stopVoice(); setAmbience(null); setAmb(null); }} className={`${btn} mt-3`}>Tout arrêter</button>
    </section>
  );
}

/** Une question simulée : intro, chrono visible avec les « tocs » des 5 dernières secondes, gong de fin, puis le verdict (mêmes délais qu'en jeu). */
function Simulation({ pack }: { pack: PackName }) {
  const [run, setRun] = useState<{ endsAt: number; total: number; right: boolean } | null>(null);
  const [state, setState] = useState("Prêt");
  const [music, setMusic] = useState(false);
  const timers = useRef<number[]>([]);
  const loop = useRef<() => void>(() => {});
  const stop = () => { timers.current.forEach(clearTimeout); timers.current = []; loop.current(); };
  useEffect(() => stop, []);
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  const start = (seconds: number, right: boolean) => {
    stop();
    unlockAudio();
    const total = seconds * 1000;
    setRun({ endsAt: Date.now() + total, total, right });
    setState("Question en cours…");
    later(60, () => { previewSound(pack, "go"); if (music) loop.current = previewLoop(seconds); });
    for (let s = Math.min(5, seconds - 1); s >= 1; s--) later(total - s * 1000, () => previewSound(pack, s === 1 ? "tickLast" : "tick", 0, 1 + (5 - s) * 0.16));
    later(total, () => { loop.current(); previewSound(pack, "timeUp"); previewSound(pack, right ? "right" : "wrong", 0.95); setState(right ? "Temps écoulé : bonne réponse" : "Temps écoulé : mauvaise réponse"); });
  };
  return (
    <section aria-label="Simulation de fin de chrono" className="rounded-2xl bg-[#1B1540] p-4">
      <h2 className="font-display text-xl font-extrabold">Fin du chrono</h2>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {run && <Timer key={run.endsAt} endsAt={run.endsAt} totalMs={run.total} active tone="active" variant="ring" size="7rem" />}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${btn} bg-lime text-ink`} onClick={() => start(8, true)}>8 s puis bonne réponse</button>
          <button type="button" className={btn} onClick={() => start(8, false)}>8 s puis mauvaise réponse</button>
          <button type="button" className={btn} onClick={() => start(20, true)}>20 s (question entière)</button>
        </div>
      </div>
      <label className="mt-3 flex items-center gap-2 font-bold"><input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} /> Avec fond sonore de suspense (proposition, pas encore en jeu)</label>
      <p role="status" className="mt-2 text-sm text-soft">{state}</p>
    </section>
  );
}

/** Page /dev/sons : la simulation de fin de chrono, puis chaque son un par un. */
export function DevSons() {
  const [pack, setPack] = useState<PackName>("plateau");
  return (
    <main className="mx-auto min-h-dvh max-w-3xl p-4">
      <h1 className="mb-3 font-display text-3xl font-extrabold">Test des sons</h1>
      <StylePicker pack={pack} onPick={setPack} />
      <Simulation pack={pack} />
      <DevSounds pack={pack} />
      <WwSounds />
    </main>
  );
}

type Mode = "direct" | "relay" | "itunes" | "youtube";
const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "—");
const ranges = (r: TimeRanges) => Array.from({ length: r.length }, (_, i) => `${fmt(r.start(i))}–${fmt(r.end(i))}`).join(", ") || "aucune";
const SKIP = 60;

export function DevMusic() {
  const [mode, setMode] = useState<Mode>("direct");
  const [input, setInput] = useState("");
  const [src, setSrc] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  const player = useRef<HTMLAudioElement>(null);
  const add = (m: string) => setLog((l) => [`${new Date().toLocaleTimeString()} · ${m}`, ...l].slice(0, 40));

  useEffect(() => {
    const a = player.current;
    if (!a) return;
    const names = ["loadstart", "loadedmetadata", "canplay", "playing", "pause", "seeking", "seeked", "waiting", "stalled", "ended", "error"] as const;
    const on = (e: Event) => {
      const err = a.error ? ` (code ${a.error.code}${a.error.message ? ` : ${a.error.message}` : ""})` : "";
      add(e.type + (e.type === "error" ? err : e.type === "seeked" ? ` → ${fmt(a.currentTime)}` : ""));
      setTick((t) => t + 1);
    };
    const refresh = () => setTick((t) => t + 1);
    const soft = ["timeupdate", "progress", "durationchange"];
    names.forEach((n) => a.addEventListener(n, on));
    soft.forEach((n) => a.addEventListener(n, refresh));
    return () => { names.forEach((n) => a.removeEventListener(n, on)); soft.forEach((n) => a.removeEventListener(n, refresh)); };
  }, []);

  const urlFor = (m: Mode, v: string) => (m === "direct" ? v : m === "relay" ? `/api/dev/audio?url=${encodeURIComponent(v)}` : `/api/dev/audio?q=${encodeURIComponent(v)}`);
  const load = async () => {
    const v = input.trim();
    if (!v) return;
    if (mode === "youtube") {
      add("yt-dlp : résolution du lien…");
      try {
        const r = await fetch(`/api/dev/yt/info?url=${encodeURIComponent(v)}`);
        const d = await r.json();
        if (!r.ok) { add(`yt-dlp : ${d.error ?? `erreur ${r.status}`}`); return; }
        setSrc(`/api/dev/yt/audio/${d.id}`);
        add(`yt-dlp OK : « ${d.title} » · ${fmt(d.duration)} → lecture par /api/dev/yt/audio/${d.id}`);
      } catch (e) { add(`yt-dlp : ${String(e)}`); }
      return;
    }
    const u = urlFor(mode, v);
    setSrc(u);
    add(`chargement (${mode}) : ${mode === "direct" ? v : u}`);
  };
  // Même logique que stream_v2.py : si la musique est plus courte, on va juste avant la fin.
  const jump = () => {
    const a = player.current;
    if (!a || !a.getAttribute("src")) return;
    const go = () => {
      const max = Number.isFinite(a.duration) ? Math.max(a.duration - 1, 0) : SKIP;
      a.currentTime = Math.min(SKIP, max);
      add(`saut demandé → ${fmt(a.currentTime)}`);
    };
    if (a.readyState >= 1) go(); else a.addEventListener("loadedmetadata", go, { once: true });
    a.play().catch((e) => add(`lecture refusée : ${e?.name ?? e}`));
  };
  const ytVersion = async () => {
    try { const r = await fetch("/api/dev/yt/version"); const d = await r.json(); add(r.ok ? `yt-dlp ${d.version} · ${d.runtimes}` : `yt-dlp : ${d.error}`); }
    catch (e) { add(`yt-dlp : ${String(e)}`); }
  };
  const nudge = (d: number) => { const a = player.current; if (a) a.currentTime = Math.max(0, a.currentTime + d); };
  const probe = async () => {
    if (!src) return;
    try {
      const r = await fetch(src, { headers: { Range: "bytes=0-0" } });
      add(`Range 0-0 → HTTP ${r.status} · Content-Range ${r.headers.get("content-range") ?? "—"} · Accept-Ranges ${r.headers.get("accept-ranges") ?? "—"} · ${r.headers.get("content-type") ?? "?"}`);
      await r.body?.cancel();
    } catch (e) { add(`sonde Range impossible (${mode === "direct" ? "CORS probable : utilisez le mode relais" : String(e)})`); }
  };

  const a = player.current;
  void tick;
  return (
    <div className="min-h-screen bg-[#0F0B24] p-4 text-white" style={{ overflow: "auto" }}>
      <a href="/dev" className="text-sm underline">← Laboratoire /dev</a>
      <h1 className="mt-1 font-display text-2xl font-extrabold">Test de chargement musique par URL</h1>
      <p className="text-sm text-soft">Se placer à 1:00 demande une source qui accepte les plages d’octets (<code>Range</code>), comme le relais du blind test. Les modes « relais », « iTunes » et « YouTube » passent par le serveur (<code>SALON_DEV_TOOLS=1</code>) ; YouTube utilise <code>yt-dlp</code> installé sur le serveur : outil de test uniquement, hors du jeu.</p>
      <div className="mt-3 flex max-w-3xl flex-col gap-2">
        <fieldset className="flex flex-wrap gap-4 font-bold">
          <legend className="sr-only">Mode de chargement</legend>
          {([["direct", "Direct (navigateur)"], ["relay", "Relais serveur (URL)"], ["itunes", "Recherche iTunes (aperçu 30 s)"], ["youtube", "Lien YouTube (yt-dlp)"]] as [Mode, string][]).map(([m, l]) => (
            <label key={m} className="flex items-center gap-2"><input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />{l}</label>
          ))}
        </fieldset>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} aria-label="Adresse de la musique"
          placeholder={mode === "itunes" ? "Artiste titre (ex. Daft Punk Get Lucky)" : mode === "youtube" ? "https://www.youtube.com/watch?v=…" : "https://exemple.com/musique.mp3"} className="min-h-11 rounded-xl bg-[#271E5E] px-4 text-base text-white placeholder:text-soft" />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={load} className="min-h-11 rounded-xl bg-lime px-5 font-extrabold text-ink">Charger</button>
          <button type="button" onClick={jump} className={btn}>Aller à 1:00</button>
          <button type="button" onClick={() => nudge(-10)} className={btn}>−10 s</button>
          <button type="button" onClick={() => nudge(10)} className={btn}>+10 s</button>
          <button type="button" onClick={probe} className={btn}>Sonde Range</button>
          <button type="button" onClick={ytVersion} className={btn}>Tester yt-dlp</button>
        </div>
        <audio ref={player} src={src || undefined} controls preload="metadata" className="w-full" />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-2xl bg-[#1B1540] p-3 text-sm">
          <dt className="text-soft">Position</dt><dd>{a ? `${fmt(a.currentTime)} (${a.currentTime.toFixed(1)} s)` : "—"}</dd>
          <dt className="text-soft">Durée</dt><dd>{a ? fmt(a.duration) : "—"}</dd>
          <dt className="text-soft">Déplaçable (seekable)</dt><dd>{a ? ranges(a.seekable) : "—"}</dd>
          <dt className="text-soft">Tampon (buffered)</dt><dd>{a ? ranges(a.buffered) : "—"}</dd>
          <dt className="text-soft">readyState / réseau</dt><dd>{a ? `${a.readyState} / ${a.networkState}` : "—"}</dd>
        </dl>
        <h2 className="font-display text-lg font-extrabold">Journal</h2>
        <ul className="max-h-72 overflow-auto rounded-2xl bg-[#1B1540] p-3 font-mono text-xs">
          {log.length === 0 ? <li className="text-soft">Rien pour l’instant.</li> : log.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      </div>
    </div>
  );
}
