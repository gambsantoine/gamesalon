import { makeWitch } from "./witch.js";

/** Variante de la Sorcière : uniquement la potion de vie. */
export const healer = makeWitch("healer", true, false, "witch");
