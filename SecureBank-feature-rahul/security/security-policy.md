# SecureBank Security & DevSecOps Policy

## Application Security Controls
- **Authentication**: JWT (`HS256` with `securebank-auth` issuer, configurable expiry) + `bcryptjs` salted password hashing.
- **Authorization**: Server-side RBAC (`customer`, `admin`) enforced on every microservice endpoint plus `x-internal-token` protection for service-to-service calls.
- **Data Integrity**: PostgreSQL row-level locking (`FOR UPDATE` in deterministic UUID order) and `Idempotency-Key` deduplication on transfers and payments.
- **Auditability**: All auth, account, transfer, payment, fraud review, and admin mutations write immutable rows to `audit_logs`.
- **Logging Hygiene**: `backend/shared/src/logger.js` automatically redacts passwords, tokens, JWTs, and secrets from structured logs.

## CI/CD Security Gates
1. **Gitleaks**: Fails build on committed credentials (`security/.gitleaks.toml`).
2. **SonarQube**: Static analysis & quality gate (`security/sonar-project.properties`).
3. **OWASP Dependency-Check**: Third-party dependency CVE scan.
4. **Trivy**: Filesystem & Docker image vulnerability scan (fails on `CRITICAL` CVEs with `--ignore-unfixed`).
