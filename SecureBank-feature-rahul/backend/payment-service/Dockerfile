# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY shared/package*.json ./shared/
RUN cd shared && npm install --omit=dev --no-audit --no-fund
COPY payment-service/package*.json ./payment-service/
RUN cd payment-service && npm install --omit=dev --no-audit --no-fund

FROM node:22-alpine
RUN npm install --global npm@latest --no-audit --no-fund
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=deps /app/shared ./shared
COPY --from=deps /app/payment-service/node_modules ./payment-service/node_modules
COPY shared/src ./shared/src
COPY payment-service/package*.json ./payment-service/
COPY payment-service/src ./payment-service/src
WORKDIR /app/payment-service
USER app
EXPOSE 3004
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3004/health || exit 1
CMD ["node", "src/index.js"]
