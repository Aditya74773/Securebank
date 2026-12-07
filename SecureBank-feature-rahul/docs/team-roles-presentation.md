# SecureBank — Individual Team Role Presentation Guide

**Section:** `K3P23DV` · **Domain:** Cloud Computing, DevOps & DevSecOps · **Team Size:** 7 Members  
**Source Alignment:** Team allocation from `SecureBank_Project_Documentation.pdf`, mapped directly to the implemented files, live gateway/frontend demo, tests, and infrastructure in the repository.

---

## Presentation Flow Overview (15–18 Minutes Total)

| Order | Team Member (Roll No. / Reg No.) | Role | Focus During Presentation |
|---|---|---|---|
| **1** | **Nandana S.** (`18` / `12317635`) | Team Leader & System Architecture | Problem statement, 7-service architecture, API Gateway (`:8080`), end-to-end integration |
| **2** | **Kusukuntla Vyshnavi** (`10` / `12303433`) | Backend Development & Database | Node.js microservices, PostgreSQL 16 schema, Redis cache-aside, row locking & idempotency |
| **3** | **Komalpreet Grewal** (`19` / `12303600`) | Frontend Development & UI | React 18 + Vite + TS SPA, Radix UI/Framer Motion redesign, live UI walkthrough |
| **4** | **Urshita Parmar** (`12` / `12303424`) | Security & DevSecOps | JWT HS256, RBAC, internal service tokens, audit logs, Gitleaks/SonarQube/OWASP/Trivy |
| **5** | **Aditya Kumar** (`17` / `12301713`) | Docker & Kubernetes | Dockerfiles, Compose stack (`11` healthy containers), K8s manifests, Helm charts, HPA & probes |
| **6** | **Lal Harshnath** (`7` / `12315396`) | AWS Cloud & Terraform | Modular Terraform (`vpc`, `eks`, `ecr`, `rds`, `s3`, `iam`), `dev`/`prod` envs, DR strategy |
| **7** | **Rahul** (`9` / `12303493`) | CI/CD, Testing & Monitoring | 11-stage Jenkinsfile, Argo CD GitOps, unit/integration/Newman/Playwright/k6, Prometheus/Grafana/Loki |

---

## 1. Nandana S. — Team Leader & System Architecture
**Roll No:** `18` · **Registration No:** `12317635`

### Owned Files & Artifacts
- `README.md`, `CONTRIBUTING.md`, `docs/architecture.md`, `docs/local-development.md`
- `api-gateway/nginx.conf`, `api-gateway/Dockerfile`, `backend/shared/src/appFactory.js`

### What to Present (2.5 Minutes)
1. **Open the Presentation (Problem Statement):** Explain why monolithic banking fails under load spikes, tight coupling, and manual releases—and how SecureBank solves this with a **7-microservice cloud-native architecture**.
2. **Walk Through the Architecture:** Show the request path:
   - **Browser / API Client** $\rightarrow$ **`api-gateway` (NGINX on `:8080`)** $\rightarrow$ **`frontend` (`:80`)** or **7 Node.js/Express microservices (`:3001–:3007`)** $\rightarrow$ **PostgreSQL 16 + Redis 7**.
