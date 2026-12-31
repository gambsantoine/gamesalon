import { RoomError } from "@canape/core";
import { campOf } from "./camps.js";
import { roleDef } from "./roles/index.js";
import { ROLE_IDS, VARIANT_OF, VOICES, type Pace, type RoleId, type Voice, type WwOptions } from "./types.js";

export type Composition = Partial<Record<RoleId, number>>;

export const ROLE_LABELS: Record<RoleId, string> = {
  wolf: "Loup-Garou", "black-wolf": "Loup Noir", "chatty-wolf": "Loup Bavard", "letter-wolf": "Loup Lettré",
  "white-wolf": "Loup Blanc", mercenary: "Mercenaire", "tricky-dwarf": "Nain Tracassin", "sick-rat": "Rat Malade",
  villager: "Simple Villageois", seer: "Voyante", witch: "Sorcière", "little-girl": "Petite Fille", hunter: "Chasseur", guard: "Garde",
  cupid: "Cupidon", mentalist: "Mentaliste", necromancer: "Nécromancien", gravedigger: "Fossoyeur", dictator: "Dictateur",
  "red-hood": "Chaperon Rouge", pyromancer: "Pyromancien", heir: "Héritier",
  "blue-hood": "Chaperon Bleu", "pink-hood": "Chaperon Rose", "wolf-hood": "Chaperon Loup", pillager: "Pillard",
  healer: "Guérisseuse", poisoner: "Empoisonneuse", "chatty-seer": "Voyante Bavarde", "aura-seer": "Voyante d'Aura",
};
export const MIN_PLAYERS = 5, MAX_PLAYERS = 20;
const L = (r: RoleId) => `« ${ROLE_LABELS[r]} »`;
/** Seuls ces rôles existent en plusieurs exemplaires. */
const MULTIPLE: RoleId[] = ["villager", "wolf"];
const PACES: Pace[] = ["fast", "normal", "long"];

export interface CompositionCheck {
  ok: boolean;
  errors: string[];
  /** Composition résolue, ajouts automatiques compris. */
  composition: Composition;
  /** Cartes ajoutées automatiquement. */
  added: Composition;
}

/** Composition conseillée pour `n` joueurs (toujours valide de 5 à 20) : ~1 loup pour 4, les rôles utiles d'abord, le reste en villageois. */
export function suggestComposition(n: number): Composition {
  const wolves = Math.max(1, Math.round(n / 4));
  const specials: RoleId[] = ["seer", "witch", "hunter", "cupid", "little-girl", "guard", "red-hood"];
  // À 5 joueurs on garde 2 villageois (1 loup, Voyante, Sorcière) ; ensuite au moins 1.
  const take = Math.max(0, Math.min(specials.length, n - wolves - (n < 6 ? 2 : 1)));
  const c: Composition = { wolf: wolves };
  for (const r of specials.slice(0, take)) c[r] = 1;
  c.villager = Math.max(0, n - wolves - take);
  if (c.villager === 0) delete c.villager;
  return c;
}

export function validateComposition(raw: unknown, n: number): CompositionCheck {
  const errors: string[] = n < MIN_PLAYERS ? [`Loup-Garou se joue à partir de ${MIN_PLAYERS} joueurs.`] : [];
  const comp: Composition = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, errors: ["Composition invalide."], composition: {}, added: {} };
  for (const [k, v] of Object.entries(raw)) {
    const id = k as RoleId;
    if (!ROLE_IDS.includes(id)) { errors.push(`Rôle inconnu : ${k}.`); continue; }
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 20) { errors.push(`Nombre de cartes invalide pour ${L(id)}.`); continue; }
    if (v === 0) continue;
    if (!roleDef(id)) { errors.push(`${L(id)} n'est pas encore disponible.`); continue; }
    if (v > 1 && !MULTIPLE.includes(id)) { errors.push(`Une seule carte ${L(id)} est possible.`); continue; }
    comp[id] = v;
  }
  for (const base of new Set(Object.values(VARIANT_OF))) {
    const vars = (Object.keys(comp) as RoleId[]).filter((r) => VARIANT_OF[r] === base);
    if (vars.length > 1) errors.push(`Une seule variante de ${L(base!)} à la fois : ${vars.map(L).join(", ")}.`);
  }
  const added: Composition = {};
  for (const id of Object.keys(comp) as RoleId[]) {
    for (const [r, k] of Object.entries(roleDef(id)?.autoAdd?.(comp) ?? {}) as [RoleId, number][]) {
      added[r] = (added[r] ?? 0) + k;
      comp[r] = (comp[r] ?? 0) + k;
    }
  }
  const total = Object.values(comp).reduce((a, b) => a + b, 0);
  const wolves = (Object.keys(comp) as RoleId[]).filter((r) => campOf(r) === "wolves").reduce((a, r) => a + comp[r]!, 0);
  if (total !== n) {
    const extra = Object.keys(added).length ? ` (dont ${Object.entries(added).map(([r, k]) => `${k} ${ROLE_LABELS[r as RoleId]} ajouté${k! > 1 ? "s" : ""} automatiquement`).join(", ")})` : "";
    errors.push(`La composition compte ${total} carte${total > 1 ? "s" : ""}${extra} pour ${n} joueur${n > 1 ? "s" : ""}.`);
  }
  if (wolves < 1) errors.push("Il faut au moins un loup.");
  else if (wolves >= total) errors.push("Il faut aussi des joueurs du village.");
  return { ok: errors.length === 0, errors, composition: comp, added };
}

/** Options reçues du client : jamais de confiance. Composition absente = composition conseillée. */
export function parseOptions(raw: unknown, n: number): WwOptions {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const bool = (k: string, dflt: boolean): boolean => {
    if (o[k] === undefined) return dflt;
    if (typeof o[k] !== "boolean") throw new RoomError("bad_message", `Réglage invalide : ${k}.`);
    return o[k] as boolean;
  };
  if (o.voice !== undefined && !VOICES.includes(o.voice as Voice)) throw new RoomError("bad_message", "Voix invalide.");
  if (o.pace !== undefined && !PACES.includes(o.pace as Pace)) throw new RoomError("bad_message", "Rythme invalide.");
  if (o.decoyPenalty !== undefined && o.decoyPenalty !== "block" && o.decoyPenalty !== "none") throw new RoomError("bad_message", "Pénalité des leurres invalide.");
  const check = validateComposition(o.composition === undefined ? suggestComposition(n) : o.composition, n);
  if (!check.ok) throw new RoomError("bad_message", check.errors.join(" "));
  return { composition: check.composition, revealDead: bool("revealDead", true), pace: (o.pace as Pace | undefined) ?? "normal", voice: (o.voice as Voice | undefined) ?? "long", music: bool("music", true), decoyPenalty: (o.decoyPenalty as "block" | "none" | undefined) ?? "block" };
}
