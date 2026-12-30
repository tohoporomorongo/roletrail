FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/telemetry packages/telemetry
COPY services/ai/package.json services/ai/

FROM base AS build
RUN npm ci --workspace services/ai --no-audit --no-fund
COPY services/ai/tsconfig*.json services/ai/
COPY services/ai/src services/ai/src
RUN npm run build -w services/ai

FROM base AS runtime
ENV NODE_ENV=production AI_HOST=0.0.0.0
RUN npm ci --omit=dev --workspace services/ai --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/services/ai/dist services/ai/dist
COPY --chown=node:node services/ai/prompts services/ai/prompts
# Runtime uses node directly. Remove bundled package managers and their dependencies.
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules /opt/yarn-* && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
USER node
EXPOSE 8000
CMD ["node", "services/ai/dist/start.js"]
