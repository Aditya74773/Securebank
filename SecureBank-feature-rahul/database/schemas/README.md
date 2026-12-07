# SecureBank Database Schema

SecureBank uses **PostgreSQL 16** (local Docker container and Amazon RDS in AWS production).

## Entity Relationship Overview

```mermaid
erDiagram
  users ||--o{ accounts : owns
  users ||--o{ notifications : receives
  users ||--o{ audit_logs : performs
  accounts ||--o{ transactions : from_or_to
  accounts ||--o{ payments : funds
  transactions ||--o{ fraud_alerts : triggers
  payments ||--o{ fraud_alerts : triggers
```

## Tables

| Table | Purpose | Key Constraints |
|---|---|---|
| `users` | Customer & admin identities | Unique `email`, role check (`customer`, `admin`) |
| `accounts` | Checking & savings accounts | Non-negative `balance`, unique `account_number`, status (`active`, `frozen`, `closed`) |
| `transactions` | Deposits, withdrawals, transfers | Unique `idempotency_key`, positive `amount`, row-locked atomic transfers |
| `payments` | Bill & merchant payments | Unique `idempotency_key`, `fraud_status` (`allow`, `flag`, `block`) |
| `fraud_alerts` | Risk scoring alerts & review queue | `risk_score` 0–100, JSONB `reasons`, `status` (`open`, `approved`, `blocked`) |
| `notifications` | Email/SMS/in-app dispatch log | Channel & delivery status tracking |
| `audit_logs` | Immutable security & financial audit log | Actor, action, resource, JSONB metadata |

## Synthetic Demo Accounts (`002_seed_data.sql`)

- **Admin**: `admin@securebank.local` / `AdminPass123!`
- **Customer 1**: `alice@securebank.local` / `CustomerPass123!` (`SB1000000001`, `SB1000000002`)
- **Customer 2**: `bob@securebank.local` / `CustomerPass123!` (`SB1000000003`)
