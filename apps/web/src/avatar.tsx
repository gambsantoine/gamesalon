import { useRef, useState } from "react";
import { useDialog } from "./Modal";
import { store } from "./net";

/** Les avatars fournis : PNG 256×256 à fond transparent dans /public/avatars, fond coloré ajouté en CSS. */
export const AVATARS = [
  { id: "renard", hue: 24 }, { id: "panda", hue: 200 }, { id: "lion", hue: 42 }, { id: "grenouille", hue: 130 },
  { id: "pingouin", hue: 215 }, { id: "koala", hue: 260 }, { id: "hibou", hue: 30 }, { id: "lapin", hue: 330 },
  { id: "tigre", hue: 10 }, { id: "chien", hue: 170 },
  { id: "chat", hue: 215 }, { id: "ours", hue: 35 }, { id: "elephant", hue: 200 }, { id: "singe", hue: 28 },
  { id: "girafe", hue: 48 }, { id: "cochon", hue: 330 }, { id: "pieuvre", hue: 175 }, { id: "raton-laveur", hue: 225 },
  { id: "crabe", hue: 4 }, { id: "toucan", hue: 90 },
] as const;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** On mémorise l'identifiant d'un avatar (ENTRY-04) ; une valeur inconnue (ancien profil) retombe sur un avatar stable. */
export const randomSeed = () => AVATARS[Math.floor(Math.random() * AVATARS.length)]!.id;
/** Fonds proposés (teintes HSL). */
export const HUES = [4, 24, 45, 90, 140, 175, 200, 225, 265, 300, 330] as const;
/** Valeur stockée : « renard » (fond par défaut de l'animal) ou « renard.200 » (fond choisi). */
export const makeSeed = (id: string, hue?: number) => (hue === undefined ? id : `${id}.${hue}`);
export function resolve(seed: string): { id: string; hue: number; custom: boolean } {
  const [id = "", h] = seed.split(".");
  const a = AVATARS.find((x) => x.id === id) ?? AVATARS[hash(seed) % AVATARS.length]!;
  const hue = h !== undefined && /^\d{1,3}$/.test(h) ? Number(h) % 360 : a.hue;
  return { id: a.id, hue, custom: h !== undefined };
}

/** Fonds de la refonte : couleurs franches, une par teinte proposée (HUES). */
const HUE_COLORS: Record<number, string> = {
  4: "#FF5C5C", 24: "#FF8A3D", 45: "#FFB43D", 90: "#C6FF3D", 140: "#3DE08A", 175: "#3DFFD9",
  200: "#3DDCFF", 225: "#7AA2FF", 265: "#8B6BFF", 300: "#D96BFF", 330: "#FF5C9D",
};
const HUE_NAMES: Record<number, string> = { 4: "Rouge", 24: "Orange", 45: "Jaune", 90: "Vert lime", 140: "Vert", 175: "Turquoise", 200: "Bleu ciel", 225: "Bleu", 265: "Violet", 300: "Mauve", 330: "Rose" };
export const hueColor = (hue: number): string => {
  let best = 4, d = 999;
  for (const h of HUES) { const x = Math.min(Math.abs(h - hue), 360 - Math.abs(h - hue)); if (x < d) { d = x; best = h; } }
  return HUE_COLORS[best]!;
};

/** Couronne de l'hôte. */
export function Crown({ size = 24 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} style={{ width: au(size), height: au(size) }} role="img" aria-label="Hôte" className="shrink-0"><path d="M3 19 L2 7 L8 12 L12 4 L16 12 L22 7 L21 19 Z" fill="#FFB43D" /></svg>;
}

/** Taille en « px de maquette » : suit `--au` (= l'unité fluide du téléphone ; 1 px partout ailleurs, donc grands écrans inchangés). */
const au = (n: number) => `calc(${n} * var(--au, 1px))`;
export function Avatar({ seed, size = 40, fill }: { seed: string; size?: number; fill?: boolean }) {
  const a = resolve(seed);
  return (
    <span aria-hidden className="inline-flex shrink-0 overflow-hidden rounded-full"
      style={fill ? { width: "100%", height: "100%", background: hueColor(a.hue) } : { width: au(size), height: au(size), background: hueColor(a.hue) }}>
      <img src={`/avatars/${a.id}.png`} alt="" width={size} height={size} draggable={false} className="h-full w-full object-contain p-[7%]" />
    </span>
  );
}

export interface Profile { pseudo: string; avatar: string }
export const loadProfile = (): Profile | null => {
  try { return JSON.parse(store.get("profile") ?? "null"); } catch { return null; }
};
export const saveProfile = (p: Profile) => store.set("profile", JSON.stringify(p));

/** ENTRY-03/04/05 : fenêtre modale d'édition du profil : avatar, couleur de fond et pseudo.
 *  Sans `onCancel` (premier passage, aucun profil) elle ne peut pas être fermée. */
