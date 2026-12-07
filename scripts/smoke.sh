#!/usr/bin/env bash
set -Eeuo pipefail

INGESTION_URL="${INGESTION_URL:-http://127.0.0.1:3101}"
ALERT_URL="${ALERT_URL:-http://127.0.0.1:3103}"

SENSOR_ID="ci-smoke-$(date +%s)-$$"
PM25="42.5"
PM10="78.3"

RESPONSE_FILE="$(mktemp)"
trap 'rm -f "$RESPONSE_FILE"' EXIT

echo "======================================"
echo "F4 - End-to-End Smoke Test"
echo "======================================"
echo "Sensor: $SENSOR_ID"

echo ""
echo "[1/4] Checking Ingestion Service..."

curl --fail --silent --show-error \
  "$INGESTION_URL/health" >/dev/null

echo "Ingestion Service is healthy."

echo ""
echo "[2/4] Sending measurement..."

PAYLOAD="$(node -e '
console.log(JSON.stringify({
  sensorId: process.argv[1],
  pm25: 42.5,
  pm10: 78.3,
  location: "Mitrovica CI",
  measuredAt: new Date().toISOString()
}));
' "$SENSOR_ID")"

HTTP_CODE="$(curl --silent --show-error \
  -o "$RESPONSE_FILE" \
  -w '%{http_code}' \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD" \
  "$INGESTION_URL/measurements")"

if [[ "$HTTP_CODE" != "201" ]]; then
  echo "ERROR: Ingestion returned HTTP $HTTP_CODE"
  cat "$RESPONSE_FILE"
  exit 1
fi

echo "Measurement accepted successfully."

echo ""
echo "[3/4] Waiting for RabbitMQ delivery and Storage..."

FOUND=false

for attempt in $(seq 1 30); do
  HTTP_CODE="$(curl --silent \
    -o "$RESPONSE_FILE" \
    -w '%{http_code}' \
    "$ALERT_URL/internal/measurements/latest?sensorId=$SENSOR_ID" || true)"

  if [[ "$HTTP_CODE" == "200" ]]; then
    FOUND=true
    break
  fi

  sleep 1
done

if [[ "$FOUND" != "true" ]]; then
  echo "ERROR: Measurement did not reach Storage within 30 seconds."
  exit 1
fi

echo "Measurement found through Alert Service."

echo ""
echo "[4/4] Verifying measurement data..."

node -e '
const fs = require("fs");
const body = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));

if (body.source !== "storage-service") {
  throw new Error("Unexpected response source");
}

if (!body.data || body.data.sensor_id !== process.argv[2]) {
  throw new Error("Sensor ID does not match");
}

if (Number(body.data.pm25) !== 42.5 ||
    Number(body.data.pm10) !== 78.3) {
  throw new Error("Measurement values do not match");
}

console.log("Verified sensor:", body.data.sensor_id);
console.log("PM2.5:", body.data.pm25);
console.log("PM10:", body.data.pm10);
' "$RESPONSE_FILE" "$SENSOR_ID"

echo ""
echo "======================================"
echo "SUCCESS: End-to-End Smoke Test PASSED"
echo "======================================"