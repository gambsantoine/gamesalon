# syntax=docker/dockerfile:1
FROM node:22-slim AS base
ENV CI=true
RUN corepack enable
WORKDIR /app

# ---- dev : serveur + Vite avec rechargement (docker compose up) ----
FROM base AS dev
COPY . .
RUN pnpm install --frozen-lockfile
EXPOSE 3000 5173
CMD ["sh", "-c", "pnpm --filter @salon/server dev & pnpm --filter @salon/web dev & wait"]

# ---- build : compile le front ----
FROM dev AS build
RUN pnpm --filter @salon/web build

# ---- prod : un seul processus Node qui sert l'API, le WebSocket et le front ----
FROM base AS prod
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data STATIC_DIR=/app/apps/web/dist
COPY --from=build /app /app
VOLUME /data
EXPOSE 3000
CMD ["pnpm", "--filter", "@salon/server", "start"]
