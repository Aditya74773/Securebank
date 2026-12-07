#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

DB_NAME="${DB_NAME:-securebank}"
DB_USER="${DB_USER:-securebank}"

run_sql_file() {
  local file="$1"
  echo "Applying migration: $file"
  if docker compose ps -q postgres >/dev/null 2>&1 && [ -n "$(docker compose ps -q postgres)" ]; then
    docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" < "$file"
  elif command -v psql >/dev/null 2>&1; then
    PGPASSWORD="${DB_PASSWORD:-change-me}" psql -v ON_ERROR_STOP=1 -h "${DB_HOST:-localhost}" -p "${DB_PORT:-5432}" -U "$DB_USER" -d "$DB_NAME" -f "$file"
  else
    echo "Error: neither running 'postgres' compose container nor local 'psql' found." >&2
    exit 1
  fi
}

for file in database/migrations/*.sql; do
  run_sql_file "$file"
done

echo "All migrations applied successfully."
