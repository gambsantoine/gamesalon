import { selfUpdate } from "./selfupdate.js";

// Point d'entrée : met le code à jour si l'hébergement le demande, puis charge le serveur (le code éventuellement récupéré).
selfUpdate();
await import("./server.js");
