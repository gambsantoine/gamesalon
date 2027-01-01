/**
 * Voix du narrateur (télé) : `speechSynthesis` en français, voix la plus grave disponible, débit lent.
 * Repli silencieux si l'API est absente. Ne dit que des textes publics (la phrase du narrateur), jamais avant le déblocage audio.
 */
/** Phrases enregistrées : `ww/voice/<clé>.mp3|ogg|wav` (clé `ww.say.wake.seer` → `wake-seer`). Sans fichier, repli sur la synthèse du navigateur. */
const FILES = import.meta.glob("./voice/*.{mp3,ogg,wav}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const voiceFileName = (key: string) => key.replace(/^ww\.say\./, "").replace(/\./g, "-");
/** `short` : version rapide (`short-<clé>.mp3`). */
export const voiceFile = (key?: string, short = false): string | null => {
  if (!key) return null;
  const n = (short ? "short-" : "") + voiceFileName(key);
  const hit = Object.keys(FILES).find((f) => f.replace(/^\.\/voice\//, "").replace(/\.(mp3|ogg|wav)$/, "") === n);
  return hit ? FILES[hit]! : null;
};

import { SHORT_SAY } from "./text";
export interface VoiceLike { name: string; lang: string }

const DEEP = /thomas|paul|henri|antoine|nicolas|claude|jean|daniel|bernard|male|homme|google français/i;
/** Voix française préférée : masculine/grave si le nom le laisse deviner, sinon fr-FR, sinon n'importe quel français ; null si aucune. */
export function pickVoice<T extends VoiceLike>(voices: T[]): T | null {
  const fr = voices.filter((v) => v.lang.toLowerCase().startsWith("fr"));
  return fr.find((v) => DEEP.test(v.name) && v.lang.toLowerCase().replace("_", "-") === "fr-fr") ?? fr.find((v) => DEEP.test(v.name)) ?? fr.find((v) => v.lang.toLowerCase().replace("_", "-") === "fr-fr") ?? fr[0] ?? null;
}

/** File de phrases : au plus `max` en attente, les plus anciennes sont abandonnées (la voix ne doit pas prendre de retard sur le jeu). */
export const enqueue = <T>(queue: T[], line: T, max = 3): T[] => [...queue, line].slice(-max);

const api = (): SpeechSynthesis | null => (typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined" ? window.speechSynthesis : null);

interface Line { text: string; url: string | null }
let queue: Line[] = [];
let audio: HTMLAudioElement | null = null;
let busy = false;
const listeners = new Set<(speaking: boolean) => void>();
const notify = (s: boolean) => listeners.forEach((f) => f(s));
/** Prévient quand la voix parle ou se tait (pour baisser la musique). */
export const onSpeaking = (f: (speaking: boolean) => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

function next() {
  const line = queue.shift();
  if (line?.url && typeof Audio !== "undefined") {
    try {
      audio = new Audio(line.url);
      audio.onended = audio.onerror = next;
      busy = true; notify(true);
      void audio.play().catch(next);
      return;
    } catch { /* repli sur la synthèse */ }
  }
  const synth = api(), text = line?.text;
  if (!synth || text === undefined) { busy = false; notify(false); return; }
  try {
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(synth.getVoices());
    u.lang = v?.lang ?? "fr-FR";
    if (v) u.voice = v;
    u.rate = 0.9; u.pitch = 0.7; u.volume = 1;
    u.onend = u.onerror = next;
    busy = true; notify(true);
    synth.speak(u);
  } catch { busy = false; notify(false); }
}

/** Ajoute une phrase à dire (une fois). Sans API : rien. */
export function say(text: string, key?: string, short = false) {
  if (short && key) text = SHORT_SAY[voiceFileName(key)] ?? text;
  const url = voiceFile(key, short);
  // Journal console : repérer d'un coup d'œil les phrases sans enregistrement (lues par la synthèse du navigateur).
  const tag = `[voix] ${short ? "rapide" : "longue"} ${key ?? "?"}`;
  if (url) console.info(`${tag} → fichier ${voiceFileName(key!)}${short ? " (short-)" : ""} : « ${text} »`);
  else console.warn(`${tag} → PAS d'enregistrement${key ? ` (${short ? "short-" : ""}${voiceFileName(key)}.mp3)` : ""}, synthèse du navigateur : « ${text} »`);
  if ((!api() && !url) || !text) return;
  queue = enqueue(queue, { text, url });
  if (!busy) next();
}
/** Coupe la voix et vide la file (fin de l'écran, voix désactivée). */
export function stopVoice() {
  queue = []; busy = false; notify(false);
  try { audio?.pause(); audio = null; } catch { /* silence */ }
  try { api()?.cancel(); } catch { /* silence */ }
}
