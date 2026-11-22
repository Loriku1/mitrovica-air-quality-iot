import assert from "node:assert/strict";
import { test } from "node:test";

const ALERT_SERVICE_URL = "http://localhost:3103";
const SENSOR_ID = "sensor-mitrovica-001";

test("Alert Service and Storage Service HTTP contract", async () => {
  const url = new URL(
    "/internal/measurements/latest",
    ALERT_SERVICE_URL,
  );

  url.searchParams.set("sensorId", SENSOR_ID);

  const response = await fetch(url);

  assert.equal(response.status, 200);

  const body = await response.json() as {
    source: string;
    data: {
      id: string;
      sensor_id: string;
      pm25: string | number;
      pm10: string | number;
      location: string | null;
      measured_at: string;
      received_at: string;
    };
  };

  assert.equal(body.source, "storage-service");
  assert.ok(body.data);

  assert.equal(typeof body.data.id, "string");
  assert.equal(body.data.sensor_id, SENSOR_ID);
  assert.ok(
    typeof body.data.pm25 === "string" ||
    typeof body.data.pm25 === "number",
  );
  assert.ok(
    typeof body.data.pm10 === "string" ||
    typeof body.data.pm10 === "number",
  );
  assert.ok(
    body.data.location === null ||
    typeof body.data.location === "string",
  );
  assert.ok(!Number.isNaN(Date.parse(body.data.measured_at)));
  assert.ok(!Number.isNaN(Date.parse(body.data.received_at)));

  console.log("Contract verified successfully.");
});
