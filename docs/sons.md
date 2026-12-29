# Sons de l'application (fichiers mp3/ogg/wav)

Dépose les fichiers dans `apps/web/src/sfx/`. **Le nom du fichier = le nom du son** ; s'il existe, il remplace la synthèse partout (jeux, télé, `/dev/sons`). Sans fichier, la synthèse reste. Tout est décodé au premier geste (pas de retard), joué via le bus maître (limiteur, bouton muet) ; le tempo (`rate`) du tic-tac fonctionne aussi.

| Fichier | Quand | Suggestion Mixkit (titre exact) |
|---|---|---|
| `intro` | début de partie | Musical reveal |
| `go` | top départ | Racing countdown timer |
| `tick` | chaque seconde finale | Clock ticker single |
| `tickLast` | dernière seconde | Fast wall clock ticking |
| `timeUp` | temps écoulé | Wrong answer bass buzzer |
| `right` | bonne réponse | Correct answer reward |
| `wrong` | mauvaise réponse | Wrong answer fail notification |
| `recap` | récap | Game show uplifting (couper) |
| `first` | 1ʳᵉ place | Magic sweep game trophy |
| `fanfare` | victoire | Medieval show fanfare announcement |
| `night` | Loup-Garou : la nuit tombe | Summer night crickets loop (+ Owl shriek) |
| `dawn` | Loup-Garou : aube | Rooster crowing in the morning |
| `howl` | Loup-Garou : loups | Wolf howling |
| `death` | Loup-Garou : mort | Classic clock gong |
| `vote` | Loup-Garou : vote | Hammer hit on wood |
| `ambience-night` | Loup-Garou : musique de nuit (boucle) | Dark Shadows |
| `ambience-day` | Loup-Garou : musique de jour (boucle) | Playground Fun |

Banques : mixkit.co (usage libre, vérifier la licence sur place), Kenney (CC0), OpenGameArt / incompetech (CC BY : crédit obligatoire). Vérifie la licence avant d'ajouter un fichier au dépôt.
Les phrases du narrateur sont à part : `apps/web/src/ww/voice/` (voir `docs/voix-narrateur.md`). Les musiques de boucle doivent boucler proprement (début = fin).