export function ProfileForm({ initial, onDone, onCancel, submitLabel }: {
  initial?: Profile | null; onDone: (p: Profile) => void; onCancel?: () => void; submitLabel: string;
}) {
  const start = resolve(initial?.avatar ?? randomSeed());
  const [id, setId] = useState(start.id);
  const [hue, setHue] = useState<number | undefined>(initial?.avatar && start.custom ? start.hue : undefined);
  const [pseudo, setPseudo] = useState(initial?.pseudo ?? "");
  const ok = pseudo.trim().length >= 2;
  const seed = makeSeed(id, hue);
  const pseudoRef = useRef<HTMLInputElement>(null);
  // Focus piégé dans la fenêtre, Échap pour annuler (si possible), focus rendu à l'élément d'origine à la fermeture.
  const box = useDialog<HTMLFormElement>(() => onCancel?.(), pseudoRef);
  const ring = (on: boolean) => (on ? "ring-4 ring-lime" : "ring-2 ring-line");
  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] items-stretch justify-center overflow-hidden bg-ink/85 p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => { if (onCancel && e.target === e.currentTarget) onCancel(); }}>
      <form ref={box} role="dialog" aria-modal="true" aria-labelledby="profile-title" className="flex h-full max-h-[100dvh] w-full max-w-md flex-col gap-4 overflow-hidden bg-panel px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:gap-4 sm:rounded-[36px] sm:p-6 [@media(max-height:500px)]:grid [@media(max-height:500px)]:max-w-3xl [@media(max-height:500px)]:grid-cols-2 [@media(max-height:500px)]:gap-4 [@media(max-height:500px)]:rounded-none [@media(max-height:500px)]:p-3"
        onSubmit={(e) => { e.preventDefault(); if (ok) onDone({ pseudo: pseudo.trim(), avatar: seed }); }}>
        <div className="contents [@media(max-height:500px)]:flex [@media(max-height:500px)]:min-h-0 [@media(max-height:500px)]:flex-col [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:overflow-hidden">
        <h2 id="profile-title" className="shrink-0 text-center font-display text-3xl font-extrabold sm:text-4xl [.kb-open_&]:hidden">Ton <span className="text-lime">profil</span></h2>
        <div className="flex shrink-0 items-center justify-center gap-4 [@media(max-height:500px)]:hidden">
          <Avatar seed={seed} size={80} />
          <span className="max-w-[10rem] truncate text-xl font-bold">{pseudo.trim() || "Ton pseudo"}</span>
        </div>
        <div className="flex min-h-[6rem] flex-1 flex-col [.kb-open_&]:hidden">
          <p className="mb-2 shrink-0 text-sm font-bold text-soft">Avatar</p>
          <div className="grid min-h-0 flex-1 grid-cols-5 [align-content:space-evenly] justify-items-center gap-x-2 gap-y-3 overflow-y-auto overscroll-contain rounded-2xl p-1 pr-2 [scrollbar-color:#C6FF3D_#271E5E] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-lime/80 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-line" role="group" aria-label="Avatar">
            {AVATARS.map((a) => (
              <button type="button" key={a.id} aria-label={a.id} aria-pressed={id === a.id} onClick={() => setId(a.id)}
                className={`rounded-full p-1 ${ring(id === a.id)}`}><Avatar seed={makeSeed(a.id, hue)} size={54} /></button>
            ))}
          </div>
        </div>
        </div>
        <div className="contents [@media(max-height:500px)]:flex [@media(max-height:500px)]:min-h-0 [@media(max-height:500px)]:flex-col [@media(max-height:500px)]:justify-between [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:overflow-hidden">
        <div className="shrink-0 [.kb-open_&]:hidden">
          <p className="mb-2 text-sm font-bold text-soft">Couleur de fond</p>
          <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Couleur de fond">
            <button type="button" aria-label="Couleur d'origine" aria-pressed={hue === undefined} onClick={() => setHue(undefined)}
              className={`h-10 w-10 rounded-full border-2 border-line2 text-xs ${ring(hue === undefined)}`}>auto</button>
            {HUES.map((h) => (
              <button type="button" key={h} aria-label={HUE_NAMES[h] ?? `Couleur ${h}`} aria-pressed={hue === h} onClick={() => setHue(h)}
                className={`h-10 w-10 rounded-full ${ring(hue === h)}`} style={{ background: hueColor(h) }} />
            ))}
          </div>
        </div>
        <label className="grid shrink-0 gap-1 text-left">
          <span className="font-bold">Ton pseudo</span>
          <input value={pseudo} onChange={(e) => setPseudo(e.target.value)} maxLength={16} autoComplete="off" autoCapitalize="words" spellCheck={false} enterKeyHint="done" ref={pseudoRef} required aria-describedby="pseudo-hint" aria-invalid={pseudo.length > 0 && !ok ? true : undefined}
            className="field p-4 text-lg" />
          <span id="pseudo-hint" aria-live="polite" className={`text-sm ${pseudo.length > 0 && !ok ? "text-pink" : "text-soft"}`}>{pseudo.length > 0 && !ok ? "Encore un caractère : 2 à 16 caractères" : "2 à 16 caractères"}</span>
        </label>
        <div className="flex shrink-0 justify-end gap-3 pt-1 max-sm:[&>button]:flex-1">
          {onCancel && <button type="button" onClick={onCancel} className="btn-ghost px-5 py-4">Annuler</button>}
          <button disabled={!ok} className="btn-lime px-7 py-4 text-lg">{submitLabel}</button>
        </div>
        </div>
      </form>
    </div>
  );
}
