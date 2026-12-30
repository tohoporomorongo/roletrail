FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/telemetry packages/telemetry
COPY services/api/package.json services/api/
COPY web/package.json web/

FROM base AS build
RUN npm ci --workspace services/api --workspace web --no-audit --no-fund
COPY services/api/tsconfig*.json services/api/
COPY services/api/src services/api/src
COPY web web
RUN npm run build -w services/api -w web

FROM base AS runtime
ENV NODE_ENV=production API_HOST=0.0.0.0
RUN npm ci --omit=dev --workspace services/api --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/services/api/dist services/api/dist
COPY --from=build /app/web/dist web/dist
COPY --from=build /app/web/roletrail/dist web/roletrail/dist
COPY infra/schema.sql infra/schema.sql
# Runtime uses node directly. Remove bundled package managers and their dependencies.
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules /opt/yarn-* && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
USER node
EXPOSE 3000
CMD ["node", "services/api/dist/start.js"]
