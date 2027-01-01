# Design system Canapé Club

Code : `apps/web/src/ds/` (`tokens.css`, `index.tsx`, `useLayout.ts`). Catalogue visuel : `/dev/ds` (dev seulement). Contrôle automatique : `corepack pnpm visual:check`.

## Deux dispositions, pas plus
- **phone** : largeur < 768 px, **portrait uniquement**. En paysage `RotateOverlay` couvre tout (« Tourne ton téléphone ») : détecté en JS (`phoneInLandscape` : écran tactile dont le petit côté < 600 px, orientation de l'écran, jamais la hauteur de la fenêtre, sinon le clavier ouvert déclenche l'écran). `manifest.webmanifest` : `orientation: portrait`.
- **wide** : TV, PC, tablette. Fluide, contenu centré et borné (`--ds-content`), pas de mode extra-large.
- `useLayout()` est le SEUL endroit qui décide. Le **rôle** (tv / hôte / joueur / distanciel) décide *quoi* afficher, la disposition décide *comment*. Plus de `big`, `ScaleCtx`, `unitPx`, `stagePx`, `.u-host`, `zoom`.

## Règles
1. Unité unique `--s` (≈ 1 px à la taille de référence : téléphone 390×760, grand écran 1440×900). Tailles = `calc(n * var(--s))`, avec plancher lisible : police ≥ 12 px, cible tactile ≥ 44 px. Pas d'autre px fixe.
2. Un texte à lire n'est **jamais** tronqué (pas de `…`) : le conteneur s'agrandit, le texte passe à la ligne (`overflow-wrap:anywhere`, `text-wrap:balance`) ou la taille suit la longueur (`Prompt`). Pires cas réels : pseudo 15 « M », question 100, choix 30, indice 24.
3. Trop de contenu = la zone **défile** (`overflow-y:auto`, `PlayerList scroll/autoScroll`), jamais un débordement de page. Auto-défilement sur la TV pour les listes.
4. Pas de répétition d'info sur un même écran (code de room, question, compteur). Le pied (`StatusBar`) ne remet pas le code de room.
5. En-tête = `Screen` : code de room + chrono + son à gauche, repère au centre, icône(s) d'angle à droite (`corners` = nombre d'icônes fixes : 1 quitter, 2 verrou + quitter) avec réserve d'espace garantie.
6. Pas de composant d'interface partagé entre jeux hors de `ds/` ; un besoin manquant s'ajoute à `ds/`, pas dans la vue du jeu.
7. Rien n'est « fini » tant que `visual:check` n'est pas à 0 échec sur le périmètre ET que les captures ont été regardées.

## Composants
`Screen`, `Button` (lime / ghost / danger / icon), `PlayerChip`, `PlayerList`, `Prompt`, `Choices` + `ChoiceCard`, `StatusBar`, `SecretCard`, `RotateOverlay`, `useAutoScroll`.
Formulaires et choix (`ds/form.tsx`, ré-exportés par `ds`) : `Wizard` (assistant plein écran / fenêtre / miroir TV), `GAMES`, `GameCard` + `Games`, `SearchBox`, `Alert`, `Hint`, `OptionCard` + `OptionCards`, `Pill` + `Pills`, `TextField`.
Propres à un écran, hors socle : `ds/who.tsx` (tuiles joueur, classement du Grand Vote), `ds/pick.tsx` (`Recap`), `ds/quiz.tsx`, `ds/blind.tsx`, `ds/undercover.tsx`, `ds/lobby.tsx`, `ds/results.tsx`, `ds/entry.tsx`.
