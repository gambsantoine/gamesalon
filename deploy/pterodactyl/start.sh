#!/usr/bin/env bash
# Démarrage sous Pterodactyl : met le code à jour (si AUTO_UPDATE=1) puis lance le serveur.
# Une mise à jour qui échoue (réseau, fichiers modifiés à la main…) n'empêche jamais le démarrage.
cd "$(dirname "$0")/../.." || exit 1

if [ "${AUTO_UPDATE:-0}" = "1" ] && [ -d .git ]; then
  echo "[update] recherche d'une nouvelle version…"
  before="$(git rev-parse HEAD 2>/dev/null || true)"
  if GIT_TERMINAL_PROMPT=0 git pull --ff-only; then
    after="$(git rev-parse HEAD 2>/dev/null || true)"
    if [ "$before" != "$after" ] || [ ! -f apps/web/dist/index.html ]; then
      echo "[update] nouvelle version : installation des dépendances et compilation du site (1 à 2 min)…"
      if corepack pnpm install --frozen-lockfile && corepack pnpm --filter @canape/web build; then
        echo "[update] terminé."
      else
        echo "[update] ÉCHEC de la compilation : le serveur démarre avec ce qui est installé."
      fi
    else
      echo "[update] déjà à jour."
    fi
  else
    echo "[update] mise à jour impossible (réseau ? fichiers modifiés ?) : démarrage de la version actuelle."
  fi
fi

export SALON_UPDATED=1 # la mise à jour vient d'être faite : le serveur ne la refait pas
exec ./apps/server/node_modules/.bin/tsx apps/server/src/main.ts
