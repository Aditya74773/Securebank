# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY shared/package*.json ./shared/
RUN cd shared && npm install --omit=dev --no-audit --no-fund
COPY fraud-detection-service/package*.json ./fraud-detection-service/
RUN cd fraud-detection-service && npm install --omit=dev --no-audit --no-fund

FROM node:22-alpine
RUN npm install --global npm@latest --no-audit --no-fund
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=deps /app/shared ./shared
COPY --from=deps /app/fraud-detection-service/node_modules ./fraud-detection-service/node_modules
COPY shared/src ./shared/src
COPY fraud-detection-service/package*.json ./fraud-detection-service/
COPY fraud-detection-service/src ./fraud-detection-service/src
WORKDIR /app/fraud-detection-service
USER app
EXPOSE 3005
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3005/health || exit 1
CMD ["node", "src/index.js"]
