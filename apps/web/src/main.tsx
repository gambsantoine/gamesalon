import { StrictMode, useEffect, useRef, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { Landing } from "./pages/Landing";
import { Tv } from "./pages/Tv";
import { Link } from "./pages/Link";
import { Play } from "./pages/Play";
import { Room } from "./pages/Room";
import { Dev, DevGate } from "./pages/Dev";
import { DevScreen } from "./pages/DevScreen";
import { DevDs } from "./pages/DevDs";
import { RotateOverlay } from "./ds";
import { DevMusic, DevSons } from "./pages/DevAudio";
import { applyMeta, metaForPath } from "./seo";
import { initPwa, autoFullscreenOnFirstTap } from "./pwa";
import { initKeyboardWatch } from "./keyboard";

export function navigate(path: string) {
  history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  // Meta par défaut selon la route (layout effect : s'exécute AVANT les useDocumentMeta des pages, qui gardent la priorité).
  useLayoutEffect(() => applyMeta(metaForPath(path)), [path]);
  // Après une navigation interne : le focus passe sur le h1 de la nouvelle page (le lecteur d'écran annonce son titre).
  // On n'y touche pas au premier chargement, ni si le focus est déjà dans une fenêtre (formulaire de profil) ou sur un champ.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const a = document.activeElement;
    if (a && a !== document.body && (a.closest('[role="dialog"],[role="alertdialog"]') || a.matches("input,textarea,select"))) return;
    const h = document.querySelector<HTMLElement>("h1");
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [path]);
  const dev = { "/dev": <Dev />, "/dev/screen": <DevScreen />, "/dev/ds": <DevDs />, "/dev/sons": <DevSons />, "/dev/music": <DevMusic /> }[path];
  if (dev) return <DevGate fallback={<Landing />}>{dev}</DevGate>;
  if (path === "/tv") return <Tv />;
  if (path === "/link" || path.startsWith("/pair")) return <Link code={path.split("/")[2]} />;
  if (path === "/room" || path.startsWith("/room/")) return <Room id={path.split("/")[2]} />;
  if (path.startsWith("/play")) return <Play code={path.split("/")[2]} />;
  return <Landing />;
}

initPwa();
autoFullscreenOnFirstTap();
initKeyboardWatch();
createRoot(document.getElementById("root")!).render(<StrictMode><App /><RotateOverlay /></StrictMode>);
