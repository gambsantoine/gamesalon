/** Ce que le joueur doit retrouver : le titre du morceau ou son artiste. */
export type Ask = "title" | "artist";

/**
 * D'où vient l'audio. Jamais envoyée à un client : seul le serveur la lit (relais `/api/audio/:token`).
 *  - itunes : extrait de 30 s trouvé par recherche iTunes (`query` = titre + artiste) ;
 *  - url : lien direct vers un fichier .mp3 / .m4a / .ogg ;
 *  - file : fichier local, relatif à `apps/web/public/blindtest/audio/`.
 */
export type AudioSource =
  | { type: "itunes"; query: string }
  | { type: "url"; url: string }
  | { type: "file"; path: string };

export interface TrackChoice { text: string }

export const CHOICE_TEXT_MAX = 30;
export const CHOICES_PER_TRACK = 4;
/** Durée maximale d'un extrait (extraits iTunes : 30 s). */
export const CLIP_MAX = 30;
export const MIN_SECONDS = 5;
export const MAX_SECONDS = 30;

/** Un morceau à deviner : 4 choix (titres ou artistes), une seule bonne réponse. */
export interface Track {
  id: string;
  title: string;
  artist: string;
  ask: Ask;
  choices: TrackChoice[];
  correct: number[];
  /** Durée de l'écoute et du chrono, en secondes (5 à 30). */
  seconds: number;
  source: AudioSource;
  /** Début et fin dans l'extrait, en secondes (par défaut 0 et `start + seconds`). */
  start?: number;
  end?: number;
  /** Pochette locale (chemin commençant par « / ») ; pour iTunes, la pochette vient du relais. */
  cover?: string;
}

export interface BlindTheme {
  id: string;
  name: string;
  emoji: string;
  hue: number;
  category?: string;
  tracks: Track[];
}

/** Fenêtre d'écoute effective d'un morceau, en secondes dans l'extrait. */
export function clipWindow(t: Pick<Track, "seconds" | "start" | "end">): { start: number; end: number } {
  const start = t.start ?? 0;
  return { start, end: t.end ?? Math.min(CLIP_MAX, start + t.seconds) };
}

const AUDIO_EXT = /\.(mp3|m4a|ogg)$/i;

/** Retourne la liste des problèmes d'un morceau (vide s'il est valide). */
export function validateTrack(t: Track): string[] {
  const errs: string[] = [];
  if (!t.id) errs.push("id manquant");
  if (!t.title?.trim()) errs.push("titre manquant");
  if (!t.artist?.trim()) errs.push("artiste manquant");
  if (t.ask !== "title" && t.ask !== "artist") errs.push('ask : "title" ou "artist"');
  if (t.choices?.length !== CHOICES_PER_TRACK) errs.push(`${CHOICES_PER_TRACK} choix exactement`);
  t.choices?.forEach((c, i) => {
    if (!c.text?.trim()) errs.push(`choix ${i + 1} vide`);
    else if (c.text.length > CHOICE_TEXT_MAX) errs.push(`choix ${i + 1} > ${CHOICE_TEXT_MAX} caractères`);
  });
  if (new Set(t.choices?.map((c) => c.text.trim().toLowerCase())).size !== (t.choices?.length ?? 0)) errs.push("choix en double");
  const n = t.choices?.length ?? 0;
  if (t.correct?.length !== 1 || !Number.isInteger(t.correct[0]) || t.correct[0]! < 0 || t.correct[0]! >= n) errs.push("une seule bonne réponse (indice valide)");
  else if (t.choices[t.correct[0]!]?.text !== (t.ask === "title" ? t.title : t.artist)) errs.push("la bonne réponse doit être le titre (ask=title) ou l'artiste (ask=artist)");
  if (!Number.isInteger(t.seconds) || t.seconds < MIN_SECONDS || t.seconds > MAX_SECONDS) errs.push(`seconds : ${MIN_SECONDS} à ${MAX_SECONDS}`);
  else {
    const start = t.start ?? 0;
    if (!Number.isFinite(start) || start < 0) errs.push("start >= 0");
    else if (t.end !== undefined && !(Number.isFinite(t.end) && t.end > start)) errs.push("end > start");
    else {
      const { end } = clipWindow(t);
      if (end > CLIP_MAX) errs.push(`fin de l'extrait > ${CLIP_MAX} s`);
      if (end - start < t.seconds) errs.push("l'extrait (end - start) est plus court que le chrono (seconds)");
    }
  }
  const s = t.source;
  if (!s || typeof s !== "object") errs.push("source manquante");
  else if (s.type === "itunes") { if (!s.query?.trim()) errs.push("source itunes : requête vide"); }
  else if (s.type === "url") { if (!/^https?:\/\//i.test(s.url ?? "") || !AUDIO_EXT.test((s.url ?? "").split(/[?#]/)[0]!)) errs.push("source url : http(s) vers .mp3/.m4a/.ogg"); }
  else if (s.type === "file") {
    if (!s.path || s.path.startsWith("/") || s.path.includes("..") || s.path.includes("\\") || !AUDIO_EXT.test(s.path)) errs.push("source file : chemin relatif en .mp3/.m4a/.ogg, sans « .. »");
  } else errs.push("source : type inconnu");
  if (t.cover !== undefined && !(t.cover.startsWith("/") && !t.cover.startsWith("//") && !t.cover.includes(".."))) errs.push("cover : chemin local commençant par /");
  return errs;
}
