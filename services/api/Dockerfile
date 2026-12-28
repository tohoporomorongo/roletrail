FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY services/api/package.json services/api/
COPY web/package.json web/

FROM base AS build
RUN npm ci --no-audit --no-fund
COPY services/api/tsconfig*.json services/api/
COPY services/api/src services/api/src
COPY web web
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production API_HOST=0.0.0.0
RUN npm ci --omit=dev --workspace services/api --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/services/api/dist services/api/dist
COPY --from=build /app/web/dist web/dist
COPY --chown=node:node services/api/prompts services/api/prompts
USER node
EXPOSE 3000
CMD ["node", "services/api/dist/start.js"]
