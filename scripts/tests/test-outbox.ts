import assert from "node:assert/strict";
import { database } from "../../services/ingestion-service/src/config/database.js";
import { saveMeasurement } from "../../services/ingestion-service/src/repositories/measurement.repository.js";

async function main() {
  try {
    console.log("F4 - Outbox Transaction Test");

    const sensorId = `sensor-outbox-${Date.now()}`;
    const pm25 = 35.5;
    const pm10 = 62.8;

    const result = await saveMeasurement({
      sensorId,
      pm25,
      pm10,
      location: "Mitrovica",
      measuredAt: new Date().toISOString(),
    });

    assert.ok(result.measurementId, "Measurement ID must exist");
    assert.ok(result.eventId, "Event ID must exist");
    assert.equal(result.eventType, "measurement.received");

    const measurement = await database.query(
      `SELECT * FROM ingestion_measurements WHERE id = $1`,
      [result.measurementId],
    );

    assert.equal(measurement.rowCount, 1, "Measurement must be saved");

    const savedMeasurement = measurement.rows[0];

    assert.equal(savedMeasurement.sensor_id, sensorId);
    assert.equal(Number(savedMeasurement.pm25), pm25);
    assert.equal(Number(savedMeasurement.pm10), pm10);
    assert.equal(savedMeasurement.location, "Mitrovica");

    const event = await database.query(
      `SELECT * FROM outbox_events WHERE id = $1`,
      [result.eventId],
    );

    assert.equal(event.rowCount, 1, "Outbox event must be saved");

    const savedEvent = event.rows[0];
    const payload =
      typeof savedEvent.payload === "string"
        ? JSON.parse(savedEvent.payload)
        : savedEvent.payload;

    assert.equal(savedEvent.event_type, "measurement.received");
    assert.equal(payload.event_id, result.eventId);
    assert.equal(payload.sensor_id, sensorId);
    assert.equal(payload.pm25, pm25);
    assert.equal(payload.pm10, pm10);
    assert.equal(payload.location, "Mitrovica");

    console.log("PASS: Measurement saved correctly");
    console.log("PASS: Outbox event saved correctly");
    console.log("PASS: Event payload verified");
    console.log("PASS: Transaction test completed successfully");

    console.table({
      measurementId: result.measurementId,
      eventId: result.eventId,
      sensorId,
      pm25,
      pm10,
    });
  } catch (error) {
    console.error("FAIL: Outbox test failed:", error);
    process.exitCode = 1;
  } finally {
    await database.end();
  }
}

main();