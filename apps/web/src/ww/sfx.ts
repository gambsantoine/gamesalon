import type { WwSound } from "./tv-logic";
import { playWwSound } from "../sound";

/** Effets enregistrés : `ww/sfx/<effet>.mp3|ogg|wav`. Sans fichier, repli sur le synthétiseur. */
const FILES = import.meta.glob("./sfx/*.{mp3,ogg,wav}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const sfxFile = (name: string): string | null => {
  const hit = Object.keys(FILES).find((f) => f.replace(/^\.\/sfx\//, "").replace(/\.(mp3|ogg|wav)$/, "") === name);
  return hit ? FILES[hit]! : null;
};

export function playWwEffect(name: WwSound) {
  const url = sfxFile(name);
  if (!url || typeof Audio === "undefined") { if (name !== "night") playWwSound(name); return; }
  const a = new Audio(url);
  a.volume = 0.8;
  void a.play().catch(() => { if (name !== "night") playWwSound(name); });
}
