import { database } from "../../services/ingestion-service/src/config/database.js";
import { saveMeasurement } from "../../services/ingestion-service/src/repositories/measurement.repository.js";

async function main() {
  try {
    const result = await saveMeasurement({
      sensorId: "sensor-mitrovica-001",
      pm25: 35.5,
      pm10: 62.8,
      location: "Mitrovica",
      measuredAt: new Date().toISOString(),
    });

    console.log("Measurement and outbox event saved successfully:");
    console.log(result);

    const measurement = await database.query(
      "SELECT * FROM ingestion_measurements WHERE id = $1",
      [result.measurementId],
    );

    const event = await database.query(
      "SELECT * FROM outbox_events WHERE id = $1",
      [result.eventId],
    );

    console.log("\nSaved measurement:");
    console.table(measurement.rows);

    console.log("\nSaved outbox event:");
    console.table(event.rows);
  } catch (error) {
    console.error("Outbox test failed:", error);
    process.exitCode = 1;
  } finally {
    await database.end();
  }
}

main();
