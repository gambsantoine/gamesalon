# Contenu du blind test : un seul format JSON

Tous les thèmes sont dans `content/library/*.json`. Un fichier peut contenir plusieurs thèmes. Le schéma `content/schema.json` donne l'autocomplétion dans l'éditeur (`"$schema": "../schema.json"`) ; `content/exemples/exemple-complet.json` utilise tous les champs.

Après toute modification :

```
corepack pnpm --filter @salon/game-blindtest gen:themes   # régénère src/themes.generated.ts et src/themes.meta.generated.ts
corepack pnpm exec vitest run                               # valide chaque thème
```

Le navigateur ne reçoit que `themes.meta.generated.ts` (nom, emoji, catégorie, nombre de morceaux) : jamais les titres, sources audio ni bonnes réponses.

## Format

```json
{
  "themes": [
    {
      "theme": "Disney",                 // nom ; l'identifiant en est déduit (« disney »)
      "emoji": "🏰", "hue": 215,         // optionnels (🎵 et une teinte automatique sinon)
      "categorie": "Films & séries",     // optionnel : rangement des thèmes
      "question": "De quel film vient ce morceau ?",   // optionnel : question par défaut de la 2e information
      "musiques": [
        {
          "titre": "Hakuna Matata",
          "film": "Le Roi Lion",         // 2e information, nom libre : film, dessin_anime, serie, jeu, album, artiste, groupe…
          "youtube": "https://youtu.be/D6h-RxIP7wM",
          "debut": "0:20", "duree": 20, "refrain": "0:52",
          "demande": "info",
          "question": "Dans quel film chante-t-on Hakuna Matata ?",
          "reponse": "Le Roi Lion",
          "fausses": ["Tarzan", "Mulan", "Aladdin"]
        }
      ]
    }
  ]
}
```

| Champ du morceau | Obligatoire | Rôle |
|---|---|---|
| `titre` | oui | titre, affiché à la révélation |
| 2e information (`film`, `serie`, `artiste`…) | non, mais conseillée | l'autre réponse possible (30 caractères max) ; la première clé qui n'est pas dans ce tableau |
| **source** : `youtube` ou `itunes` ou `url` ou `fichier` | oui, **une seule** | `youtube` : lien ou identifiant de 11 caractères · `itunes` : recherche « titre artiste » (extrait de 30 s) · `url` : adresse https d'un fichier audio · `fichier` : fichier du dossier des musiques (.mp3, .m4a, .ogg) |
| `debut` | non | début de l'écoute : `20`, `"0:20"`, `"0:01:05"` (15 s par défaut pour YouTube, 0 sinon) |
| `duree` | non | durée de l'écoute et du chrono, 5 à 30 s (15 par défaut) |
| `refrain` | non | position du refrain : l'hôte a le bouton **Aller au refrain** |
| `demande` | non | `"titre"` ou `"info"` : ce que la question demande (alterné automatiquement sinon) |
| `question` | non | texte exact de la question (80 caractères max) |
| `reponse` | non | bonne réponse affichée (titre ou 2e information par défaut, 30 caractères max) |
| `fausses` | non | mauvaises réponses écrites à la main ; complétées au hasard avec les autres morceaux du thème s'il en manque pour arriver à 3 |

Les mauvaises réponses non écrites sont tirées des autres morceaux du thème (au moins 4 morceaux). Un titre qui revient plusieurs fois (« Générique ») n'est jamais demandé : on demande l'autre information. Les morceaux inutilisables sont signalés à la génération.

## Où est la musique ? (YouTube)

1. **Bibliothèque locale** : `<DATA_DIR>/music/<identifiant YouTube>.m4a` (ou `.mp3`, `.ogg`, `.opus`, `.webm`) — dossier modifiable avec `MUSIC_DIR`. Lu tel quel, sans réseau.
2. **Sinon le flux direct** : yt-dlp résout l'adresse du flux audio, le serveur le relaie sans rien écrire (comme `/dev/music`). Pendant un morceau, le serveur prépare déjà les deux suivants. Le binaire est cherché (`SALON_YTDLP`, puis le `PATH`) ou téléchargé dans `<DATA_DIR>/bin`.
3. **En dernier recours**, si YouTube refuse le flux (403), yt-dlp **télécharge** le morceau dans la bibliothèque, une fois.
4. Pour tout préparer avant une soirée : `corepack pnpm --filter @salon/server music:fill [id-de-thème…]`.

`SALON_YT_MODE` : `auto` (défaut), `stream` ou `download`.

Réglages de l'hôte pendant la partie : **saut automatique** (la première bonne réponse passe tout de suite au résultat) ou saut à la main, et **Aller au refrain**.

## Droits

Les extraits iTunes sont des aperçus fournis par Apple pour la promotion : relire les conditions d'utilisation avant toute publication. Télécharger l'audio de YouTube va à l'encontre de ses conditions d'utilisation, et les morceaux restent protégés : usage privé entre amis. Ne mets dans `url` / `fichier` que des morceaux dont tu as le droit de diffusion.
