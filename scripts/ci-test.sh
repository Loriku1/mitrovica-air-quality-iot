#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "========================================"
echo " F4 - CI Integration Tests"
echo "========================================"

set -a
if [[ -f .env ]]; then
  source .env
fi
set +a

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
: "${RABBITMQ_USER:?RABBITMQ_USER is required}"
: "${RABBITMQ_PASSWORD:?RABBITMQ_PASSWORD is required}"
echo ""
echo "[1/7] Starting PostgreSQL and RabbitMQ..."

docker compose up -d --wait database rabbitmq
echo ""
echo "Stopping application services for isolated publisher tests..."

docker compose stop ingestion-service storage-service alert-service

echo ""
echo "[2/7] Initializing database schemas..."

for database in ingestion_db storage_db alert_db; do
  case "$database" in
    ingestion_db)
      sql_file="services/ingestion-service/src/database/init.sql"
      ;;
    storage_db)
      sql_file="services/storage-service/src/database/init.sql"
      ;;
    alert_db)
      sql_file="services/alert-service/src/database/init.sql"
      ;;
  esac

  docker exec -i airquality-database \
    psql -v ON_ERROR_STOP=1 \
    -U "$POSTGRES_USER" \
    -d "$database" < "$sql_file"

  echo "Initialized: $database"
done

echo ""
echo "[3/7] Testing database connection..."

npm exec -- tsx scripts/tests/test-alert-db.ts

echo ""
echo "[4/7] Testing Outbox and RabbitMQ Publisher..."

npm exec -- tsx scripts/tests/test-outbox.ts
npm exec -- tsx scripts/tests/test-publisher.ts

echo ""
echo "[5/7] Building and starting application services..."

docker compose up -d --build --wait \
  ingestion-service \
  storage-service \
  alert-service

echo ""
echo "[6/7] Running idempotency and integration tests..."

npm exec -- tsx scripts/tests/test-idempotency.ts
npm exec -- tsx scripts/tests/test-alert-idempotency.ts
npm exec -- tsx scripts/tests/test-rabbitmq-idempotency.ts
npm exec -- tsx scripts/tests/test-storage-contract.ts

echo ""
echo "[7/7] Running end-to-end smoke test..."

bash scripts/smoke.sh

echo ""
echo "========================================"
echo " SUCCESS: ALL CI TESTS PASSED"
echo "========================================"
