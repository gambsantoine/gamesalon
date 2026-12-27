import { DevSounds } from "./DevAudio";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ROLES, SCENARIOS, TEXT_MODES, type Role, type Scenario, type TextMode } from "../dev/mock";

/**
 * /dev — laboratoire d'écrans (développement) : affiche l'application réelle dans des cadres à la taille exacte de vrais
 * appareils (téléphones, tablettes, ordinateurs, TV), en portrait/paysage, mis à l'échelle pour tenir à l'écran.
 * Chaque cadre est un vrai navigateur imbriqué (iframe) : media queries, vw/vh/dvh, clavier de saisie, tout est réel.
 * Mode « Écran simulé » : écrans de jeu (lobby, quiz, blind test, résultats) avec de fausses données, sans serveur ; la graine
 * fait varier question, choix, joueurs et scores, et le mode de texte pousse les limites (textes longs, 24 joueurs, scores à 5 chiffres).
 * Mode « Page » : n'importe quelle adresse de l'application (/play, /link, /tv, /room/ID…).
 * Disponible en local (localhost, *.localtest.me, adresses privées) ou en build de développement.
 */
interface Device { id: string; name: string; w: number; h: number; kind: "phone" | "tablet" | "desktop" | "tv" }
const DEVICES: Device[] = [
  { id: "se1", name: "Petit Android / iPhone SE 1", w: 320, h: 568, kind: "phone" },
  { id: "a360", name: "Android 360×640", w: 360, h: 640, kind: "phone" },
  { id: "s25", name: "Galaxy S25 (maquette)", w: 360, h: 780, kind: "phone" },
  { id: "se", name: "iPhone SE / 8", w: 375, h: 667, kind: "phone" },
  { id: "i14", name: "iPhone 14 / 15", w: 390, h: 844, kind: "phone" },
  { id: "i15", name: "iPhone 15 Pro", w: 393, h: 852, kind: "phone" },
  { id: "i16", name: "iPhone 16 Pro (maquette)", w: 402, h: 874, kind: "phone" },
  { id: "p7", name: "Pixel 7", w: 412, h: 915, kind: "phone" },
  { id: "i16m", name: "iPhone Pro Max", w: 430, h: 932, kind: "phone" },
  { id: "fold", name: "Pliable ouvert / mini-tablette", w: 600, h: 960, kind: "tablet" },
  { id: "ipad", name: "iPad", w: 768, h: 1024, kind: "tablet" },
  { id: "ipadl", name: "iPad paysage", w: 1024, h: 768, kind: "tablet" },
  { id: "lap", name: "Portable 1366×768", w: 1366, h: 768, kind: "desktop" },
  { id: "mac", name: "Ordinateur 1440×900 (maquette)", w: 1440, h: 900, kind: "desktop" },
  { id: "tv720", name: "TV 1280×720 (maquette)", w: 1280, h: 720, kind: "tv" },
  { id: "fhd", name: "Full HD 1920×1080", w: 1920, h: 1080, kind: "tv" },
  { id: "qhd", name: "QHD 2560×1440", w: 2560, h: 1440, kind: "tv" },
  { id: "uhd", name: "TV 4K 3840×2160", w: 3840, h: 2160, kind: "tv" },
];
const PAGES: [string, string][] = [
  ["/", "Accueil"], ["/play", "/play (rejoindre)"], ["/link", "/link (associer une TV)"], ["/tv", "/tv (écran de salon)"],
  ["/dev/screen?page=tv-pair", "/tv : code d’association (simulé)"], ["/dev/screen?page=tv-wait", "/tv : connexion en cours (simulé)"],
];
const PRESETS: { label: string; ids: string[] }[] = [
  { label: "Téléphones", ids: ["se1", "a360", "s25", "se", "i14", "i16", "p7", "i16m"] },
  { label: "Petit + grand téléphone + tablette", ids: ["se1", "i16m", "fold"] },
  { label: "Grands écrans", ids: ["lap", "mac", "tv720", "fhd"] },
  { label: "Tout", ids: DEVICES.map((d) => d.id) },
];

/** Le serveur décide (SALON_DEV_TOOLS=1 et pas de production) : sans son accord, les pages /dev n'existent pas. */
export function DevGate({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/dev/enabled").then((r) => r.json()).then((j: { enabled?: boolean }) => setOk(j.enabled === true), () => setOk(false));
  }, []);
  return <>{ok === null ? null : ok ? children : fallback}</>;
}

