#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "=== 1. Running npm audit across backend/shared and frontend ==="
(cd backend/shared && npm audit --omit=dev --audit-level=high || true)
(cd frontend && npm audit --omit=dev --audit-level=high || true)

if command -v docker >/dev/null 2>&1; then
  echo "=== 2. Running Gitleaks secret scan via Docker ==="
  docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest \
    detect --source="/repo" --config="/repo/security/.gitleaks.toml" --no-git --verbose

  echo "=== 3. Running Trivy filesystem & config scan via Docker ==="
  docker run --rm -v "$PWD:/repo" -v /var/run/docker.sock:/var/run/docker.sock \
    aquasec/trivy:latest fs --scanners vuln,misconfig --severity HIGH,CRITICAL --exit-code 0 /repo/backend /repo/frontend /repo/kubernetes /repo/terraform
else
  echo "Docker not found; skipping containerized Gitleaks and Trivy scans."
fi

echo "Security checks completed."
