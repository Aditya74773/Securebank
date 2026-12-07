# Local Development & Verification Guide

## 1. Start the Full Banking Stack

```bash
# Optionally create a local .env file to override default dev settings in docker-compose.yml
docker compose up -d --build
```

- Web UI & API Gateway: `http://localhost:8080`
- Synthetic demo credentials (from `database/migrations/002_seed_data.sql`):
  - Customer: `alice@securebank.local` / `CustomerPass123!`
  - Admin: `admin@securebank.local` / `AdminPass123!`

## 2. Start the Observability Stack (Optional Overlay)

```bash
docker compose -f docker-compose.yml -f docker/compose.observability.yml up -d
```

- Prometheus: `http://localhost:9091`
- Alertmanager: `http://localhost:9093`
- Grafana: `http://localhost:3090` (user `admin` / password `SecureBankGrafana123!`)
- Loki: `http://localhost:3100`

## 3. Run Tests & Security Scans

```bash
# Unit tests
for svc in backend/*/; do (cd "$svc" && npm test); done
node --test tests/unit/*.test.js

# Live integration tests (requires running compose stack)
node tests/integration/run.mjs

# Newman API tests
docker run --rm --network host -v "$PWD/tests/api:/etc/newman" \
  postman/newman:alpine run securebank.postman_collection.json -e local.postman_environment.json

# Gitleaks & Trivy security scans
./scripts/run-security-scans.sh
```
