import { database } from "../../services/alert-service/src/config/database.js";
import {
  processMeasurementEvent,
  type MeasurementEvent,
} from "../../services/alert-service/src/repositories/alert.repository.js";

async function main() {
  const event: MeasurementEvent = {
    event_id: "e9bcc60a-a0bb-4549-98da-afc7629699eb",
    sensor_id: "sensor-mitrovica-001",
    pm25: 35.5,
    pm10: 62.8,
    timestamp: "2026-11-22T14:00:05.283Z",
    location: "Mitrovica",
  };

  try {
    console.log("Sending the same event again...\n");

    const result = await processMeasurementEvent(event);

    console.log("Processing result:");
    console.log(result);

    const alerts = await database.query(
      "SELECT COUNT(*)::int AS total FROM alerts WHERE event_id = $1",
      [event.event_id],
    );

    const processed = await database.query(
      "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
      [event.event_id],
    );

    console.log("\nDatabase verification:");

    console.table([
      { table: "alerts", records: alerts.rows[0].total },
      { table: "processed_events", records: processed.rows[0].total },
    ]);

    if (
      result.processed !== false ||
      alerts.rows[0].total !== 2 ||
      processed.rows[0].total !== 1
    ) {
      throw new Error("Alert idempotency test failed");
    }

    console.log("\nSUCCESS: Duplicate event was ignored.");
  } catch (error) {
    console.error("Alert idempotency test failed:", error);
    process.exitCode = 1;
  } finally {
    await database.end();
  }
}

main();
