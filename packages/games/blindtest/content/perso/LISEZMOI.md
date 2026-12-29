# Tes playlists de blind test (ignorées par git)

Crée ici des fichiers `*.json` (même format que `../library/`, voir `../README.md` et `../exemples/exemple-complet.json`), puis :

```
corepack pnpm --filter @canape/game-blindtest gen:themes
```

Tes thèmes apparaissent après les thèmes de base. Ces fichiers ne sont jamais commités, ni leur version générée.
Ta musique : `data/music/<identifiant YouTube>.mp3` (ou .m4a/.ogg) ou un fichier dans `apps/web/public/blindtest/audio/` (source `fichier`) ; ces dossiers sont aussi ignorés.
