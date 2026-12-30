// Assemble content/library/*.json (format unique, voir content/README.md)
// en src/themes.generated.ts (serveur) et src/themes.meta.generated.ts (navigateur : sans réponses).
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const libDir = join(root, "content", "library");
// Espace perso (ignoré par git) : content/perso/*.json, même format ; généré à part pour ne jamais finir dans les fichiers versionnés.
const persoDir = join(root, "content", "perso");
const CHOICE_MAX = 30;
const warnings = [];

const themes = [];

// ---- Format : { "themes": [ { "theme", "musiques": [ { "titre", "<film|serie|artiste|…>", "youtube"|"itunes"|"url"|"fichier", … } ] } ] } ----
const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rngOf = (seed) => { let a = hash(seed) || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const RESERVED = new Set(["id", "titre", "youtube", "refrain", "debut", "duree", "question", "demande", "reponse", "fausses", "itunes", "url", "fichier"]);
const QUESTIONS = {
  film: "De quel film vient ce morceau ?", dessin_anime: "De quel dessin animé vient ce morceau ?", serie: "De quelle série vient ce morceau ?",
  jeu: "De quel jeu vient ce morceau ?", album: "De quel album vient ce morceau ?",
};
const KINDS = { film: "le film", dessin_anime: "le dessin animé", serie: "la série", jeu: "le jeu", album: "l’album", artiste: "l’artiste", groupe: "le groupe" };
const DEFAULT_SECONDS = 15;

/** « 1:05 », « 01:05:10 », « 65 » ou 65 → secondes (nombre), sinon undefined. */
function timecode(v, where) {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  const parts = String(v).trim().split(":");
  if (parts.length <= 3 && parts.every((p) => /^\d+(\.\d+)?$/.test(p))) return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
  throw new Error(`${where} : temps invalide « ${v} » (attendu 65, "1:05" ou "0:01:05")`);
}
const ytId = (u, where) => {
  const s = String(u ?? "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(s);
  if (!m) throw new Error(`${where} : lien YouTube invalide « ${s} »`);
  return m[1];
};

/** Une seule source par morceau : youtube (lien ou identifiant), itunes (« titre artiste »), url (https) ou fichier (dossier des musiques). */
function sourceOf(m, where) {
  const given = ["youtube", "itunes", "url", "fichier"].filter((k) => m[k] !== undefined);
  if (given.length !== 1) throw new Error(`${where} : exactement une source parmi youtube, itunes, url, fichier (trouvé : ${given.join(", ") || "aucune"})`);
  const k = given[0];
  if (k === "youtube") return { type: "youtube", id: ytId(m.youtube, where) };
  if (k === "itunes") return { type: "itunes", query: String(m.itunes).trim() };
  if (k === "url") return { type: "url", url: String(m.url).trim() };
  return { type: "file", path: String(m.fichier).trim() };
}

const TRACK_KEYS = new Set(["titre", "info", "source", "ecoute", "question", "pochette"]);
/** Morceau du fichier (objets : info, source, ecoute, question) → champs plats lus par le reste du générateur. */
function flatTrack(m, where) {
  for (const k of Object.keys(m)) if (!TRACK_KEYS.has(k)) throw new Error(`${where} : champ inconnu « ${k} » (attendu : ${[...TRACK_KEYS].join(", ")})`);
  const obj = (v, name, keys) => {
    if (v === undefined) return {};
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error(`${where} : "${name}" doit être un objet`);
    for (const k of Object.keys(v)) if (!keys.includes(k)) throw new Error(`${where} : ${name}.${k} inconnu (attendu : ${keys.join(", ")})`);
    return v;
  };
  const info = obj(m.info, "info", ["type", "valeur"]);
  if (m.info !== undefined && (!info.type || info.valeur === undefined)) throw new Error(`${where} : "info" demande { "type": "film", "valeur": "…" }`);
  if (info.type && RESERVED.has(info.type)) throw new Error(`${where} : info.type « ${info.type} » est réservé`);
  const source = obj(m.source, "source", ["youtube", "itunes", "url", "fichier"]);
  const ecoute = obj(m.ecoute, "ecoute", ["debut", "duree", "refrain"]);
  const q = obj(m.question, "question", ["demande", "texte", "reponse", "fausses"]);
  return { titre: m.titre, ...(info.type ? { [info.type]: info.valeur } : {}), ...source, ...ecoute, demande: q.demande, question: q.texte, reponse: q.reponse, fausses: q.fausses };
}

function fromLibrary(entry, file) {
  const name = String(entry.theme ?? "").trim();
  if (!name) throw new Error(`${file} : un thème sans "theme"`);
  const id = slug(name);
  const items = (entry.musiques ?? []).map((raw, n) => {
    const where = `${file} › ${name} › #${n + 1} « ${raw.titre ?? "?"} »`;
    if (!raw.titre) throw new Error(`${where} : "titre" manquant`);
    const m = flatTrack(raw, where);
    const key = Object.keys(m).find((k) => !RESERVED.has(k));
    const second = key ? String(m[key]).trim() : "";
    if (raw.pochette !== undefined && !/^https:\/\/[^\s]+$/i.test(String(raw.pochette))) throw new Error(`${where} : "pochette" doit être un lien https`);
    return { n, where, cover: raw.pochette, key, title: String(m.titre).trim(), second, source: sourceOf(m, where), start: timecode(m.debut, where), chorus: timecode(m.refrain, where), seconds: timecode(m.duree, where), question: m.question, demande: m.demande, reponse: m.reponse, fausses: m.fausses };
  });
  const tracks = [];
  for (const it of items) {
    const rnd = rngOf(`${id}:${it.n}:${it.title}`);
    // Qu'est-ce qui est demandé ? Le titre ou la 2e information (film, série, artiste…), en alternance quand les deux tiennent dans 30 caractères.
    const fits = (s) => s && s.length <= CHOICE_MAX;
    const wantSecond = it.n % 2 === 1;
    // Un titre qui revient plusieurs fois dans le thème (ex. « Générique ») ne peut pas être une bonne réponse : on demande la 2e information.
    const titleOk = fits(it.title) && items.filter((o) => o.title.toLowerCase() === it.title.toLowerCase()).length === 1;
    const secondOk = fits(it.reponse ?? it.second); // « reponse » écrite à la main : valable même si la 2e information est trop longue
    let ask = wantSecond ? "artist" : "title";
    if (it.demande !== undefined) {
      if (!["titre", "info"].includes(it.demande)) throw new Error(`${it.where} : "demande" vaut "titre" ou "info"`);
      ask = it.demande === "titre" ? "title" : "artist";
    } else
    if (ask === "artist" && !secondOk) ask = "title";
    if (it.demande === undefined) {
      if (ask === "title" && !titleOk) ask = "artist";
      if (ask === "artist" && !secondOk) ask = "title";
    }
    const answer = String(it.reponse ?? (ask === "title" ? it.title : it.second)).trim();
    if (!fits(answer)) { warnings.push(`${it.where} : ignoré (titre et 2e information dépassent ${CHOICE_MAX} caractères)`); continue; }
    const pool = [...new Set(items.filter((o) => o !== it).map((o) => (ask === "title" ? o.title : o.second)).filter((s) => fits(s) && s.toLowerCase() !== answer.toLowerCase()))];
    // Fausses réponses écrites à la main (« fausses ») : utilisées d'abord ; le reste est tiré parmi les autres morceaux du thème.
    const given = [...new Set((Array.isArray(it.fausses) ? it.fausses : []).map((x) => String(x).trim()).filter((x) => x && x.toLowerCase() !== answer.toLowerCase()))];
    for (const g of given) if (!fits(g)) throw new Error(`${it.where} : fausse réponse « ${g} » trop longue (> ${CHOICE_MAX} caractères)`);
    const wrong = [];
    while (wrong.length < 3 && given.length) wrong.push(given.splice(Math.floor(rnd() * given.length), 1)[0]);
    const rest = pool.filter((x) => !wrong.some((w) => w.toLowerCase() === x.toLowerCase()));
    if (wrong.length + rest.length < 3) { warnings.push(`${it.where} : ignoré (pas assez de mauvaises réponses possibles)`); continue; }
    while (wrong.length < 3) wrong.push(rest.splice(Math.floor(rnd() * rest.length), 1)[0]);
    const pos = Math.floor(rnd() * 4);
    const choices = [...wrong]; choices.splice(pos, 0, answer);
    const q = it.question ?? (ask === "artist" ? (entry.question ?? (it.key === "artiste" || it.key === "groupe" ? undefined : QUESTIONS[it.key] ?? "De quoi vient ce morceau ?")) : undefined);
    const start = it.start ?? 0; // pas de valeur magique : chaque vidéo dit où commencer (`ecoute.debut`), sinon au début
    const seconds = Math.min(30, Math.max(5, Math.round(it.seconds ?? DEFAULT_SECONDS)));
    tracks.push({
      id: `${id.slice(0, 3)}${String(it.n + 1).padStart(3, "0")}`,
      title: ask === "title" ? answer : it.title, artist: ask === "artist" ? answer : it.second || it.title, ask, // la bonne réponse écrite à la main est aussi ce qui s'affiche à la révélation
      choices: choices.map((text) => ({ text })), correct: [pos], seconds,
      source: it.source, ...(it.cover ? { cover: String(it.cover) } : {}), ...(start ? { start } : {}), ...(it.chorus !== undefined ? { chorus: it.chorus } : {}), ...(q ? { question: q } : {}), ...(ask === "artist" ? { kind: KINDS[it.key] ?? "la réponse" } : {}),
    });
  }
  const hue = Number.isFinite(entry.hue) ? entry.hue : hash(name) % 360;
  return { id, name, emoji: entry.emoji ?? "🎵", hue, ...(entry.categorie ?? entry.category ? { category: entry.categorie ?? entry.category } : {}), tracks };
}

function loadDir(dir) {
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const data = JSON.parse(readFileSync(join(dir, f), "utf8"));
    for (const entry of data.themes ?? []) {
      const th = fromLibrary(entry, f);
      if (themes.some((t) => t.id === th.id)) throw new Error(`${f} : le thème « ${th.name} » existe déjà (id ${th.id})`);
      themes.push(th);
    }
  }
}
loadDir(libDir);
const shared = themes.length;
loadDir(persoDir);
const perso = themes.splice(shared);

const head = "// Fichier généré par scripts/gen-themes.mjs : ne pas modifier à la main.\n";
writeFileSync(join(root, "src", "themes.generated.ts"),
  `${head}import type { BlindTheme } from "./types.js";\n\nexport const GENERATED_THEMES: BlindTheme[] = ${JSON.stringify(themes, null, 2)};\n`);
const meta = themes.map(({ id, name, emoji, hue, category, tracks }) => ({ id, name, emoji, hue, ...(category ? { category } : {}), count: tracks.length }));
writeFileSync(join(root, "src", "themes.meta.generated.ts"),
  `${head}\nexport const THEME_META: { id: string; name: string; emoji: string; hue: number; category?: string; count: number }[] = ${JSON.stringify(meta, null, 2)};\n`);
// Perso : JSON ignoré par git, lu par le serveur (thèmes complets) et le navigateur (liste sans réponses) ; vides s'il n'y a rien.
const metaOf = (list) => list.map(({ id, name, emoji, hue, category, tracks }) => ({ id, name, emoji, hue, ...(category ? { category } : {}), count: tracks.length }));
writeFileSync(join(root, "src", "themes.perso.generated.json"), JSON.stringify(perso));
writeFileSync(join(root, "src", "themes.meta.perso.generated.json"), JSON.stringify(metaOf(perso)));
if (perso.length) console.log(`${perso.length} thème(s) perso : ${perso.map((t) => `${t.name} (${t.tracks.length})`).join(", ")}`);
for (const w of warnings) console.warn(`⚠ ${w}`);
console.log(`${themes.length} thème(s) généré(s) : ${themes.map((t) => `${t.name} (${t.tracks.length})`).join(", ") || "(aucun)"}`);
