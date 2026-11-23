# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM dependencies AS build
ARG BACKEND_INTERNAL_URL=http://backend:3001
ENV NEXT_TELEMETRY_DISABLED=1 BUILD_STANDALONE=true
# La URL es interna y pública en su naturaleza; nunca es una credencial.
ENV BACKEND_INTERNAL_URL=${BACKEND_INTERNAL_URL}
COPY frontend/ ./
# modules/monitoreo/analisis-datos.api.ts reexporta los tipos del contrato del
# backend (HT-88) con la ruta relativa ../../../backend/src/...; desde /app eso
# es /backend/src/... Solo son tipos: no llegan a la imagen de runtime.
COPY backend/src/modules/analisis-gases/analisis-datos.contrato.ts /backend/src/modules/analisis-gases/analisis-datos.contrato.ts
RUN npm run build

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --chown=node:node backend/docker/healthcheck.cjs ./healthcheck.cjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=12 \
    CMD ["node", "healthcheck.cjs", "http://127.0.0.1:3000/login", "web"]
CMD ["node", "server.js"]
