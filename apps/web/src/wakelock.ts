import { useEffect } from "react";

type Sentinel = { released: boolean; release(): Promise<void>; addEventListener(t: "release", f: () => void): void };
type WakeLockApi = { request(type: "screen"): Promise<Sentinel> };

/** Écran toujours allumé (Screen Wake Lock) tant que le composant est monté et actif.
 *  Réacquis au retour de visibilité, au retour du réseau et à chaque changement de `reacquireKey` (ex. reconnexion) ;
 *  libéré au démontage. Aucun effet ni erreur si l'API est absente ou refusée (batterie faible, onglet masqué). */
export function useWakeLock(active = true, reacquireKey?: unknown) {
  useEffect(() => {
    const api = (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock;
    if (!active || !api) return;
    let stopped = false;
    let sentinel: Sentinel | null = null;
    const acquire = async () => {
      if (stopped || document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const s = await api.request("screen");
        if (stopped) { void s.release().catch(() => {}); return; }
        sentinel = s;
        s.addEventListener("release", () => { if (sentinel === s) sentinel = null; });
      } catch { /* refusé : on réessaiera au prochain événement */ }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void acquire(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener("pointerdown", onVisible, { passive: true }); // dernier recours : un geste relance une demande refusée
    void acquire();
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("pointerdown", onVisible);
      const s = sentinel; sentinel = null;
      if (s && !s.released) void s.release().catch(() => {});
    };
  }, [active, reacquireKey]);
}
