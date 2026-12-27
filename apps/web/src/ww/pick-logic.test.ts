import { describe, expect, it } from "vitest";
import { addRole, checkPick, decodeComposition, encodeComposition, removeRole, replaced, suggestComposition } from "./pick-logic";

describe("composition de l'assistant", () => {
  it("une variante remplace la base et ses sœurs", () => {
    let c = addRole({ seer: 1, wolf: 2 }, "aura-seer");
    expect(c).toEqual({ "aura-seer": 1, wolf: 2 });
    expect(replaced(c, "seer")).toBe(true);
    expect(replaced(c, "chatty-seer")).toBe(true);
    expect(replaced(c, "aura-seer")).toBe(false);
    c = addRole(c, "chatty-seer");
    expect(c).toEqual({ "chatty-seer": 1, wolf: 2 });
  });
  it("seuls Villageois et Loup-Garou ont plusieurs exemplaires", () => {
    expect(addRole(addRole({}, "seer"), "seer").seer).toBe(1);
    expect(addRole(addRole({}, "wolf"), "wolf").wolf).toBe(2);
    expect(removeRole({ wolf: 2 }, "wolf")).toEqual({ wolf: 1 });
    expect(removeRole({ wolf: 1 }, "wolf")).toEqual({});
  });
  it("total, « Suivant » et ajouts automatiques", () => {
    expect(checkPick(suggestComposition(12), 12)).toMatchObject({ ok: true, total: 12, need: 0 });
    const c = checkPick({ ...suggestComposition(12), "blue-hood": 1 }, 12);
    expect(c.ok).toBe(false);
    expect(c.autos).toEqual(["Chaperon Bleu : +2 Simples Villageois ajoutés."]);
    expect(c.need).toBeLessThan(0);
    expect(checkPick(suggestComposition(5), 5).ok).toBe(false); // moins de 6 joueurs
  });
  it("encodage pour la télé : ≤ 40 caractères, aller-retour exact", () => {
    const c = suggestComposition(20);
    expect(encodeComposition(c).length).toBeLessThanOrEqual(40);
    expect(decodeComposition(encodeComposition(c))).toEqual(c);
  });
});
