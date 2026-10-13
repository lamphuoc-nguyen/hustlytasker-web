# Web image for the VPS stack (hustlytasker-api/docker-compose.yml, service `web`): Next.js standalone server on port 80,
# behind Caddy on the same origin as the API (/api/* goes to `api`, everything else here).
#
# NEXT_PUBLIC_* are inlined into the browser bundle at BUILD time — the container's runtime env cannot change them.
#   NEXT_PUBLIC_API_URL=""  (default) = same-origin calls (/api/...). Leave it empty for the Caddy setup; a build without the
#                           variable at all would call http://localhost:8080 from the user's browser (lib/api/client.ts).
#   NEXT_PUBLIC_PADDLE_ENVIRONMENT must match the API's PADDLE_ENVIRONMENT ("sandbox" on staging, "production" live).
#
# Build (from FE/):
#   docker build -t ghcr.io/lamphuoc-nguyen/hustlytasker-web:<tag> \
#     --build-arg NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=<client token> --build-arg NEXT_PUBLIC_PADDLE_ENVIRONMENT=sandbox .
# Check after a build that no bundle calls localhost:  docker run --rm --entrypoint sh <image> -c \
#   "grep -rl 'localhost:8080' .next/static || echo clean"

# --- Dependencies ---
FROM node:22.19.0-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- Build ---
FROM node:22.19.0-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_API_URL=""
ARG NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=""
ARG NEXT_PUBLIC_PADDLE_ENVIRONMENT="sandbox"
ARG NEXT_PUBLIC_REALTIME_ENABLED="false"
# "true" only for the pre-cutover trial image of hustlytasker.com (components/trial-banner.tsx). Production: leave unset.
ARG NEXT_PUBLIC_TRIAL_MODE="false"
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=$NEXT_PUBLIC_PADDLE_CLIENT_TOKEN \
    NEXT_PUBLIC_PADDLE_ENVIRONMENT=$NEXT_PUBLIC_PADDLE_ENVIRONMENT \
    NEXT_PUBLIC_REALTIME_ENABLED=$NEXT_PUBLIC_REALTIME_ENABLED \
    NEXT_PUBLIC_TRIAL_MODE=$NEXT_PUBLIC_TRIAL_MODE \
    NEXT_TELEMETRY_DISABLED=1
# `prebuild` copies the pdf.js worker into public/ (scripts/copy-pdf-worker.mjs).
RUN npm run build

# --- Runtime ---
FROM node:22.19.0-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=80 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Port 80 as a non-root user works because Docker (20.10+) sets net.ipv4.ip_unprivileged_port_start=0 in the container.
USER node
EXPOSE 80
CMD ["node", "server.js"]
