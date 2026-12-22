# Contenu du quiz : thèmes en JSON

Un thème = un fichier `content/themes/<id>.json`. Après ajout ou modification :

```
corepack pnpm --filter @salon/game-quiz gen:themes   # régénère src/themes.generated.ts
corepack pnpm exec vitest run                          # valide chaque thème
```

Images : à placer dans `apps/web/public/quiz/<id>/` et référencées par `/quiz/<id>/fichier.svg` (ou .png/.webp/.jpg).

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
      "text": "Quelle est la capitale du Canada ?",   // obligatoire, 140 car. max
      "image": "/quiz/geographie-monde/gm01.svg",      // optionnel
      "choices": [ { "text": "Toronto" }, { "text": "Ottawa" }, { "text": "Montréal" } ],
      "correct": [1],                 // indices des bons choix
      "multiple": false,              // true = cases à cocher + « Valider »
      "seconds": 15                   // 5 à 30 : le temps est défini par la question
    }
  ]
}
```

## Règles (vérifiées par les tests)

- Au moins **40 questions** par thème, `id` uniques.
- 2, 3, 4 ou 6 choix. Texte de choix : 30 caractères max. Un choix peut être `{ "image": "..." }`.
- Réponse unique : exactement 1 bonne réponse. Réponse multiple : au moins 2 bonnes réponses et au moins 1 mauvaise.
- Alternance : environ 25 % de questions avec image (question ou choix), 20 à 35 % à réponse multiple, le reste à réponse unique ; mélanger 2, 3, 4 et 6 choix.
- `seconds` : 10 s (vrai/faux) à 30 s (réponse multiple longue). Aucune bonne réponse n'est affichée aux joueurs avant la fin du chrono.
