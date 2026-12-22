# Contenu du blind test : thèmes en JSON

Un thème = un fichier `content/themes/<id>.json`. Après ajout ou modification :

```
corepack pnpm --filter @salon/game-blindtest gen:themes   # régénère src/themes.generated.ts et src/themes.meta.generated.ts
corepack pnpm exec vitest run                               # valide chaque thème
```

Le navigateur ne reçoit que `themes.meta.generated.ts` (nom, emoji, nombre de morceaux) : jamais les titres, artistes, sources audio ni bonnes réponses.

## Format

```json
{
  "id": "tubes-francais",            // minuscules, chiffres, tirets ; = nom du fichier
  "name": "Tubes français",
  "emoji": "🥖",
  "hue": 215,                         // 0-360, pastille du thème
  "category": "Musique",              // optionnel
  "tracks": [
    {
      "id": "fr01",                   // unique dans le thème
      "title": "Alors on danse",
      "artist": "Stromae",
      "ask": "title",                 // "title" : les 4 choix sont des titres ; "artist" : des artistes
      "choices": [ { "text": "Papaoutai" }, { "text": "Alors on danse" }, { "text": "Formidable" }, { "text": "Tous les mêmes" } ],
      "correct": [1],                 // indice de LA bonne réponse ; son texte = title (ask=title) ou artist (ask=artist)
      "seconds": 15,                  // 5 à 30 : durée de l'écoute et du chrono, définie par le morceau
      "source": { "type": "itunes", "query": "Alors on danse Stromae" },
      "start": 0,                     // optionnel : début dans l'extrait (s), 0 par défaut
      "end": 15                       // optionnel : fin dans l'extrait (s), start + seconds par défaut
    }
  ]
}
```

### Sources audio (aucune ne passe par YouTube)

| `source` | Effet |
|---|---|
| `{ "type": "itunes", "query": "titre artiste" }` | Le serveur cherche le morceau via l'API iTunes Search (pays FR) et relaie l'extrait de 30 s (`previewUrl`) ainsi que la pochette. Requête précise : titre + artiste. |
| `{ "type": "url", "url": "https://…/morceau.mp3" }` | Fichier audio direct (`.mp3`, `.m4a`, `.ogg`). Les adresses privées / locales sont refusées (anti-SSRF). |
| `{ "type": "file", "path": "mon-morceau.mp3" }` | Fichier local dans `apps/web/public/blindtest/audio/` (chemin relatif, sans `..`). Donne-lui un nom **non devinable** : le dossier n'est jamais servi directement, seul le relais le lit. |

`cover` (optionnel) : chemin local d'une pochette (`/blindtest/covers/x.jpg`, dans `apps/web/public`) pour les sources `url` et `file`. Pour `itunes`, la pochette vient du relais.

## Règles (vérifiées par les tests)

- Au moins **40 morceaux** par thème, `id` uniques.
- Exactement **4 choix**, tous différents, 30 caractères au plus ; les 3 faux choix sont plausibles (même genre, même époque), jamais une bonne réponse possible. Faits exacts uniquement.
- `ask` : mélanger `title` et `artist` ; la bonne réponse change de position d'un morceau à l'autre.
- `seconds` entier de 5 à 30 ; `start >= 0`, `end > start`, `end <= 30` ; `end - start >= seconds` (l'audio couvre tout le chrono).
- Aucune réponse n'est affichée ni envoyée avant la révélation ; l'URL audio n'est jamais envoyée à un client.

## Droits

Les extraits iTunes sont des aperçus fournis par Apple pour la promotion : relire les conditions d'utilisation de l'API iTunes Search et des aperçus avant toute publication. Ne mets dans `file` / `url` que des morceaux dont tu as le droit de diffusion.
