FROM node:22-bookworm-slim AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o node -g node /app
WORKDIR /app
ENV HOST=0.0.0.0
USER node

FROM base AS development
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node prisma/schema.prisma ./prisma/schema.prisma
RUN npm ci --no-audit --no-fund
COPY --chown=node:node . .
EXPOSE 3000
CMD ["sh", "-c", "npm run build && exec node dist/main.js"]

FROM development AS build
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM base AS production
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/dist ./dist
EXPOSE 3000
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
