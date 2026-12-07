# SecureBank API Gateway

Nginx reverse proxy and ingress gateway running on port `8080`.

## Route Mapping

| Gateway Path | Upstream Service | Port |
|---|---|---|
| `/api/auth/*` | `auth-service` | `3001` |
| `/api/accounts/*` | `account-service` | `3002` |
| `/api/transactions/*` | `transaction-service` | `3003` |
| `/api/payments/*` | `payment-service` | `3004` |
| `/api/fraud/*` | `fraud-detection-service` | `3005` |
| `/api/notifications/*` | `notification-service` | `3006` |
| `/api/admin/*` | `admin-service` | `3007` |
| `/*` | `frontend` | `80` |
