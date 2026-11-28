FROM node:22-bookworm-slim
RUN install -d -o node -g node /app
WORKDIR /app
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node . .
EXPOSE 8081
CMD ["npm", "start", "--", "--dev-client", "--lan", "--port", "8081"]
