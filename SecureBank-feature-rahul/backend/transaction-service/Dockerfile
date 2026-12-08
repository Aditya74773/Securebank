# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY shared/package*.json ./shared/
RUN cd shared && npm install --omit=dev --no-audit --no-fund
COPY transaction-service/package*.json ./transaction-service/
RUN cd transaction-service && npm install --omit=dev --no-audit --no-fund

FROM node:22-alpine
RUN npm install --global npm@latest --no-audit --no-fund
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=deps /app/shared ./shared
COPY --from=deps /app/transaction-service/node_modules ./transaction-service/node_modules
COPY shared/src ./shared/src
COPY transaction-service/package*.json ./transaction-service/
COPY transaction-service/src ./transaction-service/src
WORKDIR /app/transaction-service
USER app
EXPOSE 3003
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3003/health || exit 1
CMD ["node", "src/index.js"]