3. **Explain the API Gateway (`api-gateway/nginx.conf`):**
   - Single entrypoint on `:8080`; internal services are isolated inside `securebank-net`.
   - Dynamic path rewriting (`rewrite ^/api(/.*)$ $1 break;`) + rate limiting (`30 req/s`, `burst=40`).
   - Security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`) and `X-Request-ID` tracing.
4. **Coordinate Team Handoffs:** Briefly introduce how the codebase integrates backend, frontend, security, containers, cloud IaC, and CI/CD/observability.

### Live Demo / Terminal Cue
```bash
curl -i http://localhost:8080/health
```
*Likely Evaluator Q&A:* **"Why route both frontend and APIs through NGINX on `:8080`?"**  
*Answer:* It provides a single zero-trust edge for rate limiting, security headers, CORS elimination (same-origin `/api/*` calls), and unified JSON access logs.

---

## 2. Kusukuntla Vyshnavi — Backend Development & Database
**Roll No:** `10` · **Registration No:** `12303433`

### Owned Files & Artifacts
- `backend/auth-service/`, `backend/account-service/`, `backend/transaction-service/`, `backend/payment-service/`, `backend/fraud-detection-service/`, `backend/notification-service/`, `backend/admin-service/`
- `backend/shared/src/db.js`, `backend/shared/src/redis.js`, `backend/shared/src/httpClient.js`
- `database/migrations/001_init_schema.sql`, `database/migrations/002_seed_data.sql`, `scripts/migrate.sh`

### What to Present (3 Minutes)
1. **Microservice Decomposition:** Explain each of the 7 stateless Express services (`auth :3001`, `account :3002`, `transaction :3003`, `payment :3004`, `fraud-detection :3005`, `notification :3006`, `admin :3007`) and the shared `@securebank/shared` package.
2. **Database Design (`001_init_schema.sql`):** Highlight the 8 relational tables (`schema_migrations`, `users`, `accounts`, `transactions`, `payments`, `fraud_alerts`, `notifications`, `audit_logs`) with `CHECK (balance >= 0)` and unique `idempotency_key` constraints.
3. **Financial Data Integrity:**
   - **Idempotency-Key deduplication:** Retried transfers/payments return HTTP `200` (`deduplicated: true`) instead of double-charging.
   - **Deadlock-free ACID locking:** `transaction-service` sorts `[fromId, toId]` by UUID before `SELECT ... FOR UPDATE` inside `withTransaction()`.
   - **Redis Cache-Aside:** `account-service` caches `GET /accounts` (`accounts:user:<id>`, 20s TTL) and invalidates on writes.
4. **Real-Time Fraud Engine:** `fraud-detection-service` scores amount tiers (`>= $2k`, `>= $5k`, `>= $10k`), 5-minute transaction+payment velocity, and round-thousand heuristics to return `allow`, `flag`, or `block`.

*Likely Evaluator Q&A:* **"How do you prevent race conditions or deadlocks when two users transfer simultaneously?"**  
*Answer:* Both account rows are locked inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` ordered deterministically by UUID (`[fromId, toId].sort()`), preventing lock-inversion deadlocks.

---

## 3. Komalpreet Grewal — Frontend Development & UI
**Roll No:** `19` · **Registration No:** `12303600`

### Owned Files & Artifacts
- `frontend/src/App.tsx`, `frontend/src/context/AuthContext.tsx`, `frontend/src/api/client.ts`, `frontend/src/types.ts`
- `frontend/src/components/Layout.tsx`, `frontend/src/styles.css`
- `frontend/src/pages/` (`LoginPage`, `RegisterPage`, `DashboardPage`, `AccountsPage`, `TransfersPage`, `PaymentsPage`, `AdminPage`)

### What to Present (2.5 Minutes)
1. **Tech Stack & Aesthetic Direction:** React 18 + Vite + TypeScript SPA styled around a Swiss private-client & treasury clearing aesthetic using **Radix UI** (`Tabs`, `Dialog`, `Tooltip`), **Framer Motion** (`layoutId` nav transitions), **Sonner** toasts, and bundled `Bricolage Grotesque`, `DM Sans`, and `JetBrains Mono` (`tabular-nums`) fonts.
2. **Role-Guarded Routing:** Explain `AuthContext` + `ProtectedRoute` in `App.tsx` (separating customer portals from `adminOnly` `/admin` routes) and relative `/api/*` integration via `apiRequest()`.
3. **Live Browser Walkthrough (`http://localhost:8080`):**
   - **Login (`/login`):** Split architectural showcase + one-click synthetic demo credentials (`Customer (Alice)` & `Administrator`).
   - **Dashboard (`/dashboard`):** Net balance hero, Checking vs. Savings allocation bar, copyable passbook cards, recent clearing ledger, and live security notifications.
   - **Transfers & Payments (`/transfers`, `/payments`):** Highlight the **Pre-Flight Risk Inspector** (live baseline fraud score & projected balance preview before clicking `Execute Transfer`) + Radix Dialog for opening accounts on `/accounts`.
   - **Admin Console (`/admin`):** Radix UI Tabs organizing `Fraud Triage`, `Users`, and `Audit Trail`.

*Likely Evaluator Q&A:* **"How does the frontend avoid exposing admin APIs to regular customers?"**  
*Answer:* `ProtectedRoute adminOnly` redirects non-admins at the UI level, while backend services independently enforce `requireRole('admin')` on every `/api/admin/*` and `/api/fraud/alerts` endpoint.

---

## 4. Urshita Parmar — Security & DevSecOps
**Roll No:** `12` · **Registration No:** `12303424`

### Owned Files & Artifacts
- `backend/shared/src/authMiddleware.js`, `backend/shared/src/logger.js`, `backend/shared/src/audit.js`
- `security/.gitleaks.toml`, `security/sonar-project.properties`, `security/trivy-ignore.yaml`, `security/security-policy.md`
- `kubernetes/base/network-policy.yaml`, `kubernetes/base/secret-template.yaml`, `scripts/run-security-scans.sh`

### What to Present (2.5 Minutes)
1. **Application Security Controls:**
   - **JWT + RBAC:** `HS256` tokens (`issuer: 'securebank-auth'`), bcrypt password hashing, and `requireAuth` / `requireRole` middleware.
   - **Service-to-Service Auth:** Internal calls between services (`transaction`/`payment` $\rightarrow$ `fraud`/`notification`) authenticate via `x-internal-token`.
   - **Log Redaction & Audit Trail:** `logger.js` recursively redacts sensitive keys (`password`, `token`, `secret`, `authorization`); `audit.js` persists immutable records in `audit_logs`.
2. **Shift-Left DevSecOps Pipeline:**
   - **Gitleaks** (`security/.gitleaks.toml`): Secret detection — verified `0` leaks locally.
   - **SonarQube** (`sonar-project.properties`): Static code quality & security hotspot analysis.
   - **OWASP Dependency-Check & `npm audit`:** Third-party dependency CVE scanning.
   - **Trivy** (`trivy-ignore.yaml`): Container image & IaC misconfiguration scanning (`CRITICAL` gate in CI).
3. **Kubernetes Security:** Non-root container security contexts (`runAsNonRoot: true`, `allowPrivilegeEscalation: false`), `NetworkPolicy` isolation, and Secrets Manager placeholders.

*Likely Evaluator Q&A:* **"How are secrets handled between local dev and Kubernetes/AWS?"**  
*Answer:* `.env` is gitignored locally, `docker-compose.yml` carries safe local-dev defaults, and `kubernetes/base/secret-template.yaml` marks production secrets (`JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, `DB_PASSWORD`) for injection via AWS Secrets Manager.

---

## 5. Aditya Kumar — Docker & Kubernetes
**Roll No:** `17` · **Registration No:** `12301713`

### Owned Files & Artifacts
- `docker-compose.yml`, `docker/compose.observability.yml`, `docker/README.md`
- `backend/*/Dockerfile`, `frontend/Dockerfile`, `api-gateway/Dockerfile`
- `kubernetes/namespaces.yaml`, `kubernetes/base/` (`configmap.yaml`, `services.yaml`, `redis.yaml`, `ingress.yaml`, `network-policy.yaml`)
- `helm/securebank/` (`Chart.yaml`, `values.yaml`, `values-dev.yaml`, `values-prod.yaml`, `templates/`)

### What to Present (2.5 Minutes)
1. **Containerization:** Multi-stage `frontend/Dockerfile` (`node:20-alpine` build $\rightarrow$ `nginx:1.27-alpine` runtime) and lean `node:20-alpine` service Dockerfiles sharing `backend/` context, all with container `HEALTHCHECK` instructions.
2. **Local Orchestration (`docker-compose.yml`):** Orchestrates 11 core services (PostgreSQL, Redis, 7 microservices, Frontend, NGINX Gateway) on `securebank-net` with `service_healthy` dependency ordering—all 11 containers verified healthy.
3. **Kubernetes & Helm Packaging (`helm/securebank/`):**
   - Parameterized Helm chart supporting `values-dev.yaml` (1 replica, HPA off) and `values-prod.yaml` (2+ replicas, HPA 2–10 pods at 65% CPU).
   - Configured `startupProbe`, `readinessProbe` (`/ready` checking DB/Redis), and `livenessProbe` (`/health`), plus resource requests/limits and AWS ALB Ingress.
   - Validated with `helm lint` (`0` chart failures) for both `dev` and `prod`.

*Likely Evaluator Q&A:* **"What is the difference between `/health` and `/ready` probes in your services?"**  
*Answer:* `/health` checks process liveness (`200 OK` with uptime), whereas `/ready` runs `SELECT 1` against PostgreSQL (and Redis when enabled) so Kubernetes only routes traffic when dependencies are reachable.

---

## 6. Lal Harshnath — AWS Cloud & Terraform
**Roll No:** `7` · **Registration No:** `12315396`

### Owned Files & Artifacts
- `terraform/modules/` (`vpc`, `ecr`, `eks`, `rds`, `s3`, `iam`)
- `terraform/environments/dev/` & `terraform/environments/prod/` (`main.tf`, `variables.tf`, `outputs.tf`, `providers.tf`)
- `docs/disaster-recovery.md`

### What to Present (2.5 Minutes)
1. **Reusable Modular IaC:** Explain why Terraform is split into 6 composable modules (`vpc`, `eks`, `ecr`, `rds`, `s3`, `iam`) consumed cleanly by separate `dev` and `prod` environments.
2. **Cloud Topology on AWS:**
   - **VPC (`modules/vpc`):** Network isolation with public/private subnets and security groups.
   - **Amazon EKS (`modules/eks`) + IAM (`modules/iam`):** Managed Kubernetes cluster with least-privilege IRSA/node roles.
   - **Amazon ECR (`modules/ecr`):** Private container registry per service.
   - **Amazon RDS (`modules/rds`) + S3 (`modules/s3`):** Managed PostgreSQL with 7-day automated backups, Multi-AZ in `prod`, and S3 backup/object storage.
3. **Validation & Disaster Recovery (`docs/disaster-recovery.md`):** Both `dev` and `prod` environments pass `terraform validate` cleanly; documented RDS Point-in-Time Recovery (PITR), Argo CD/Helm rollback, and Terraform state re-apply procedures.

*Likely Evaluator Q&A:* **"Why separate `environments/dev` and `environments/prod` instead of one Terraform root?"**  
*Answer:* It isolates blast radius, lets `dev` run cost-effective sizing while `prod` enables Multi-AZ RDS and stricter scaling, and keeps state files independent.

---

## 7. Rahul — CI/CD, Testing & Monitoring
**Roll No:** `9` · **Registration No:** `12303493`

### Owned Files & Artifacts
- `jenkins/Jenkinsfile`, `argocd/` (`project.yaml`, `application-dev.yaml`, `application-prod.yaml`)
- `backend/*/tests/*.test.js`, `tests/unit/`, `tests/integration/run.mjs`, `tests/api/`, `tests/e2e/banking.spec.ts`, `tests/performance/load-test.js`
- `monitoring/` (`prometheus/`, `grafana/`, `alertmanager/`, `otel/`), `logging/` (`loki/`, `fluent-bit/`), `backend/shared/src/metrics.js`

### What to Present (3 Minutes)
1. **11-Stage CI Pipeline (`jenkins/Jenkinsfile`):** Checkout $\rightarrow$ Install & Vite Build $\rightarrow$ Unit Tests (all 7 services + root) $\rightarrow$ Live Compose Integration + Newman API $\rightarrow$ SonarQube $\rightarrow$ Gitleaks $\rightarrow$ OWASP Dependency-Check $\rightarrow$ Docker Build $\rightarrow$ Trivy `CRITICAL` Scan $\rightarrow$ Push to AWS ECR $\rightarrow$ Update `helm/securebank/values-prod.yaml` in GitOps repo.
2. **GitOps Continuous Deployment (`argocd/`):** Argo CD (`application-dev.yaml` & `application-prod.yaml` aligned to `nandanaShaji77/SecureBank.git`) watches `helm/securebank` with automated `prune: true` and `selfHeal: true` for zero-touch sync and instant rollback.
3. **Multi-Layer Testing Pyramid (All Verified Locally):**
   - **Unit:** 7/7 service test suites + 7/7 root tests (`node --test`).
   - **Integration & API:** `tests/integration/run.mjs` (PASSED) + Newman collection (`6` requests / `7` assertions, `0` failed).
   - **E2E & Load:** Playwright UI flow (`banking.spec.ts` PASSED against redesigned UI) + `k6` performance script (`load-test.js`).
4. **Observability & Logging (`docker/compose.observability.yml`):**
   - **Prometheus + Grafana + Alertmanager:** Scrapes `prom-client` `/metrics` from all 7 services (`http_requests_total`, duration histograms) with pre-provisioned `securebank-overview.json` dashboard and alert rules.
   - **Fluent Bit + Loki + OpenTelemetry Collector:** Aggregates structured JSON container logs and traces (`:4317`/`:4318`).

*Likely Evaluator Q&A:* **"How does Argo CD know when Jenkins has built a new version?"**  
*Answer:* Stage 11 of `Jenkinsfile` updates the image `tag` in `helm/securebank/values-prod.yaml` and commits to `main`; Argo CD detects the Git commit change and performs a rolling Kubernetes sync automatically.
