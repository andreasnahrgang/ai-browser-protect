# syntax=docker/dockerfile:1

# Build stage: compile the gateway variant (dist-gateway) with the repo's TS config.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.gateway.json ./
COPY gateway-service ./gateway-service
COPY mcp-server ./mcp-server
COPY src ./src
COPY scripts/gateway-assets.mjs ./scripts/
RUN node scripts/gateway-assets.mjs --runtime-only
RUN npm run build:gateway

# Runtime stage: no node_modules needed; the service uses node builtins and the
# prebuilt WASM engine (crate/pkg-node).
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PG_GATEWAY_HOST=0.0.0.0 \
    PG_GATEWAY_PORT=8787
WORKDIR /app
COPY --from=build /app/dist-gateway ./dist-gateway
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/vendor/onnxruntime-web ./vendor/onnxruntime-web
# NER model assets are not in the repo; mount them at /app/models (or bake them
# in from prepared assets) when running with PG_GATEWAY_NER=transformers.
COPY crate/pkg-node ./crate/pkg-node
# Evidence volume ownership: created as root during build so a fresh named
# volume inherits node-owned /evidence on first mount (Docker copies image
# ownership into empty volumes). Without this, the first audit write crashes
# the process on a root-owned volume.
RUN mkdir -p /evidence && chown node:node /evidence
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:8787/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist-gateway/gateway-service/src/server.js"]
