/// <reference types="vite/client" />
import { useEffect } from "react";

/** Nom du site : constante unique (surchargée par VITE_SITE_NAME, qui alimente aussi index.html). */
export const SITE_NAME: string = import.meta.env.VITE_SITE_NAME || "Canapé Club";
/** URL publique sans slash final (jamais inventée : défaut de dev, à définir au build en production). */
export const SITE_URL: string = (import.meta.env.VITE_SITE_URL || "http://game.localtest.me").replace(/\/+$/, "");

export interface PageMeta { title: string; description: string; noindex?: boolean; path?: string }

/** Meta par route. Titres ≤ 60 caractères, descriptions ≤ 160. `path` = canonique (absent si noindex). */
export const ROUTE_META = {
  home: {
    title: `${SITE_NAME} – Jeu de soirée et quiz entre amis`,
    description: `${SITE_NAME}, le jeu de soirée gratuit : lancez un quiz entre amis et jouez à plusieurs sur TV et téléphone, sans compte, directement dans le navigateur.`,
    path: "/",
  },
  play: {
    title: `Jouer – Rejoindre ou créer un salon | ${SITE_NAME}`,
    description: "Rejoignez un salon avec son code ou créez le vôtre : quiz entre amis et jeu de soirée à plusieurs, sur la TV et sur les téléphones, sans inscription.",
    path: "/play",
  },
  tv: { title: `Écran TV | ${SITE_NAME}`, description: "Affichage grand écran d'un salon de jeu.", noindex: true },
  link: { title: `Lier un écran | ${SITE_NAME}`, description: "Associer une TV à un salon de jeu avec un code.", noindex: true },
  pair: { title: `Association d'écran | ${SITE_NAME}`, description: "Associer une TV à un salon de jeu avec un code.", noindex: true },
  room: { title: `Salon de jeu | ${SITE_NAME}`, description: "Salon de jeu privé et éphémère.", noindex: true },
  playCode: { title: `Rejoindre un salon | ${SITE_NAME}`, description: "Rejoindre un salon de jeu avec son code.", noindex: true },
} satisfies Record<string, PageMeta>;

/** Meta correspondant à un chemin d'URL (toute route inconnue ou éphémère → noindex). */
export function metaForPath(path: string): PageMeta {
  if (path === "/") return ROUTE_META.home;
  if (path === "/play" || path === "/play/") return ROUTE_META.play;
  if (path.startsWith("/play/")) return ROUTE_META.playCode;
  if (path === "/tv" || path.startsWith("/tv/")) return ROUTE_META.tv;
  if (path === "/link") return ROUTE_META.link;
  if (path.startsWith("/pair")) return ROUTE_META.pair;
  if (path === "/room" || path.startsWith("/room/")) return ROUTE_META.room;
  return { ...ROUTE_META.home, noindex: true, path: undefined };
}

function upsert(selector: string, create: () => HTMLElement): HTMLElement {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) { el = create(); document.head.appendChild(el); }
  return el;
}
function setMeta(name: string, content: string, attr: "name" | "property" = "name") {
  upsert(`meta[${attr}="${name}"]`, () => { const m = document.createElement("meta"); m.setAttribute(attr, name); return m; }).setAttribute("content", content);
}

/** Applique titre, description, canonique et robots (noindex,nofollow) au document. */
export function applyMeta({ title, description, noindex, path }: PageMeta) {
  document.title = title;
  setMeta("description", description);
  setMeta("og:title", title, "property");
  setMeta("og:description", description, "property");
  setMeta("twitter:title", title);
  setMeta("twitter:description", description);
  const url = SITE_URL + (path ?? location.pathname);
  const canonical = upsert('link[rel="canonical"]', () => { const l = document.createElement("link"); l.rel = "canonical"; return l; });
  if (noindex) canonical.remove(); else canonical.setAttribute("href", url);
  setMeta("og:url", url, "property");
  const robots = document.head.querySelector('meta[name="robots"]');
  if (noindex) setMeta("robots", "noindex,nofollow"); else robots?.remove();
}

/** Hook pour les pages : `useDocumentMeta({ title, description, noindex })` (ou `ROUTE_META.play`). */
export function useDocumentMeta(meta: PageMeta) {
  const { title, description, noindex, path } = meta;
  useEffect(() => { applyMeta({ title, description, noindex, path }); }, [title, description, noindex, path]);
}
