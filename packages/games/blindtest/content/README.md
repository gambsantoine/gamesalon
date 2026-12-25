# Contenu du blind test : thèmes en JSON

Deux formats, assemblés par la même commande :

| Dossier | Format | Pour |
|---|---|---|
| `content/library/*.json` | **simple** (ci-dessous) : titre + lien YouTube | ajouter des musiques très vite |
| `content/themes/*.json` | complet (choix, réponses, sources iTunes / URL / fichier à la main) | contrôle total |

## Ajouter des musiques : le format simple (`content/library/`)

```json
{
  "themes": [
    {
      "theme": "Disney",                // nom du thème (l'identifiant en est déduit : « disney »)
      "emoji": "🏰", "hue": 215,        // optionnels (🎵 et une teinte automatique sinon)
      "categorie": "Films & séries",    // optionnel
      "musiques": [
        { "titre": "Libérée, délivrée", "film": "La Reine des Neiges", "youtube": "https://www.youtube.com/watch?v=vzgInDxzyGU" },
        { "titre": "Hakuna Matata", "film": "Le Roi Lion", "youtube": "https://youtu.be/D6h-RxIP7wM",
          "refrain": "0:52", "debut": "0:20", "duree": 20 }
      ]
    }
  ]
}
```

- **`titre`** + **un second champ au nom libre** : `film`, `dessin_anime`, `serie`, `jeu`, `album`, `artiste`… (la première clé qui n'est pas réservée). C'est l'autre réponse possible : le jeu demande tantôt le titre, tantôt cette information (« De quel film vient ce morceau ? », « Qui interprète ce morceau ? »).
- **`youtube`** : lien (`watch?v=`, `youtu.be/`, `shorts/`…) ou identifiant de 11 caractères.
- **`refrain`** (optionnel) : position du refrain, `"1:05"`, `"0:01:05"` ou `65`. L'hôte a alors le bouton **Aller au refrain** pendant l'écoute.
- **`debut`** (optionnel, 15 s par défaut) : d'où commence l'écoute. **`duree`** (optionnel, 15 s par défaut, 5 à 30) : durée de l'écoute et du chrono.
- **Tout contrôler à la main** (tous optionnels, par morceau) :

| Champ | Rôle |
|---|---|
| `demande` | `"titre"` ou `"info"` : ce que la question demande (sinon alterné automatiquement) |
| `question` | texte exact de la question (80 caractères max) |
| `reponse` | bonne réponse affichée (30 caractères max ; sinon le titre ou la 2e information) |
| `fausses` | tes mauvaises réponses (30 caractères max) ; s'il en manque pour arriver à 3, elles sont complétées au hasard |

  Au niveau du thème : `categorie`, `emoji`, `hue`, `question` (question par défaut). Un exemple qui utilise **tous** les champs : `content/exemples/exemple-complet.json` ; le schéma `content/schema.json` donne l'autocomplétion dans l'éditeur (`"$schema": "../schema.json"`).
- Sinon, les 3 mauvaises réponses sont tirées des autres morceaux du thème (au moins 4 morceaux différents, textes de 30 caractères au plus). Un titre qui revient plusieurs fois (« Générique ») n'est jamais demandé : on demande l'autre information. Les morceaux inutilisables sont signalés à la génération.
- Le fichier d'origine `{ "theme", "nombre"?, "musiques": [{ "id"?, "titre", "film", "youtube" }] }` fonctionne tel quel.

Après toute modification : `corepack pnpm --filter @salon/game-blindtest gen:themes` puis `corepack pnpm exec vitest run`.

### Où est la musique ? (bibliothèque locale, puis yt-dlp)

1. **Bibliothèque locale** : `<DATA_DIR>/music/<identifiant YouTube>.m4a` (ou `.mp3`, `.ogg`, `.opus`, `.webm`) — dossier modifiable avec `MUSIC_DIR`. Un fichier déposé là est lu tel quel, sans réseau.
2. **Sinon le flux direct** : yt-dlp résout l'adresse du flux audio et le serveur le relaie en direct, sans rien écrire (comme sur `/dev/music`). Pendant un morceau, le serveur prépare déjà les deux suivants. Le binaire est cherché (`SALON_YTDLP`, puis le `PATH`) ou téléchargé tout seul dans `<DATA_DIR>/bin`.
3. **En dernier recours seulement**, si YouTube refuse le flux (403, fréquent), yt-dlp **télécharge** le morceau dans la bibliothèque, une seule fois : les parties suivantes le trouvent déjà là.
4. Pour ne pas attendre au premier morceau d'une partie : `corepack pnpm --filter @salon/server music:fill [id-de-thème…]` remplit la bibliothèque à l'avance.

`SALON_YT_MODE` : `auto` (défaut, l'ordre ci-dessus), `stream` (flux direct seulement) ou `download` (téléchargement seulement).

Réglages de l'hôte pendant la partie : **saut automatique** (la première bonne réponse passe tout de suite au résultat) ou saut à la main, et **Aller au refrain**.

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

### Sources audio du format complet

| `source` | Effet |
|---|---|
| `{ "type": "itunes", "query": "titre artiste" }` | Le serveur cherche le morceau via l'API iTunes Search (pays FR) et relaie l'extrait de 30 s (`previewUrl`) ainsi que la pochette. Requête précise : titre + artiste. |
| `{ "type": "url", "url": "https://…/morceau.mp3" }` | Fichier audio direct (`.mp3`, `.m4a`, `.ogg`). Les adresses privées / locales sont refusées (anti-SSRF). |
| `{ "type": "youtube", "id": "vzgInDxzyGU" }` | Morceau entier via la bibliothèque locale / yt-dlp (voir plus haut). `start`, `end` (sans plafond de 30 s) et `chorus` (refrain, en secondes) sont acceptés. |
| `{ "type": "file", "path": "mon-morceau.mp3" }` | Fichier local dans `apps/web/public/blindtest/audio/` (chemin relatif, sans `..`). Donne-lui un nom **non devinable** : le dossier n'est jamais servi directement, seul le relais le lit. |

`cover` (optionnel) : chemin local d'une pochette (`/blindtest/covers/x.jpg`, dans `apps/web/public`) pour les sources `url` et `file`. Pour `itunes`, la pochette vient du relais.

## Règles (vérifiées par les tests)

- Au moins **40 morceaux** par thème, `id` uniques.
- Exactement **4 choix**, tous différents, 30 caractères au plus ; les 3 faux choix sont plausibles (même genre, même époque), jamais une bonne réponse possible. Faits exacts uniquement.
- `ask` : mélanger `title` et `artist` ; la bonne réponse change de position d'un morceau à l'autre.
- `seconds` entier de 5 à 30 ; `start >= 0`, `end > start`, `end <= 30` ; `end - start >= seconds` (l'audio couvre tout le chrono).
- Aucune réponse n'est affichée ni envoyée avant la révélation ; l'URL audio n'est jamais envoyée à un client.

## Droits

Les extraits iTunes sont des aperçus fournis par Apple pour la promotion : relire les conditions d'utilisation de l'API iTunes Search et des aperçus avant toute publication. Télécharger l'audio de YouTube va à l'encontre de ses conditions d'utilisation, et les morceaux restent protégés : réserve cette fonction à un usage privé entre amis. Ne mets dans `file` / `url` que des morceaux dont tu as le droit de diffusion.
