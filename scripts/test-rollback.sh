#!/usr/bin/env bash
set -Eeuo pipefail

NAMESPACE="airquality"
DEPLOYMENT="ingestion-service"
CONTAINER="ingestion"

echo "========================================"
echo " F4 - Kubernetes Rollback Test"
echo "========================================"

echo ""
echo "[1/5] Saving current working image..."

ORIGINAL_IMAGE="$(kubectl get deployment "$DEPLOYMENT" \
  -n "$NAMESPACE" \
  -o jsonpath="{.spec.template.spec.containers[?(@.name=='$CONTAINER')].image}")"

if [[ -z "$ORIGINAL_IMAGE" ]]; then
  echo "ERROR: Could not determine original image."
  exit 1
fi

echo "Original image: $ORIGINAL_IMAGE"

echo ""
echo "[2/5] Deploying an intentionally invalid image..."

BAD_IMAGE="ghcr.io/loriku1/mitrovica-air-quality-ingestion:rollback-test-invalid-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"

kubectl set image deployment/"$DEPLOYMENT" \
  "$CONTAINER=$BAD_IMAGE" \
  -n "$NAMESPACE"

echo ""
echo "[3/5] Verifying that the bad deployment fails..."

if kubectl rollout status deployment/"$DEPLOYMENT" \
  -n "$NAMESPACE" \
  --timeout=60s; then
  echo "ERROR: Invalid deployment unexpectedly succeeded."
  kubectl set image deployment/"$DEPLOYMENT" \
    "$CONTAINER=$ORIGINAL_IMAGE" \
    -n "$NAMESPACE"
  kubectl rollout status deployment/"$DEPLOYMENT" \
    -n "$NAMESPACE" --timeout=240s
  exit 1
else
  echo "SUCCESS: Invalid deployment was detected."
fi

echo ""
echo "[4/5] Rolling back to the previous revision..."

kubectl rollout undo deployment/"$DEPLOYMENT" \
  -n "$NAMESPACE"

kubectl rollout status deployment/"$DEPLOYMENT" \
  -n "$NAMESPACE" --timeout=240s

RESTORED_IMAGE="$(kubectl get deployment "$DEPLOYMENT" \
  -n "$NAMESPACE" \
  -o jsonpath="{.spec.template.spec.containers[?(@.name=='$CONTAINER')].image}")"

if [[ "$RESTORED_IMAGE" != "$ORIGINAL_IMAGE" ]]; then
  echo "ERROR: Rollback restored an unexpected image."
  echo "Expected: $ORIGINAL_IMAGE"
  echo "Actual:   $RESTORED_IMAGE"
  exit 1
fi

echo ""
echo "[5/5] Verifying rollback..."

echo "Restored image: $RESTORED_IMAGE"

kubectl get pods -n "$NAMESPACE" \
  -l app=ingestion-service

echo ""
echo "[6/6] Running smoke test after rollback..."

kubectl port-forward -n "$NAMESPACE" \
  svc/ingestion-service 3101:3101 \
  >/tmp/rollback-ingestion-pf.log 2>&1 &

echo $! > /tmp/rollback-ingestion-pf.pid

kubectl port-forward -n "$NAMESPACE" \
  svc/alert-service 3103:3103 \
  >/tmp/rollback-alert-pf.log 2>&1 &

echo $! > /tmp/rollback-alert-pf.pid

cleanup() {
  kill "$(cat /tmp/rollback-ingestion-pf.pid)" \
       "$(cat /tmp/rollback-alert-pf.pid)" 2>/dev/null || true
}

trap cleanup EXIT

READY=false

for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3101/health >/dev/null &&
     curl -fsS http://127.0.0.1:3103/health >/dev/null; then
    READY=true
    break
  fi

  sleep 2
done

if [[ "$READY" != "true" ]]; then
  echo "ERROR: Services are not healthy after rollback."
  exit 1
fi

bash scripts/smoke.sh

echo ""
echo "========================================"
echo " SUCCESS: ROLLBACK TEST PASSED"
echo "========================================"