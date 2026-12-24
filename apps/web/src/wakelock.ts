import { useEffect } from "react";

type Sentinel = { released: boolean; release(): Promise<void>; addEventListener(t: "release", f: () => void): void };
type WakeLockApi = { request(type: "screen"): Promise<Sentinel> };

/** Écran toujours allumé (Screen Wake Lock) tant que le composant est monté et actif.
 *  Réacquis au retour de visibilité, au retour du réseau et à chaque changement de `reacquireKey` (ex. reconnexion) ;
 *  libéré au démontage. Aucun effet ni erreur si l'API est absente ou refusée (batterie faible, onglet masqué). */
export function useWakeLock(active = true, reacquireKey?: unknown) {
  useEffect(() => {
    const api = (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock;
    if (!active) return;
    // API absente (page en http:// hors localhost, ancien navigateur) : repli par une vidéo muette en boucle, qui empêche aussi la veille.
    if (!api) return startVideoFallback();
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

/** Repli « NoSleep » : un <video> muet quasi invisible alimenté par un canvas (aucun fichier). Les navigateurs ne s'endorment pas pendant qu'une vidéo joue.
 *  Nécessite parfois un geste : on relance la lecture au premier toucher. Retourne la fonction d'arrêt. */
function startVideoFallback(): () => void {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 320; canvas.height = 180;
    const g = canvas.getContext("2d");
    const stream = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream?.(2);
    if (!g || !stream) return () => {};
    const v = document.createElement("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("aria-hidden", "true"); v.tabIndex = -1;
    v.srcObject = stream;
    // Taille réelle et dans l'écran (certains navigateurs ignorent une vidéo minuscule ou hors champ), mais quasi invisible et derrière tout.
    Object.assign(v.style, { position: "fixed", width: "320px", height: "180px", opacity: "0.02", pointerEvents: "none", left: "0", bottom: "0", zIndex: "-1" });
    document.body.appendChild(v);
    let n = 0;
    const tick = setInterval(() => { g.fillStyle = n++ % 2 ? "#0F0B24" : "#0F0B25"; g.fillRect(0, 0, 320, 180); }, 500);
    const play = () => { void v.play().catch(() => {}); };
    play();
    window.addEventListener("pointerdown", play, { passive: true });
    document.addEventListener("visibilitychange", play);
    return () => {
      clearInterval(tick);
      window.removeEventListener("pointerdown", play);
      document.removeEventListener("visibilitychange", play);
      v.pause(); v.srcObject = null; v.remove();
      stream.getTracks().forEach((t) => t.stop());
    };
  } catch { return () => {}; }
}
