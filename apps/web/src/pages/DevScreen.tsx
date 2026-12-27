import { useState } from "react";
import { conn, store } from "../net";
import { buildMock, type Role, type Scenario, type TextMode } from "../dev/mock";
import { Room } from "./Room";
import { Tv } from "./Tv";

/**
 * /dev/screen?scenario=quiz-question&role=player&seed=42&text=long : un écran réel de l'application nourri de fausses données
 * (aucun serveur, aucune connexion). Sans `seed`, une graine aléatoire est tirée à chaque chargement (diversité à chaque refresh).
 * Les minuteurs sont figés (`conn.mock`). Mêmes garde-fous que /dev (voir DevGate).
 */
export function DevScreen() {
  const [mock] = useState(() => {
    const q = new URLSearchParams(location.search);
    // Écrans /tv avant room : `page=tv-pair` (code d'association) ou `page=tv-wait` (connexion en cours, avec erreur).
    const page = q.get("page");
    if (page) {
      conn.mock({ view: null, status: page === "tv-pair" ? "open" : "connecting", error: page === "tv-wait" ? { code: "x", message: "Serveur injoignable : nouvelle tentative…" } : null, pairing: page === "tv-pair" ? { code: "482913", expiresAt: Date.now() + 6e5 } : null });
      return { role: "tv" as Role, seed: 0 };
    }
    const seed = Number(q.get("seed")) || Math.floor(Math.random() * 1e6);
    const role = (q.get("role") ?? "player") as Role;
    const m = buildMock((q.get("scenario") ?? "quiz-question") as Scenario, role, seed, (q.get("text") ?? "normal") as TextMode);
    // Profil local du joueur simulé (Room refuse d'afficher une room sans profil).
    const me = m.view.players.find((p) => p.playerId === m.view.you.playerId) ?? m.view.players[0]!;
    store.set("profile", JSON.stringify({ pseudo: me.pseudo, avatar: me.avatar }));
    conn.mock({ view: m.view, status: "open", error: null, pairing: null });
    window.parent?.postMessage({ type: "dev-seed", seed }, "*");
    return { role, seed };
  });
  return mock.role === "tv" ? <Tv /> : <Room id="MOCK" />;
}
