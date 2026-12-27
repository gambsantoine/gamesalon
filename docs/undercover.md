# Undercover : règles et suivi

Identifiant `undercover` (`packages/games/undercover`, vue `apps/web/src/pages/UndercoverView.tsx`, textes `tx` dans `i18n.ts`). Aucun réglage.

## Règles
- 3 à 12 joueurs, l'hôte joue. Mot secret par joueur (maintenir le doigt pour le voir). Civils : mot A ; Undercover : mot B proche ; Mr White : aucun mot.
- Répartition auto : 3–5 → 1 UC ; 6–8 → 1 UC + Mr White ; 9–12 → 2 UC + Mr White.
- **L'Undercover ne sait pas qu'il l'est** (le serveur lui renvoie le rôle « civil ») ; seul Mr White connaît son rôle.
- Tour : indices (1 mot chacun, 20 s, ordre aléatoire, Mr White jamais premier) → discussion 90 s → vote 30 s (anonyme, pas pour soi) → révélation. Égalité : revote entre ex æquo, puis tirage.
- Mr White éliminé : une tentative pour deviner le mot des civils (30 s) ; juste = il gagne seul.
- Fin : civils quand plus d'infiltré ; infiltrés quand ils sont au moins aussi nombreux que les civils. Points : civils 100, infiltrés/Mr White 150.
- Paires de mots : `content/words.json` (159 paires, à relire).

## Reste à faire
Scénarios `/dev` (mock), sons, test WebSocket de bout en bout, captures TV/téléphone, essai réel à 3+ joueurs, réglage des durées.
