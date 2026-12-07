# SecureBank Backup & Disaster Recovery Runbook

## 1. Database Backup & Point-in-Time Recovery (Amazon RDS / PostgreSQL)
- **Automated Backups**: Provisioned via `terraform/modules/rds` with 7-day retention and Multi-AZ enabled in `prod`.
- **Restore Procedure**:
  1. Identify the latest clean restore timestamp prior to the incident.
  2. Restore RDS via AWS Console/CLI (`aws rds restore-db-instance-to-point-in-time`).
  3. Update `DB_HOST` in AWS Secrets Manager / `securebank-secrets`.
  4. Verify account ledger consistency (`SELECT SUM(balance) FROM accounts;` and `schema_migrations`).

## 2. Application Rollback (Argo CD & Kubernetes)
- **Argo CD GitOps Rollback**:
  ```bash
  argocd app history securebank-prod
  argocd app rollback securebank-prod <REVISION_ID>
  ```
- **Helm / kubectl Rollback**:
  ```bash
  helm rollback securebank <REVISION> -n securebank
  kubectl rollout undo deployment/<service> -n securebank
  ```

## 3. Infrastructure Recovery (Terraform)
1. Validate state integrity in remote S3 backend.
2. Re-apply from reviewed Git revision:
   ```bash
   cd terraform/environments/prod
   terraform init
   terraform plan
   terraform apply
   ```
