#!/usr/bin/env bash
# Build le front puis lance le serveur local (hors Docker) : http://127.0.0.1:${VISUAL_PORT:-3917}
# Usage : scripts/visual/serve.sh [--nobuild]   |   scripts/visual/serve.sh stop
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SCRATCH="${VISUAL_SCRATCH:-/tmp/claude-1000/s/447540243147/scratchpad}"
PORT="${VISUAL_PORT:-3917}"
PIDF="$SCRATCH/visual-server.pid"
if [ "${1:-}" = stop ]; then
  if [ -f "$PIDF" ]; then pkill -P "$(cat "$PIDF")" 2>/dev/null || true; kill "$(cat "$PIDF")" 2>/dev/null || true; fi
  rm -f "$PIDF"; echo arrêté; exit 0
fi
cd "$ROOT"
[ "${1:-}" = "--nobuild" ] || corepack pnpm --filter @canape/web build
# relance propre de NOTRE serveur uniquement (jamais Docker)
if [ -f "$PIDF" ]; then pkill -P "$(cat "$PIDF")" 2>/dev/null || true; kill "$(cat "$PIDF")" 2>/dev/null || true; fi
mkdir -p "$SCRATCH/visual-data"
rm -f "$SCRATCH"/visual-data/salon.sqlite*
cd apps/server
NODE_ENV=production PORT="$PORT" DATA_DIR="$SCRATCH/visual-data" STATIC_DIR="$ROOT/apps/web/dist" \
  nohup corepack pnpm exec tsx src/main.ts > "$SCRATCH/visual-server.log" 2>&1 &
echo $! > "$PIDF"
for i in $(seq 1 60); do
  if curl -fs "http://127.0.0.1:$PORT/" >/dev/null 2>&1; then echo "serveur prêt sur :$PORT (pid $(cat "$PIDF"))"; exit 0; fi
  sleep 0.5
done
echo "échec du démarrage, voir $SCRATCH/visual-server.log" >&2; exit 1
