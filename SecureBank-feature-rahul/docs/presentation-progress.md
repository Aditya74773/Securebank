# SecureBank — Project Progress & Live Demo Presentation Guide

**Date:** November 30, 2026  
**Branch:** `feature-rahul`  
**Scope:** End-to-end local microservices platform, API gateway, React SPA frontend, automated test suites, security checks, and cloud/GitOps definitions.

---

## 1. Executive Progress Summary

SecureBank has moved from architecture planning into a **working, containerized full-stack digital banking platform** with verified local runtime, automated tests, and validated Kubernetes/Terraform manifests.

| Workstream | Status | Verified Details |
|---|---|---|
| **Microservices (7 services + shared lib)** | **Implemented & Running** | `auth`, `account`, `transaction`, `payment`, `fraud-detection`, `notification`, `admin` + `@securebank/shared` |
| **API Gateway (`nginx:1.27.5`)** | **Implemented & Running** | Single entrypoint on `:8080` with rate limiting, security headers, `/api/*` routing, and SPA fallback |
| **Frontend UI (React + Vite + TS)** | **Implemented & Built** | Login/Register, Dashboard, Accounts, Transfers, Bill Payments, Admin Console & Fraud Queue |
| **Database & Seed Data** | **Implemented & Running** | PostgreSQL 16 schema (`001_init_schema.sql`) + synthetic demo users/accounts (`002_seed_data.sql`) + Redis 7 cache |
| **Automated Testing** | **Passing** | 7/7 service unit suites + 7/7 root unit tests + live integration suite + Newman API suite (6 requests / 7 assertions) + Playwright E2E |
| **DevSecOps & Security** | **Verified Locally** | Gitleaks secret scan (`0` leaks), `npm audit` (0 high/critical), SonarQube/Trivy configs ready |
| **IaC & GitOps (AWS / K8s)** | **Validated** | Terraform (`dev` & `prod`) pass `terraform validate`; Helm chart (`dev` & `prod`) passes `helm lint`; Argo CD `repoURL` aligned |
| **Observability Stack** | **Configured (Optional Overlay)** | Prometheus, Alertmanager, Grafana, Loki, Fluent Bit, and OpenTelemetry Collector configs ready |

---

## 2. System Architecture (Demo Talking Points)

```text
Browser / API Client
        |
        v  http://localhost:8080
+---------------------------------------+
|      API Gateway (NGINX 1.27.5)       |
|  - Rate limit: 30 req/s (burst 40)    |
|  - Security headers & X-Request-ID    |
|  - /health                            |
|  - /api/* -> Microservices            |
|  - /*     -> Frontend SPA             |
+---------------------------------------+
   |                 |
   | /*              | /api/*
   v                 v
Frontend (NGINX)   7 Backend Microservices (Node.js / Express)
React + Vite SPA   ├── auth-service            (:3001) -> /api/auth/*
                   ├── account-service         (:3002) -> /api/accounts/*
                   ├── transaction-service     (:3003) -> /api/transactions/*
                   ├── payment-service         (:3004) -> /api/payments/*
                   ├── fraud-detection-service (:3005) -> /api/fraud/*
                   ├── notification-service    (:3006) -> /api/notifications/*
                   └── admin-service           (:3007) -> /api/admin/*
                                |
                                v
                   PostgreSQL 16 (:5432) + Redis 7 (:6379)
```

Key engineering highlights to mention during the presentation:
- **Zero-trust auth & RBAC:** JWT (`HS256`, issuer `securebank-auth`) with `customer` vs `admin` role enforcement, plus `x-internal-token` for service-to-service calls.
- **Transactional safety:** Transfers and bill payments use `Idempotency-Key` deduplication, real-time fraud scoring (`allow` / `flag` / `block`), deterministic row locking (`SELECT ... FOR UPDATE`), atomic balance updates, and `audit_logs` entries.
- **Cache-aside pattern:** `account-service` caches user account lists in Redis (20s TTL) and invalidates caches on account creation, status change, deposit, withdrawal, transfer, or payment.

---

## 3. Steps to Start & Verify the Stack Before Presenting

Run these commands from the repository root (`/home/kratos/SecureBank`):

### Step 1: Start the Core Banking Stack (Gateway, Frontend, 7 Services, Postgres, Redis)
*(Docker Compose provides local dev defaults automatically; you can optionally add a gitignored `.env` file to override them.)*
```bash
docker compose up -d --build
```

### Step 2: Verify all 11 containers are healthy
```bash
docker compose ps
```
All containers (`securebank-gateway`, `securebank-frontend`, `securebank-postgres`, `securebank-redis`, and all 7 backend services) should report `(healthy)`.

### Step 3: (Optional) Start the Observability Stack for live monitoring demo
```bash
docker compose -f docker-compose.yml -f docker/compose.observability.yml up -d
```

---

## 4. Accessing & Explaining the API Gateway (`http://localhost:8080`)

### Access URLs
- **Gateway Base URL:** `http://localhost:8080`
- **Gateway Health Check:** `http://localhost:8080/health`

### How to Explain the Gateway (`api-gateway/nginx.conf`)
1. **Single Unified Entrypoint:** External clients never hit backend service ports (`3001`–`3007`) directly; all UI and API traffic enters through NGINX on port `8080`.
2. **Dynamic Prefix Routing:**
   - `/api/auth/*` $\rightarrow$ `auth-service:3001/auth/*`
   - `/api/accounts/*` $\rightarrow$ `account-service:3002/accounts/*`
   - `/api/transactions/*` $\rightarrow$ `transaction-service:3003/transactions/*`
   - `/api/payments/*` $\rightarrow$ `payment-service:3004/payments/*`
   - `/api/fraud/*` $\rightarrow$ `fraud-detection-service:3005/fraud/*`
   - `/api/notifications/*` $\rightarrow$ `notification-service:3006/notifications/*`
   - `/api/admin/*` $\rightarrow$ `admin-service:3007/admin/*`
   - `/` $\rightarrow$ `frontend:80` (React SPA)
