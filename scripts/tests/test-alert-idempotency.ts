import { randomUUID } from "node:crypto";
import { database } from "../../services/alert-service/src/config/database.js";
import {
  processMeasurementEvent,
  type MeasurementEvent,
} from "../../services/alert-service/src/repositories/alert.repository.js";

async function main() {
  const event: MeasurementEvent = {
    event_id: randomUUID(),
    sensor_id: "sensor-ci-alert-idempotency",
    pm25: 35.5,
    pm10: 62.8,
    timestamp: new Date().toISOString(),
    location: "Mitrovica",
  };

  try {
    console.log("Alert Idempotency Test");
    console.log("Event ID:", event.event_id);

    const firstResult = await processMeasurementEvent(event);
    console.log("\nFirst processing:", firstResult);

    const secondResult = await processMeasurementEvent(event);
    console.log("Second processing:", secondResult);

    const alerts = await database.query(
      "SELECT COUNT(*)::int AS total FROM alerts WHERE event_id = $1",
      [event.event_id],
    );

    const processed = await database.query(
      "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
      [event.event_id],
    );

    console.table([
      {
        table: "alerts",
        records: alerts.rows[0].total,
      },
      {
        table: "processed_events",
        records: processed.rows[0].total,
      },
    ]);

    if (
      firstResult.processed !== true ||
      firstResult.alertsCreated !== 2 ||
      secondResult.processed !== false ||
      secondResult.alertsCreated !== 0 ||
      alerts.rows[0].total !== 2 ||
      processed.rows[0].total !== 1
    ) {
      throw new Error("Alert idempotency test failed");
    }

    console.log("\nSUCCESS: Duplicate event was ignored.");
  } catch (error) {
    console.error("\nAlert idempotency test failed:", error);
    process.exitCode = 1;
  } finally {
    await database.end();
  }
}

main();