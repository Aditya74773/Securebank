# auth-service

Authentication, JWT issuance and RBAC for SecureBank.

- **Port:** 3001
- **Base path (via gateway):** `/auth-service`

## Run locally

```bash
npm install
npm run dev
```

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness/readiness probe |
| GET | `/ready` | Readiness check |

| POST | `/auth/register` | Register a new customer (placeholder) |
| POST | `/auth/login` | Authenticate and issue a JWT (placeholder) |
| GET | `/auth/me` | Return the current token subject (placeholder) |

## Configuration

Environment variables are configured via `docker-compose.yml` or a local gitignored `.env` file. Do not commit secrets.
