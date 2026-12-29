# Contenu du quiz : thèmes en JSON

Un thème = un fichier `content/themes/<id>.json`. Après ajout ou modification :

```
corepack pnpm --filter @canape/game-quiz gen:themes   # régénère src/themes.generated.ts
corepack pnpm exec vitest run                          # valide chaque thème
```

Images : uniquement des **images réelles libres de droits** (Wikimedia Commons : domaine public, CC0, CC BY, CC BY-SA), **800 px de large maximum**, idéalement moins de 150 Ko. À placer dans `apps/web/public/quiz/<id>/` et référencées par `/quiz/<id>/fichier.jpg` (ou .png/.webp). Aucune image générée automatiquement (pas de schémas ou de SVG dessinés par script), aucune affiche, capture de film/jeu ou logo. Chaque image doit être créditée dans `apps/web/public/quiz/CREDITS.md` (fichier, titre Commons, auteur, licence, page source). Une image ne doit jamais révéler la réponse par un texte écrit dessus.

## Format

```json
{
  "id": "geographie-monde",          // minuscules, chiffres, tirets ; = nom du fichier
  "name": "Géographie du monde",
  "emoji": "🌍",
  "hue": 140,                         // 0-360, pastille du thème
  "category": "Culture et loisirs",   // optionnel
  "questions": [
    {
      "id": "gm01",                   // unique dans le thème
      "text": "Quelle est la capitale du Canada ?",   // obligatoire, 100 car. max
      "image": "/quiz/geographie-monde/gm01.png",      // optionnel
      "seconds": 15,                  // 5 à 30 : le temps est défini par la question
      "choices": [
        { "text": "Toronto" },
        { "text": "Ottawa", "correct": true },
        { "text": "Montréal" }
      ]
    }
  ]
}
```

Une bonne réponse est marquée **sur le choix lui-même** (`"correct": true`). Plusieurs bonnes réponses = question à réponses multiples (cases à cocher + « Valider ») : il n'y a pas de champ `multiple`. Un choix peut être `{ "image": "…", "correct": true }`. Un champ inconnu fait échouer la génération avec la question concernée.

## Règles (vérifiées par les tests)

- Au moins **40 questions** par thème, `id` uniques.
- 2, 3, 4 ou 6 choix. Texte de choix : 30 caractères max. Un choix peut être `{ "image": "..." }`.
- Réponse unique : exactement 1 bonne réponse. Réponse multiple : au moins 2 bonnes réponses et au moins 1 mauvaise.
- Alternance : **25 % de questions avec image au plus** (question ou choix ; une question sans image valide vaut mieux qu'une mauvaise image), 20 à 35 % à réponse multiple, le reste à réponse unique ; mélanger 2, 3, 4 et 6 choix.
- `seconds` : 10 s (vrai/faux) à 30 s (réponse multiple longue). Aucune bonne réponse n'est affichée aux joueurs avant la fin du chrono.
