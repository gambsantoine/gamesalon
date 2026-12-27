# Banc de captures visuelles (maquettes ↔ rendu réel)

Compare chaque écran de la maquette Claude Design (artifact `b73733b4-…`) au rendu réel de l'app, **à la même résolution**, via Chromium headless (Playwright).

## Lancer
```bash
export LD_LIBRARY_PATH=/tmp/claude-1000/s/447540243147/scratchpad/root/usr/lib/x86_64-linux-gnu   # libs système extraites sans root
node scripts/visual/capture.mjs TelJeu 402x874 mobile      # un scénario, une taille (taille par défaut si omise)
node scripts/visual/capture.mjs HostQuestion 1920x1080
node scripts/visual/capture.mjs all                         # tous les scénarios × toutes les tailles (~2 min 30)
node scripts/visual/capture.mjs all --only Host --nobuild   # filtre par sous-chaîne, sans rebuild
node scripts/visual/ref.mjs                                 # (re)génère les images de maquette (déjà fait au 1er lancement)
```
`capture.mjs` rebuild le front si les sources sont plus récentes que `apps/web/dist` (`--nobuild` pour sauter, `--build` pour forcer), puis lance **un serveur Node éphémère par capture** (port libre, SQLite dans le scratchpad, jamais Docker). `--server URL` réutilise un serveur existant (attention aux limiteurs de débit : 5 créations/10 s). `scripts/visual/serve.sh` lance à la main un serveur persistant sur :3917 (`serve.sh stop` l'arrête).
Liste des scénarios : `node scripts/visual/capture.mjs nimportequoi`.

## Où sont les images (`/tmp/claude-1000/s/447540243147/scratchpad/`, variable `VISUAL_OUT`)
- `ref/<Planche>.png` : maquette rendue à sa taille exacte (taille = `maquettes/canvas.json`).
- `live/<Scénario>_<L>x<H>.png` : rendu réel.
- `sbs/<Scénario>_<L>x<H>.png` : maquette | rendu côte à côte (à regarder avec Read).
- `diff/…png` : pixels qui diffèrent en rouge. `capture-results.json` : état et % d'écart par capture.

## Fichiers
- `maquettes/` : copie des planches `.dc.html` + `support.js` (= `dc-runtime.js`) + `canvas.json` (rendu via un mini-serveur HTTP : le runtime fait un `fetch`, `file://` ne marche pas).
- `lib.mjs` : serveur éphémère, bots WebSocket (`Bot`, `createWorld` salon/host/distance), pilotage du quiz/blind test, pages Playwright avec profil (`deviceId`, `deviceSecret`, `profile`, `hasRoom` dans localStorage) ; plusieurs sockets du même appareil sont acceptés par le serveur : la page et le bot « contrôleur » partagent la même identité.
- `scenarios.mjs` : les scénarios ; `compare.mjs` : sbs/diff ; `common.mjs` : chemins.

## Déterminisme du chrono
Quiz : `seconds: 20`, `count: 5`, 8 bots. Les phases à durée (lecture 5 s, question, récap 3 s) sont **figées côté page** : `Date.now` est remplacé par `endsAt - restant` (lecture 2,5 s, question 12 s, récap 1,5 s) après que la page a reçu la phase ; la révélation et les résultats n'ont pas de chrono. Les codes de room, QR et questions (tirées au hasard) varient d'une capture à l'autre ; les réponses justes/fausses des bots sont pilotées d'après les données du quiz.

## Limites connues
Pas de police emoji dans ce Chromium : les réactions s'affichent en « tofu » (rectangles), sur la maquette comme sur le rendu : ignorer. Les avatars des maquettes sont des visages placeholders, l'app a de vrais avatars : ignorer. Scénarios « approx » = pas de planche dédiée, comparés à la planche voisine.

## PWA / plein écran / veille
- **Sans défilement sur téléphone** : dans `/room`, `<html>` reçoit la classe `room-lock` (index.css) ; sous 768 px de large ou 421 px de haut le corps est figé (`position: fixed`, `overscroll-behavior: none`), seules les listes internes (joueurs > 8, thèmes, classement) défilent. Contrôle : `node scripts/visual/scroll-check.mjs [Scénarios] [LxH,…]` (scrollHeight ≤ innerHeight, scrollY reste 0, par défaut 8 scénarios × 5 tailles).
- **Écran allumé** : `src/wakelock.ts` (`useWakeLock`) — Screen Wake Lock, réacquis au retour de visibilité / réseau / reconnexion, libéré en quittant la room, silencieux si non supporté.
- **Plein écran** : bouton 44 px dans l'en-tête de la room (téléphone), `src/Install.tsx` + `src/pwa.ts` ; absent sur iPhone Safari (pas d'API) et en app installée.
- **PWA** : `public/manifest.webmanifest` (display fullscreen), `public/sw.js` (navigations réseau d'abord → `/offline.html` ; `/assets/*` cache d'abord ; jamais `/ws`, `/api`, audio ; enregistré seulement en production), bannière « Installer l'app » sur `/play` (refus mémorisé 14 jours, aide « Partager → Sur l'écran d'accueil » sur iPhone). Icônes : `node scripts/make-icons.mjs` régénère `icon-maskable-512.png`. Contrôle automatisé : `node scripts/visual/pwa-check.mjs` (manifeste, SW, hors-ligne, bannière, wake lock simulé, plein écran).

## Contrôle automatique des écrans (`screens-check.mjs`)
`corepack pnpm visual:check [--only quiz] [--roles tv,player] [--text max|normal|both] [--sizes 390x844] [--shots] [--base URL]`
Parcourt tous les scénarios du mock `/dev/screen` (aucune partie à lancer) × rôles × tailles (téléphone 320×568 / 390×844, tablette 768×1024, PC 1366×650, TV 1920×1080), avec `text=max` (pseudo de 15 « M », question 100 car., choix 30) par défaut, `--text both` pour aussi tester les textes normaux. Il faut le serveur de dev (`http://game.localtest.me`, ou `--base`) et `LD_LIBRARY_PATH` vers les libs système de Chromium (cf. plus haut).
Rôles : `tv`, `host` (animateur sur grand écran), `player`, `distance` (téléphones inclus), `phonehost` (hôte sur son téléphone, quelques écrans). Parcours cliqués `flow-*` (assistant de l'hôte : quiz / blind test / Grand Vote, recherche de thème active, catégorie dépliée « Voir tout », réglages Spicy) sur `host` et `phonehost`, et fenêtre de profil (`entry-play-edit`). Scénarios mock ajoutés : `lobby-who` (SuggestBox), `choosing-search/more/blind/blind-more/who` (miroir TV de l'assistant), `blind-summary` (SpeedSummary).
Détecte : défilement horizontal/vertical de la page, texte tronqué (« … » ou rogné), élément hors écran ou hors de son conteneur, texte sous un bouton d'angle (quitter/verrou), police < 12 px, cible tactile < 44 px, écran vide, et l'écran « Tourne ton téléphone » en paysage. Sortie : une ligne ✔/✘ par écran, `screens-check.json`, captures des échecs avec `--shots` (dans `VISUAL_OUT`, défaut `/tmp/salon-visual`). Code de sortie 1 s'il reste un échec.
**Référence avant la refonte du design system : 579/683 propres (104 en échec).** Objectif : 0.
