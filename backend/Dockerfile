# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS native-dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ pkg-config libcairo2-dev libpango1.0-dev \
    libjpeg62-turbo-dev libgif-dev librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./

FROM native-dependencies AS dependencies
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM dependencies AS build
COPY backend/tsconfig*.json backend/nest-cli.json ./
COPY backend/src ./src
COPY backend/scripts ./scripts
COPY backend/docker ./docker
RUN npm run build \
    && npx drizzle-kit generate --config=docker/drizzle.config.ts \
    && cat docker/generated/*.sql > docker/schema.sql

FROM native-dependencies AS production-dependencies
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=3001 TZ=America/Lima
RUN apt-get update && apt-get install -y --no-install-recommends \
    libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo \
    libgif7 librsvg2-2 fonts-dejavu-core poppler-utils \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist/src ./dist/src
COPY --from=build --chown=node:node /app/dist/scripts ./dist/scripts
COPY --from=build --chown=node:node /app/dist/docker ./dist/docker
COPY --from=build --chown=node:node /app/docker/schema.sql ./docker/schema.sql
COPY --chown=node:node backend/docker/*.cjs ./docker/
COPY --chown=node:node backend/package.json ./package.json
COPY --chown=node:node backend/templates ./templates
COPY --chown=node:node backend/assets ./assets
COPY --chown=node:node backend/drizzle ./dist/drizzle
RUN mkdir -p uploads storage/exportaciones-organizacion /run/sigma-secrets && chown -R node:node uploads storage /run/sigma-secrets
USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=12 \
    CMD ["node", "docker/healthcheck.cjs", "http://127.0.0.1:3001/health", "api"]
ENTRYPOINT ["node", "docker/runtime-env.cjs"]
CMD ["node", "dist/src/main.js"]

# HT-44: proceso independiente, sin API ni credenciales de PostgreSQL.
FROM runtime AS pdf-worker
USER root
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright PDF_CHROMIUM_SANDBOX=false
RUN npx playwright install --with-deps chromium && chmod -R a+rX /ms-playwright
USER node
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 CMD ["node", "docker/healthcheck-pdf.cjs"]
ENTRYPOINT ["node"]
CMD ["dist/src/pdf-worker/main.js"]

# La construcción sin --target conserva la imagen de API como resultado.
FROM runtime AS final