3. **Edge Protection & Tracing:**
   - Rate limiting (`limit_req_zone` at `30r/s` per IP with `burst=40`).
   - Security headers (`X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-XSS-Protection`).
   - Injects `X-Request-ID`, `X-Real-IP`, and `X-Forwarded-For` and emits structured JSON access logs to `stdout`.

### Live Gateway Terminal Demo Commands
```bash
# 1. Check gateway health and security headers
curl -i http://localhost:8080/health

# 2. Authenticate through the gateway -> auth-service
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@securebank.local","password":"CustomerPass123!"}' | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.token)")

# 3. Fetch accounts through the gateway -> account-service (cached in Redis)
curl -s http://localhost:8080/api/accounts -H "Authorization: Bearer $TOKEN"

# 4. Show RBAC enforcement (customer token blocked on admin endpoint with 403)
curl -i http://localhost:8080/api/admin/users -H "Authorization: Bearer $TOKEN"
```

---

## 5. Accessing & Explaining the Frontend (`http://localhost:8080`)

### Access URL
- **Web Application:** `http://localhost:8080` (or `http://localhost:8080/login`)

### Synthetic Demo Credentials
These are pre-seeded by `database/migrations/002_seed_data.sql` and have one-click fill buttons on the login screen:
- **Customer (Alice):** `alice@securebank.local` / `CustomerPass123!`
  - Pre-seeded accounts: Checking `SB1000000001` (`$12,500.00`), Savings `SB1000000002` (`$35,000.00`)
- **Customer (Bob — useful as transfer recipient):** `bob@securebank.local` / `CustomerPass123!`
  - Pre-seeded account: Checking `SB1000000003` (`$4,800.00`)
- **Administrator:** `admin@securebank.local` / `AdminPass123!`

### Suggested Live Frontend Walkthrough (5 Minutes)
1. **Login Page (`/login`):**
   - Point out the JWT & RBAC portal UI and click **Customer (Alice)** -> **Sign In**.
2. **Customer Dashboard (`/dashboard`):**
   - Show the **Total Net Balance** summary, active accounts, and recent ledger activity fetched via `/api/accounts` and `/api/transactions`.
3. **Accounts (`/accounts`):**
   - Demonstrate creating a new checking or savings account (`POST /api/accounts`).
4. **Fund Transfers (`/transfers`):**
   - Transfer a small amount (e.g., `$150` to `SB1000000003`) to show normal **`COMPLETED`** execution.
   - *(Optional fraud demo)* Explain or submit a high-value transfer (`>= $5,000` flags for review; `>= $10,000` with velocity blocks with HTTP `403`).
5. **Bill Payments (`/payments`):**
   - Submit a merchant/bill payment to demonstrate idempotent payment processing (`POST /api/payments`).
6. **Admin Console (`/admin`):**
   - Click **Sign out**, select **Administrator** -> **Sign In**.
   - Show platform KPIs (`/api/admin/summary`), user management, the **Fraud Alerts Queue** (approve/block flagged items), and the immutable **Audit Trail** (`/api/admin/audit`).

### Optional Observability Endpoints (if overlay is started)
- **Grafana:** `http://localhost:3090` (`admin` / `SecureBankGrafana123!`)
- **Prometheus:** `http://localhost:9091`
- **Alertmanager:** `http://localhost:9093`
- **Loki:** `http://localhost:3100`

---

## 6. Verification Results Snapshot

Latest verified runs on the current workspace:
- **Per-service unit tests (`backend/*/tests/`):** 7/7 services passing (`auth`, `account`, `transaction`, `payment`, `fraud-detection`, `notification`, `admin`).
- **Root unit tests (`node --test tests/unit/*.test.js`):** 7/7 passing (fraud scoring, log redaction, JWT & RBAC middleware).
- **Live integration tests (`node tests/integration/run.mjs`):** Passed against `http://localhost:8080` (registration, RBAC 403, account creation, deposit, idempotent transfer deduplication, insufficient funds 400, bill payment, admin summary & audit logs).
- **Newman API suite (`tests/api/securebank.postman_collection.json`):** 6 requests / 7 assertions, 0 failed.
- **Playwright E2E (`tests/e2e/banking.spec.ts`):** Last recorded run `passed`.
- **Gitleaks secret scan:** 0 leaks detected across repository files.
- **Terraform & Helm:** `terraform validate` (`dev` & `prod`) and `helm lint` (`values-dev.yaml` & `values-prod.yaml`) passed with 0 errors.

---

## 7. Remaining Roadmap (Post-Presentation)

1. **Commit & Push Codebase:** Review untracked files, commit to `feature-rahul`, and open a PR into `main`.
2. **AWS Infrastructure Provisioning:** Configure AWS credentials, replace placeholder S3 bucket names in `terraform/environments/*/variables.tf`, and run `terraform plan` / `apply`.
3. **CI/CD & GitOps Activation:** Configure Jenkins credentials (`aws-ecr-registry`, `sonarqube-url`, `github-gitops-creds`), replace ECR/secret placeholders in `helm/securebank/values.yaml` and `kubernetes/base/secret-template.yaml`, and deploy via Argo CD on Amazon EKS.
4. **Load & Container Vulnerability Verification:** Run `k6` performance tests (`tests/performance/load-test.js`) and full Trivy image scans in CI.
