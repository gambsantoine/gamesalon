import { useEffect, useState, useSyncExternalStore } from "react";
import { store } from "./net";

/** PWA : service worker, invitation à installer, plein écran. */

export const isStandalone = () =>
  matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;

export const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach((l) => l()); };
let version = 0;

const LATER_KEY = "installLater";
const LATER_MS = 14 * 24 * 3600 * 1000;
export const installDeferredUntil = () => Number(store.get(LATER_KEY) ?? 0);

export function initPwa() {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallEvent; emit(); });
  window.addEventListener("appinstalled", () => { installed = true; deferred = null; emit(); });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    // Enregistré après le chargement ; la nouvelle version prend la main à la prochaine navigation (jamais de rechargement forcé).
    window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {}); });
  }
}

export type InstallState = { kind: "prompt" | "ios" | null; install(): Promise<void>; later(): void };

/** Quoi proposer : « prompt » (Chrome/Android/ordinateur : événement natif), « ios » (aide Partager → Écran d'accueil), ou rien. */
export function useInstall(): InstallState {
  useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => version);
  const postponed = Date.now() < installDeferredUntil();
  const none = installed || postponed || isStandalone();
  const kind = none ? null : deferred ? "prompt" : isIos() && "ontouchend" in document ? "ios" : null;
  return {
    kind,
    async install() {
      const d = deferred;
      if (!d) return;
      deferred = null; emit(); // l'événement ne sert qu'une fois
      try { await d.prompt(); await d.userChoice; } catch { /* annulé */ }
    },
    later() { store.set(LATER_KEY, String(Date.now() + LATER_MS)); emit(); },
  };
}

/** Plein écran navigateur (Fullscreen API) : indisponible sur iPhone Safari et déjà inutile en application installée. */
export function useFullscreen() {
  const supported = typeof document !== "undefined" && !!document.fullscreenEnabled && !isStandalone();
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const h = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  };
  return { supported, on, toggle };
}

/** Téléphone : plein écran au premier toucher (le navigateur l'exige via un geste), une seule fois ; si on le quitte, on ne le redemande pas. */
export function autoFullscreenOnFirstTap() {
  if (typeof document === "undefined" || !document.fullscreenEnabled || isStandalone()) return;
  const phone = () => matchMedia("(pointer: coarse)").matches && (innerWidth < 768 || innerHeight < 421);
  const once = () => {
    removeEventListener("pointerup", once, true);
    if (phone() && !document.fullscreenElement) void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  };
  addEventListener("pointerup", once, true);
}
