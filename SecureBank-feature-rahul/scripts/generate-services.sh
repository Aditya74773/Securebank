#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

make_service() {
  local name="$1" port="$2" desc="$3" routes_md="$4" routes_js="$5"
  local dir="backend/$name"
  mkdir -p "$dir/src" "$dir/tests"

  cat > "$dir/package.json" <<JSON
{
  "name": "$name",
  "version": "0.1.0",
  "private": true,
  "description": "$desc",
  "main": "src/index.js",
  "scripts": {
    "start": "node src/index.js",
    "dev": "node --watch src/index.js",
    "test": "node --test tests/"
  },
  "engines": {
    "node": ">=20"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2"
  }
}
JSON

  cat > "$dir/Dockerfile" <<DOCKER
# syntax=docker/dockerfile:1
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY src ./src
USER app
EXPOSE $port
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \\
  CMD wget -qO- http://127.0.0.1:$port/health || exit 1
CMD ["node", "src/index.js"]
DOCKER

  cat > "$dir/README.md" <<MD
# $name

$desc

- **Port:** $port
- **Base path (via gateway):** \`/$name\`

## Run locally

\`\`\`bash
npm install
npm run dev
\`\`\`

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | \`/health\` | Liveness/readiness probe |
| GET | \`/ready\` | Readiness check |

$routes_md

## Configuration

Environment variables are configured via \`docker-compose.yml\` or a local gitignored \`.env\` file. Do not commit secrets.
MD

  cat > "$dir/src/index.js" <<JS
'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || $port;
const SERVICE_NAME = '$name';

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Structured request logging (never log credentials or tokens)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(JSON.stringify({
      service: SERVICE_NAME,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start,
    }));
  });
  next();
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: SERVICE_NAME, uptime: process.uptime() });
});

app.get('/ready', (req, res) => {
  // Extend with real dependency checks (database, cache) as the service is built.
  res.status(200).json({ status: 'ready', service: SERVICE_NAME });
});

// --- Service routes (placeholder) ---
$routes_js

app.use((req, res) => {
  res.status(404).json({ error: 'not_found', path: req.path });
});

app.use((err, req, res, next) => {
  console.error(JSON.stringify({ service: SERVICE_NAME, error: err.message }));
  res.status(500).json({ error: 'internal_error' });
});

const server = app.listen(PORT, () => {
  console.log(JSON.stringify({ service: SERVICE_NAME, msg: 'listening', port: PORT }));
});

const shutdown = (signal) => {
  console.log(JSON.stringify({ service: SERVICE_NAME, msg: 'shutting down', signal }));
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = app;
JS
}

###############
# Auth service
###############
make_service "auth-service" 3001 "Authentication, JWT issuance and RBAC for SecureBank." \
  "| POST | \`/auth/register\` | Register a new customer (placeholder) |
| POST | \`/auth/login\` | Authenticate and issue a JWT (placeholder) |
| GET | \`/auth/me\` | Return the current token subject (placeholder) |" \
  "app.post('/auth/register', (req, res) => {
  res.status(501).json({ error: 'not_implemented', message: 'Registration endpoint is a scaffold.' });
});

app.post('/auth/login', (req, res) => {
  res.status(501).json({ error: 'not_implemented', message: 'Login endpoint is a scaffold.' });
});

app.get('/auth/me', (req, res) => {
  res.status(501).json({ error: 'not_implemented', message: 'Token introspection is a scaffold.' });
});
"

###############
# Account service
###############
make_service "account-service" 3002 "Account creation, balances and status management." \
  "| GET | \`/accounts\` | List accounts for the authenticated customer |
| POST | \`/accounts\` | Create an account |
| GET | \`/accounts/:id\` | Fetch a single account |" \
  "app.get('/accounts', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.post('/accounts', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.get('/accounts/:id', (req, res) => {
  res.status(501).json({ error: 'not_implemented', id: req.params.id });
});"

###############
# Transaction service
###############
make_service "transaction-service" 3003 "Deposits, withdrawals, transfers and transaction history." \
  "| POST | \`/transactions/transfer\` | Transfer funds between accounts |
| GET | \`/transactions\` | List transaction history |
| GET | \`/transactions/:id\` | Fetch a transaction |" \
  "app.post('/transactions/transfer', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.get('/transactions', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.get('/transactions/:id', (req, res) => {
  res.status(501).json({ error: 'not_implemented', id: req.params.id });
});"

###############
# Payment service
###############
make_service "payment-service" 3004 "Payment processing with idempotency and audit records." \
  "| POST | \`/payments\` | Initiate a payment |
| GET | \`/payments/:id\` | Fetch payment status |" \
  "app.post('/payments', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.get('/payments/:id', (req, res) => {
  res.status(501).json({ error: 'not_implemented', id: req.params.id });
});"

###############
# Fraud detection service
###############
make_service "fraud-detection-service" 3005 "Real-time transaction scoring and fraud alerting." \
  "| POST | \`/fraud/evaluate\` | Score a transaction for fraud risk |
| GET | \`/fraud/alerts\` | List open fraud alerts |" \
  "app.post('/fraud/evaluate', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.get('/fraud/alerts', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});"

###############
# Notification service
###############
make_service "notification-service" 3006 "Email and SMS notifications for OTPs, logins and transactions." \
  "| POST | \`/notifications/send\` | Queue a notification (email or SMS) |
| GET | \`/notifications\` | List sent notifications |" \
  "app.post('/notifications/send', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.get('/notifications', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});"

###############
# Admin service
###############
make_service "admin-service" 3007 "Administrative user, account and audit oversight." \
  "| GET | \`/admin/users\` | List users (admin only) |
| GET | \`/admin/audit\` | Read audit records (admin only) |" \
  "app.get('/admin/users', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

app.get('/admin/audit', (req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});"

echo "Backend services generated."
