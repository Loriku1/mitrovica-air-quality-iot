#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

CLUSTER_NAME="mitrovica-iot"
NAMESPACE="airquality"
NODE_IMAGE="kindest/node:v1.32.2"

echo "=== Mitrovica Air Quality IoT - KIND deployment ==="

# 1. Check prerequisites
for cmd in docker kind kubectl; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "ERROR: $cmd is not installed or not in PATH."
    exit 1
  }
done

if [[ ! -f .env ]]; then
  echo "ERROR: .env file is missing."
  exit 1
fi

# 2. Create cluster only if missing
if ! kind get clusters | grep -qx "$CLUSTER_NAME"; then
  echo "Creating KIND cluster..."
  kind create cluster --name "$CLUSTER_NAME" --image "$NODE_IMAGE"
else
  echo "KIND cluster already exists."
fi

kubectl config use-context "kind-$CLUSTER_NAME"
kubectl cluster-info

# 3. Create namespace
kubectl create namespace "$NAMESPACE" \
  --dry-run=client -o yaml | kubectl apply -f -

# 4. Create/update Kubernetes Secret without printing values
echo "Applying Kubernetes Secret..."
kubectl create secret generic airquality-secrets \
  --namespace "$NAMESPACE" \
  --from-env-file=.env \
  --dry-run=client -o yaml | kubectl apply -f -

# 5. Create/update database initialization ConfigMap
echo "Applying database ConfigMap..."
kubectl create configmap database-init \
  --namespace "$NAMESPACE" \
  --from-file=init-databases.sql=scripts/init-databases.sql \
  --dry-run=client -o yaml | kubectl apply -f -

# 6. Load application images into KIND
# 6. Verify and load application images into KIND
echo "Checking application images..."

for image in \
  airquality-ingestion:f3 \
  airquality-storage:f3 \
  airquality-alert:f3; do
  docker image inspect "$image" >/dev/null 2>&1 || {
    echo "ERROR: Docker image $image is missing."
    exit 1
  }
done

echo "Loading application images..."
kind load docker-image \
  airquality-ingestion:f3 \
  airquality-storage:f3 \
  airquality-alert:f3 \
  --name "$CLUSTER_NAME"

# 7. Deploy infrastructure
echo "Deploying PostgreSQL and RabbitMQ..."
kubectl apply -f k8s/infrastructure.yaml

kubectl rollout status deployment/postgres \
  -n "$NAMESPACE" --timeout=240s

kubectl rollout status deployment/rabbitmq \
  -n "$NAMESPACE" --timeout=240s

# 8. Apply idempotent application database schemas
echo "Initializing application database schemas..."

kubectl exec -i -n "$NAMESPACE" deployment/postgres -- \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d ingestion_db' \
  < services/ingestion-service/src/database/init.sql

kubectl exec -i -n "$NAMESPACE" deployment/postgres -- \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d storage_db' \
  < services/storage-service/src/database/init.sql

kubectl exec -i -n "$NAMESPACE" deployment/postgres -- \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d alert_db' \
  < services/alert-service/src/database/init.sql

# 9. Deploy application services
echo "Deploying application services..."
kubectl apply -f k8s/services.yaml

for deployment in ingestion-service storage-service alert-service; do
  kubectl rollout status "deployment/$deployment" \
    -n "$NAMESPACE" --timeout=240s
done

# 10. Final status
echo
echo "=== Deployment completed ==="
kubectl get pods -n "$NAMESPACE"
kubectl get services -n "$NAMESPACE"
kubectl get deployments -n "$NAMESPACE"

echo
echo "All deployment steps completed successfully."
