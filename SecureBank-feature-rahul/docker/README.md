# SecureBank Containerization Guide

## Services & Dockerfiles

All backend microservices use multi-stage `node:20-alpine` Dockerfiles with non-root `app` users and `/health` `HEALTHCHECK` probes. Because microservices depend on `@securebank/shared` (`backend/shared`), build with `./backend` as the Docker build context:

```bash
docker build -f backend/auth-service/Dockerfile -t securebank/auth-service:local backend/
```

## Local Stack

- **Core banking stack** (Postgres, Redis, 7 microservices, Frontend, API Gateway):
  ```bash
  docker compose up -d --build
  ```
- **Core + Observability stack** (Prometheus `:9091`, Alertmanager `:9093`, Grafana `:3090`, Loki `:3100`, Fluent Bit, OTel Collector):
  ```bash
  docker compose -f docker-compose.yml -f docker/compose.observability.yml up -d --build
  ```
