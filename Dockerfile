# syntax=docker/dockerfile:1
FROM node:22-slim AS base
ENV CI=true
RUN corepack enable
WORKDIR /app

# ---- dev : serveur + Vite avec rechargement (docker compose up) ----
FROM base AS dev
# yt-dlp pour le blind test YouTube (docker-compose.dev.yml : INSTALL_YTDLP=1)
ARG INSTALL_YTDLP=0
RUN if [ "$INSTALL_YTDLP" = "1" ]; then \
      apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
      && case "$(uname -m)" in aarch64|arm64) f=yt-dlp_linux_aarch64 ;; *) f=yt-dlp_linux ;; esac \
      && curl -fsSL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/$f" -o /usr/local/bin/yt-dlp \
      && chmod +x /usr/local/bin/yt-dlp; \
    fi
COPY . .
RUN pnpm install --frozen-lockfile
EXPOSE 3000 5173
CMD ["sh", "-c", "pnpm --filter @canape/server dev & pnpm --filter @canape/web dev & wait"]

# ---- build : compile le front ----
FROM dev AS build
RUN pnpm --filter @canape/web build

# ---- prod : un seul processus Node qui sert l'API, le WebSocket et le front ----
FROM base AS prod
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data STATIC_DIR=/app/apps/web/dist
# Outil de test /dev/music (lien YouTube) : yt-dlp n'est installé que sur demande (--build-arg INSTALL_YTDLP=1), jamais utilisé par les jeux.
ARG INSTALL_YTDLP=0
RUN if [ "$INSTALL_YTDLP" = "1" ]; then \
      apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
      && case "$(uname -m)" in aarch64|arm64) f=yt-dlp_linux_aarch64 ;; *) f=yt-dlp_linux ;; esac \
      && curl -fsSL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/$f" -o /usr/local/bin/yt-dlp \
      && chmod +x /usr/local/bin/yt-dlp; \
    fi
COPY --from=build /app /app
VOLUME /data
EXPOSE 3000
CMD ["pnpm", "--filter", "@canape/server", "start"]
