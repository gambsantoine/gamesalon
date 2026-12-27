import { useEffect, useRef, useState } from "react";

/** UNE seule décision de disposition : téléphone (portrait, < 768 px) ou grand écran (TV, PC, tablette). Le rôle (tv/hôte/joueur) ne s'en mêle pas. */
export type Layout = "phone" | "wide";
const PHONE = "(max-width: 767px)";

export function useLayout(): Layout {
  const [phone, setPhone] = useState(() => matchMedia(PHONE).matches);
  useEffect(() => {
    const m = matchMedia(PHONE);
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone ? "phone" : "wide";
}

/** Liste plus haute que son cadre : sur la TV elle défile seule (aller-retour, pause aux extrémités) ; respecte « réduire les animations ». */
export function useAutoScroll(ref: { current: HTMLElement | null }, on: boolean, dep: unknown) {
  const last = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !on || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, dir = 1, pauseUntil = performance.now() + 2500, y = 0;
    last.current = performance.now();
    const tick = (now: number) => {
      const max = el.scrollHeight - el.clientHeight;
      if (max > 4 && now > pauseUntil) {
        y = Math.min(max, Math.max(0, y + dir * 0.04 * (now - last.current)));
        el.scrollTop = y;
        if (y >= max || y <= 0) { dir = -dir; pauseUntil = now + 2500; }
      }
      last.current = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ref, on, dep]);
}