const GROUPS: [string, (id: string) => boolean][] = [
  ["Lobby et choix", (id) => id.startsWith("lobby") || id.startsWith("choosing") || id === "results"], ["Quiz", (id) => id.startsWith("quiz")],
  ["Blind test", (id) => id.startsWith("blind")], ["Le Grand Vote", (id) => id.startsWith("who-")],
  ["Use Your Words", (id) => id.startsWith("uyw-")], ["Undercover", (id) => id.startsWith("uc-")], ["Loup-Garou (?n=6|12|20)", (id) => id.startsWith("ww-")],
];

/** Tous les liens de test au même endroit : outils, puis chaque écran de chaque jeu en plein écran, par rôle. */
function TestLinks() {
  const link = "rounded-full bg-[#271E5E] px-3 py-1 font-bold hover:bg-violet";
  return (
    <details open className="mt-3 rounded-2xl bg-panel p-3 text-sm">
      <summary className="cursor-pointer font-bold">Liens de test</summary>
      <p className="mb-1 mt-2 font-bold text-soft">Outils</p>
      <div className="flex flex-wrap gap-2">
        {([["/dev/sons", "Sons"], ["/dev/music", "Musique (YouTube / iTunes)"], ["/tv", "TV (écran de salon)"], ["/play", "Rejoindre"], ["/link", "Associer une TV"], ["/", "Accueil"]] as const).map(([h, l]) => <a key={h} href={h} className={link}>{l}</a>)}
      </div>
      {GROUPS.map(([name, match]) => (
        <div key={name}>
          <p className="mb-1 mt-3 font-bold text-soft">{name}</p>
          <ul className="m-0 grid list-none gap-1 p-0">
            {SCENARIOS.filter((x) => match(x.id)).map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2">
                <span className="w-64">{x.label}</span>
                {ROLES.map((r) => <a key={r.id} href={`/dev/screen?${new URLSearchParams({ scenario: x.id, role: r.id })}`} target="_blank" rel="noreferrer" className={link}>{r.label.split(" (")[0]}</a>)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}

export function Dev() {
  const params = new URLSearchParams(location.search);
  const [page, setPage] = useState(params.get("page") ?? "/play");
  const [ids, setIds] = useState<string[]>((params.get("d") ?? "se1,a360,i14,i16m").split(",").filter(Boolean));
  const [landscape, setLandscape] = useState(params.get("l") === "1");
  const [zoom, setZoom] = useState(Number(params.get("z")) || 0); // 0 = ajusté automatiquement
  const [nonce, setNonce] = useState(0);
  const [sim, setSim] = useState(params.get("sim") !== "0");
  const [scenario, setScenario] = useState<Scenario>((params.get("s") as Scenario) ?? "quiz-question");
  const [role, setRole] = useState<Role>((params.get("r") as Role) ?? "player");
  const [text, setText] = useState<TextMode>((params.get("t") as TextMode) ?? "normal");
  const [seed, setSeed] = useState(Number(params.get("seed")) || Math.floor(Math.random() * 1e6));
  const src = sim ? `/dev/screen?${new URLSearchParams({ scenario, role, seed: String(seed), text })}` : page;
  const devices = useMemo(() => ids.map((i) => DEVICES.find((d) => d.id === i)).filter((d): d is Device => !!d), [ids]);
  const toggle = (id: string) => setIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const share = () => {
    const q = new URLSearchParams({ page, d: ids.join(","), l: landscape ? "1" : "0", sim: sim ? "1" : "0", s: scenario, r: role, t: text, seed: String(seed), ...(zoom ? { z: String(zoom) } : {}) });
    history.replaceState({}, "", `/dev?${q}`);
  };
  const auto = (w: number, h: number, phoneLike: boolean) => Math.min(1, (phoneLike ? 560 : 640) / h, 900 / w);

  return (
    <div className="min-h-screen bg-[#0F0B24] p-4 text-white" style={{ overflow: "auto" }}>
      <h1 className="font-display text-2xl font-extrabold">Laboratoire d’écrans <span className="text-sm font-normal text-soft">— rendu réel à la taille exacte de chaque appareil</span></h1>
      <TestLinks />
      <details className="mt-2"><summary className="cursor-pointer font-bold">Sons et musique (panneau de test)</summary><DevSounds /></details>
      <div className="mt-3 flex flex-wrap items-end gap-3 rounded-2xl bg-panel p-3 text-sm">
        <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={sim} onChange={(e) => setSim(e.target.checked)} /> Écran simulé (fausses données)</label>
        {sim && (<>
          <label className="flex flex-col gap-1">Écran
            <select value={scenario} onChange={(e) => setScenario(e.target.value as Scenario)} className="rounded-lg bg-[#0F0B24] px-3 py-2">{SCENARIOS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
          <label className="flex flex-col gap-1">Vu par
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-lg bg-[#0F0B24] px-3 py-2">{ROLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
          <label className="flex flex-col gap-1">Textes
            <select value={text} onChange={(e) => setText(e.target.value as TextMode)} className="rounded-lg bg-[#0F0B24] px-3 py-2">{TEXT_MODES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
          <label className="flex flex-col gap-1">Graine
            <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 1)} className="w-28 rounded-lg bg-[#0F0B24] px-3 py-2" /></label>
          <button onClick={() => { setSeed(Math.floor(Math.random() * 1e6)); setNonce((n) => n + 1); }} className="rounded-lg bg-lime px-4 py-2 font-bold text-[#0F0B24]">🎲 Nouvelles données</button>
        </>)}
        {!sim && <label className="flex flex-col gap-1">Page
          <input value={page} onChange={(e) => setPage(e.target.value)} onBlur={share} list="dev-pages" className="w-64 rounded-lg bg-[#0F0B24] px-3 py-2 text-base" />
          <datalist id="dev-pages">{PAGES.map(([p, l]) => <option key={p} value={p}>{l}</option>)}</datalist>
        </label>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={landscape} onChange={(e) => setLandscape(e.target.checked)} /> Paysage (téléphones et tablettes)</label>
        <label className="flex flex-col gap-1">Zoom
          <select value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="rounded-lg bg-[#0F0B24] px-3 py-2">
            <option value={0}>Auto</option><option value={0.25}>25 %</option><option value={0.5}>50 %</option><option value={0.75}>75 %</option><option value={1}>100 %</option>
          </select>
        </label>
        <button onClick={() => setNonce((n) => n + 1)} className="rounded-lg bg-violet px-4 py-2 font-bold">Recharger</button>
        <button onClick={share} className="rounded-lg bg-[#271E5E] px-4 py-2 font-bold">Figer l’adresse</button>
        {!sim && <span className="text-soft">Pages : {PAGES.map(([p, l]) => <button key={p} onClick={() => setPage(p)} className="mr-2 underline">{l}</button>)}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        {PRESETS.map((p) => <button key={p.label} onClick={() => setIds(p.ids)} className="rounded-full bg-[#271E5E] px-3 py-1.5 font-bold">{p.label}</button>)}
        <span className="mx-1 self-center text-soft">|</span>
        {DEVICES.map((d) => <button key={d.id} onClick={() => toggle(d.id)} aria-pressed={ids.includes(d.id)} className={`rounded-full px-3 py-1.5 ${ids.includes(d.id) ? "bg-lime font-bold text-[#0F0B24]" : "bg-panel"}`}>{d.name} · {d.w}×{d.h}</button>)}
      </div>
      <div className="mt-4 flex flex-wrap items-start gap-6">
        {devices.map((d) => {
          const flip = landscape && (d.kind === "phone" || d.kind === "tablet");
          const w = flip ? d.h : d.w, h = flip ? d.w : d.h;
          const s = zoom || auto(w, h, d.kind === "phone");
          return (
            <figure key={d.id} className="m-0">
              <figcaption className="mb-1 text-xs"><b>{d.name}</b> · {w}×{h} px · échelle {Math.round(s * 100)} %</figcaption>
              <div style={{ width: w * s, height: h * s }} className="overflow-hidden rounded-xl border-2 border-[#271E5E] bg-black">
                <iframe key={`${nonce}-${src}-${w}x${h}`} title={`${d.name} ${w}×${h}`} src={src} width={w} height={h}
                  style={{ width: w, height: h, border: 0, transform: `scale(${s})`, transformOrigin: "0 0" }} />
              </div>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
