import { ROLE_IDS, VARIANT_OF, roleDef, suggestComposition, validateComposition, type Composition, type RoleId } from "@canape/game-werewolf";
import { roleName } from "./pick-roles";
import { twp } from "./pick-text";

export const WW_MIN = 5, WW_MAX = 20;
const MULTIPLE: RoleId[] = ["villager", "wolf"];
export const isMultiple = (r: RoleId) => MULTIPLE.includes(r);
const total = (c: Composition) => Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
const label = (r: RoleId, k: number) => (k > 1 ? (r === "villager" ? "Simples Villageois" : r === "wolf" ? "Loups-Garous" : roleName(r)) : roleName(r));
const base = (r: RoleId) => VARIANT_OF[r] ?? r;
const family = (r: RoleId) => ROLE_IDS.filter((x) => base(x) === base(r));

/** +1 carte. Une variante REMPLACE le rôle de base et ses sœurs ; un rôle à un exemplaire ne dépasse pas 1. */
export function addRole(c: Composition, r: RoleId): Composition {
  const out = { ...c };
  if (VARIANT_OF[r]) for (const x of family(r)) if (x !== r) delete out[x];
  out[r] = isMultiple(r) ? Math.min(WW_MAX, (out[r] ?? 0) + 1) : 1;
  return out;
}
export function removeRole(c: Composition, r: RoleId): Composition {
  const out = { ...c };
  if ((out[r] ?? 0) > 1) out[r] = out[r]! - 1; else delete out[r];
  return out;
}
/** Le rôle est grisé « remplacée » : une variante de sa famille est déjà prise (et ce n'est pas lui). */
export const replaced = (c: Composition, r: RoleId): boolean => family(r).some((x) => x !== r && VARIANT_OF[x] !== undefined && (c[x] ?? 0) > 0);

export interface PickCheck { ok: boolean; total: number; need: number; errors: string[]; autos: string[]; added: Composition; composition: Composition }

/** Total en direct, erreurs du moteur et ajouts automatiques (par rôle source). `n` = joueurs présents. */
export function checkPick(c: Composition, n: number): PickCheck {
  const v = validateComposition(c, n);
  const t0 = total(v.composition);
  // Le décompte du moteur est remplacé par un message court (ce qu'il faut retirer ou ajouter).
  const errors = v.errors.map((e) => (e.startsWith("La composition compte") ? (t0 > n ? twp.tooMany(t0 - n, n, t0) : twp.tooFewCards(n - t0, n, t0)) : e));
  if (n < WW_MIN && !errors.some((e) => e.includes("à partir de"))) errors.unshift(`Loup-Garou se joue à partir de ${WW_MIN} joueurs.`);
  if (n > WW_MAX) errors.unshift(`Loup-Garou se joue jusqu'à ${WW_MAX} joueurs.`);
  const autos: string[] = [];
  for (const id of Object.keys(c) as RoleId[]) {
    const add = roleDef(id)?.autoAdd?.(c) ?? {};
    const parts = Object.entries(add).filter(([, k]) => (k ?? 0) > 0).map(([r, k]) => `+${k} ${label(r as RoleId, k!)}`);
    if (parts.length) autos.push(`${roleName(id)} : ${parts.join(", ")} ajouté${parts.length > 1 || Object.values(add).some((k) => (k ?? 0) > 1) ? "s" : ""}.`);
  }
  const t = total(v.composition);
  return { ok: errors.length === 0, total: t, need: n - t, errors, autos, added: v.added, composition: v.composition };
}

export { suggestComposition };

/** Résumé de la suggestion : « 2 Loups-Garous, 1 Loup Noir, Voyante… » */
export const describeComposition = (c: Composition): string =>
  (Object.entries(c) as [RoleId, number][]).filter(([, k]) => k > 0).map(([r, k]) => (isMultiple(r) ? `${k} ${label(r, k)}` : roleName(r))).join(", ");

/** Composition ↔ texte court (≤ 40 caractères) pour la miroir TV : 2 caractères par rôle (indice base 36, nombre base 36). */
export const encodeComposition = (c: Composition): string =>
  ROLE_IDS.flatMap((r, i) => ((c[r] ?? 0) > 0 ? [i.toString(36) + Math.min(35, c[r]!).toString(36)] : [])).join("");
export function decodeComposition(s: string): Composition {
  const out: Composition = {};
  for (let i = 0; i + 1 < s.length; i += 2) {
    const r = ROLE_IDS[parseInt(s[i]!, 36)], k = parseInt(s[i + 1]!, 36);
    if (r && k > 0) out[r] = k;
  }
  return out;
}
