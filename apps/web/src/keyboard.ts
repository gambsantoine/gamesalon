/** Clavier virtuel ouvert (téléphone) : pose la classe `kb-open` sur <html> tant qu'un champ a le focus et que la hauteur visible a nettement diminué.
 *  Les écrans s'en servent pour masquer le superflu au lieu de tout écraser. */
export function initKeyboardWatch() {
  if (typeof window === "undefined" || !window.matchMedia("(pointer: coarse)").matches) return;
  const root = document.documentElement;
  let baseW = innerWidth, baseH = innerHeight;
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA"); };
  const update = () => {
    if (innerWidth !== baseW) { baseW = innerWidth; baseH = innerHeight; } // rotation : nouvelle référence
    const h = window.visualViewport?.height ?? innerHeight;
    if (!typing()) baseH = Math.max(baseH, innerHeight);
    root.classList.toggle("kb-open", typing() && baseH - h > 120);
  };
  window.visualViewport?.addEventListener("resize", update);
  addEventListener("resize", update);
  addEventListener("focusin", () => setTimeout(update, 50));
  addEventListener("focusout", () => setTimeout(update, 50));
}
