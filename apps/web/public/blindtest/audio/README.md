# Fichiers audio locaux du blind test

Dépose ici les fichiers `.mp3`, `.m4a` ou `.ogg` référencés par `{ "type": "file", "path": "nom.mp3" }` dans
`packages/games/blindtest/content/themes/*.json`.

- Donne-leur un nom **non devinable** (ex. `k7f3x9q2.mp3`) : ce dossier n'est jamais servi directement
  (`/blindtest/audio/...` renvoie 404), seul le relais `GET /api/audio/:token` du serveur les lit, avec un jeton lié à la partie.
- Ne mets que des morceaux dont tu as le droit de diffusion.
- Le dossier est vide par défaut : les thèmes fournis utilisent des extraits iTunes (`source.type = "itunes"`).
