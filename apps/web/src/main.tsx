import { StrictMode, useEffect, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { Landing } from "./pages/Landing";
import { Tv } from "./pages/Tv";
import { Link } from "./pages/Link";
import { Play } from "./pages/Play";
import { Room } from "./pages/Room";
import { applyMeta, metaForPath } from "./seo";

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
  if (path === "/tv") return <Tv />;
  if (path === "/link" || path.startsWith("/pair")) return <Link code={path.split("/")[2]} />;
  if (path === "/room" || path.startsWith("/room/")) return <Room id={path.split("/")[2]} />;
  if (path.startsWith("/play")) return <Play code={path.split("/")[2]} />;
  return <Landing />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
