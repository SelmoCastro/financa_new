FROM node:22-bookworm-slim AS development
RUN install -d -o node -g node /app
WORKDIR /app
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--strictPort"]

FROM development AS build
RUN npm run build

FROM nginx:stable-alpine AS production
COPY --from=build /app/dist/ /usr/share/nginx/html/
COPY nginx.production.conf /etc/nginx/conf.d/default.conf
