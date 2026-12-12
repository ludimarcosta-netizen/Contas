FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY sistema/package*.json ./
RUN npm ci
COPY sistema/ ./
RUN NEXT_TELEMETRY_DISABLED=1 npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production DATA_FILE=/app/database/portal.sqlite
COPY sistema/package*.json ./
RUN npm ci --omit=dev && mkdir -p /app/database && chown node:node /app/database
COPY --from=build /app/.next ./.next
RUN mkdir -p /app/.next/cache && chown -R node:node /app/.next/cache
COPY sistema/next.config.mjs ./
COPY sistema/migrations ./migrations
COPY sistema/lib/*.mjs ./lib/
COPY sistema/scripts ./scripts
USER node
EXPOSE 3105
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3105"]
