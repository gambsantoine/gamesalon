# Contenu du blind test : un seul format JSON

Tous les thèmes sont dans `content/library/*.json`. Un fichier peut contenir plusieurs thèmes. Le schéma `content/schema.json` donne l'autocomplétion dans l'éditeur (`"$schema": "../schema.json"`) ; `content/exemples/exemple-complet.json` utilise tous les champs.

Après toute modification :

```
corepack pnpm --filter @canape/game-blindtest gen:themes   # régénère src/themes.generated.ts et src/themes.meta.generated.ts
corepack pnpm exec vitest run                               # valide chaque thème
```

Le navigateur ne reçoit que `themes.meta.generated.ts` (nom, emoji, catégorie, nombre de morceaux) : jamais les titres, sources audio ni bonnes réponses.

## Format

Un fichier = un ou plusieurs thèmes (un fichier par thème : `disney.json`, `films.json`…). Tout est en objets, chaque morceau se lit d'un coup d'œil :

```json
{
  "$schema": "../schema.json",
  "themes": [
    {
      "theme": "Disney",                  // nom ; l'identifiant en est déduit (« disney »)
      "emoji": "🏰", "hue": 215,          // optionnels (🎵 et une teinte automatique sinon)
      "categorie": "Films & séries",      // optionnel : rangement des thèmes
      "question": "De quel film vient ce morceau ?",   // optionnel : question par défaut de l'information
      "musiques": [
        {
          "titre": "Hakuna Matata",
          "info":   { "type": "film", "valeur": "Le Roi Lion" },
          "source": { "youtube": "https://youtu.be/D6h-RxIP7wM" },
          "ecoute": { "debut": "0:20", "duree": 20, "refrain": "0:52" },
          "question": {
            "demande": "info",
            "texte": "Dans quel film chante-t-on Hakuna Matata ?",
            "reponse": "Le Roi Lion",
            "fausses": ["Tarzan", "Mulan", "Aladdin"]
          }
        }
      ]
    }
  ]
}
```

| Objet du morceau | Obligatoire | Contenu |
|---|---|---|
| `titre` | oui | titre, affiché à la révélation |
| `info` | non, mais conseillée | l'autre réponse possible : `{ "type": "film", "valeur": "…" }` (`type` : film, dessin_anime, serie, jeu, album, artiste, groupe… ; `valeur` 30 caractères max) |
| `source` | oui, **une seule clé** | `youtube` : lien ou identifiant de 11 caractères · `itunes` : recherche « titre artiste » (extrait de 30 s) · `url` : adresse https d'un fichier audio · `fichier` : fichier du dossier des musiques (.mp3, .m4a, .ogg) |
| `ecoute` | non | `debut` (`20`, `"0:20"`, `"0:01:05"` ; 0 par défaut : à régler vidéo par vidéo, car l'ouverture varie) · `duree` (5 à 30 s, 15 par défaut) · `refrain` (position du refrain : bouton **Aller au refrain** de l'hôte) |
| `question` | non | `demande` (`"titre"` ou `"info"`, alterné automatiquement sinon) · `texte` (80 caractères max) · `reponse` (bonne réponse affichée, 30 max) · `fausses` (mauvaises réponses écrites à la main, complétées au hasard avec les autres morceaux du thème) |

Une clé inconnue (faute de frappe) fait échouer la génération avec le morceau concerné. Pour ajouter une notion plus tard, on ajoute un objet ou une clé : les anciens morceaux restent valables.

Les mauvaises réponses non écrites sont tirées des autres morceaux du thème (au moins 4 morceaux). Un titre qui revient plusieurs fois (« Générique ») n'est jamais demandé : on demande l'information. Les morceaux inutilisables sont signalés à la génération.

## Où est la musique ? (YouTube)

1. **Bibliothèque locale** : `<DATA_DIR>/music/<identifiant YouTube>.m4a` (ou `.mp3`, `.ogg`, `.opus`, `.webm`) — dossier modifiable avec `MUSIC_DIR`. Lu tel quel, sans réseau.
2. **Sinon le flux direct** : yt-dlp résout l'adresse du flux audio, le serveur le relaie sans rien écrire (comme `/dev/music`). Pendant un morceau, le serveur prépare déjà les deux suivants. Le binaire est cherché (`SALON_YTDLP`, puis le `PATH`) ou téléchargé dans `<DATA_DIR>/bin`.
3. **En dernier recours**, si YouTube refuse le flux (403), yt-dlp **télécharge** le morceau dans la bibliothèque, une fois.
4. Pour tout préparer avant une soirée : `corepack pnpm --filter @canape/server music:fill [id-de-thème…]`.

`SALON_YT_MODE` : `auto` (défaut), `stream` ou `download`.

Réglages de l'hôte pendant la partie : **saut automatique** (la première bonne réponse passe tout de suite au résultat) ou saut à la main, et **Aller au refrain**.

## Droits

Les extraits iTunes sont des aperçus fournis par Apple pour la promotion : relire les conditions d'utilisation avant toute publication. Télécharger l'audio de YouTube va à l'encontre de ses conditions d'utilisation, et les morceaux restent protégés : usage privé entre amis. Ne mets dans `url` / `fichier` que des morceaux dont tu as le droit de diffusion.
