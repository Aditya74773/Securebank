# SecureBank System Architecture

## Microservices & Port Map

| Component | Internal Port | Gateway Route | Responsibility |
|---|---|---|---|
| `api-gateway` | `8080` | `/` & `/api/*` | Reverse proxy, rate limiting, security headers |
| `frontend` | `80` | `/` | React + Vite + TypeScript SPA |
| `auth-service` | `3001` | `/api/auth/*` | Registration, login, JWT issuance, RBAC |
| `account-service` | `3002` | `/api/accounts/*` | Checking/savings account lifecycle & balances |
| `transaction-service` | `3003` | `/api/transactions/*` | Deposits, withdrawals, row-locked transfers |
| `payment-service` | `3004` | `/api/payments/*` | Idempotent bill/merchant payments |
| `fraud-detection-service` | `3005` | `/api/fraud/*` | Real-time risk scoring & alert triage |
| `notification-service` | `3006` | `/api/notifications/*` | Email, SMS & in-app alert dispatch |
| `admin-service` | `3007` | `/api/admin/*` | Platform KPIs, user controls, audit trail |

## Request & Transaction Flow

1. Client authenticates via `/api/auth/login` and receives a signed JWT (`HS256`, `securebank-auth` issuer).
2. Protected endpoints validate the Bearer token and enforce `customer` vs `admin` RBAC.
3. Transfers and payments require/apply an `Idempotency-Key`, evaluate real-time risk via `fraud-detection-service` (using `x-internal-token`), lock source/destination accounts in deterministic UUID order (`SELECT ... FOR UPDATE`), update balances atomically, persist `audit_logs`, and dispatch notifications.
