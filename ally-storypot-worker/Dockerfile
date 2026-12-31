# Ally Storypot's render worker: headless Chromium draws every frame, ffmpeg joins them.
#
# Build from the repository root, because the worker draws with the player library that
# lives in ally-web:
#   docker build -f ally-storypot-worker/Dockerfile -t storypot-worker .
#
# The container needs two settings and nothing else: STORYPOT_API_URL and STORYPOT_WORKER_KEY.
# It holds no database, storage or model credentials, and it listens on no port.
FROM node:22-bookworm-slim

# Chromium and ffmpeg from Debian. The player embeds its own fonts (Latin and Devanagari);
# Noto is the fallback for anything else an organisation types, so it is never drawn as boxes.
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ffmpeg \
    fonts-noto-core \
    fonts-noto-color-emoji \
 && apt-get clean && rm -rf /var/lib/apt/lists/*

WORKDIR /app/ally-storypot-worker

COPY ally-storypot-worker/package.json ally-storypot-worker/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY ally-storypot-worker/tsconfig.json ./
COPY ally-storypot-worker/src ./src
# The worker imports the player by relative path (../../ally-web/libs/storypot-player/src).
# Its package.json comes too: it is what marks those files as ES modules.
COPY ally-web/libs/storypot-player/package.json /app/ally-web/libs/storypot-player/package.json
COPY ally-web/libs/storypot-player/src /app/ally-web/libs/storypot-player/src

ENV NODE_ENV=production \
    STORYPOT_CHROME_PATH=/usr/bin/chromium \
    # Chromium's own sandbox cannot start inside an unprivileged container. The container is
    # the boundary instead: non-root, no capabilities, read-only files, no credentials but the
    # worker key (see the compose file in the infra repo).
    STORYPOT_CHROME_NO_SANDBOX=1 \
    HOME=/tmp

USER node

# node directly, not npm, so SIGTERM reaches the worker and it finishes the video in hand.
CMD ["node", "--import", "tsx", "src/cli.ts", "work"]
