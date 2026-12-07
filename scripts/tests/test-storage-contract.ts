import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const INGESTION_SERVICE_URL = "http://localhost:3101";
const ALERT_SERVICE_URL = "http://localhost:3103";

test("Alert Service and Storage Service HTTP contract", async () => {
  const sensorId = `sensor-contract-${randomUUID()}`;

  const measurement = {
    sensorId,
    pm25: 35.5,
    pm10: 62.8,
    location: "Mitrovica CI",
    measuredAt: new Date().toISOString(),
  };

  const ingestionResponse = await fetch(
    `${INGESTION_SERVICE_URL}/measurements`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(measurement),
    },
  );

  assert.equal(ingestionResponse.status, 201);

  const url = new URL(
    "/internal/measurements/latest",
    ALERT_SERVICE_URL,
  );

  url.searchParams.set("sensorId", sensorId);

  let response: Response | undefined;

  for (let attempt = 0; attempt < 30; attempt++) {
    response = await fetch(url);

    if (response.status === 200) {
      break;
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  assert.ok(response, "No response received from Alert Service");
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
  assert.equal(body.data.sensor_id, sensorId);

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
  console.log("Sensor:", sensorId);
});