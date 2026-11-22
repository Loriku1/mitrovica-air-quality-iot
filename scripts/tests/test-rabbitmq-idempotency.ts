import { randomUUID } from "node:crypto";

import {
  rabbitmqChannel,
  rabbitmqConnection,
  MEASUREMENT_EXCHANGE,
} from "../../services/ingestion-service/src/config/rabbitmq.js";

import {
  database as storageDatabase,
} from "../../services/storage-service/src/config/database.js";

import {
  database as alertDatabase,
} from "../../services/alert-service/src/config/database.js";

async function main() {
  const eventId = randomUUID();

  const event = {
    event_id: eventId,
    sensor_id: "sensor-idempotency-test",
    pm25: 42.5,
    pm10: 78.3,
    timestamp: new Date().toISOString(),
    location: "Mitrovica",
  };

  try {
    const message = Buffer.from(JSON.stringify(event));

    console.log("Event ID:", eventId);
    console.log("\nSending the same event TWICE to RabbitMQ...");

    for (let i = 1; i <= 2; i++) {
      await new Promise<void>((resolve, reject) => {
        rabbitmqChannel.publish(
          MEASUREMENT_EXCHANGE,
          "",
          message,
          {
            persistent: true,
            contentType: "application/json",
            messageId: eventId,
            type: "measurement.received",
          },
          (error) => {
            if (error) reject(error);
            else resolve();
          },
        );
      });

      console.log(`Message ${i} published successfully.`);
    }

    console.log("\nWaiting for consumers to process messages...");
    await new Promise((resolve) => setTimeout(resolve, 3000));

    const storageResult = await storageDatabase.query(
      "SELECT COUNT(*)::int AS total FROM measurements WHERE id = $1",
      [eventId],
    );

    const storageProcessed = await storageDatabase.query(
      "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
      [eventId],
    );

    const alertResult = await alertDatabase.query(
      "SELECT COUNT(*)::int AS total FROM alerts WHERE event_id = $1",
      [eventId],
    );

    const alertProcessed = await alertDatabase.query(
      "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
      [eventId],
    );

    console.log("\nDatabase verification:");

    console.table([
      {
        service: "Storage",
        table: "measurements",
        records: storageResult.rows[0].total,
      },
      {
        service: "Storage",
        table: "processed_events",
        records: storageProcessed.rows[0].total,
      },
      {
        service: "Alert",
        table: "alerts",
        records: alertResult.rows[0].total,
      },
      {
        service: "Alert",
        table: "processed_events",
        records: alertProcessed.rows[0].total,
      },
    ]);

    if (
      storageResult.rows[0].total !== 1 ||
      storageProcessed.rows[0].total !== 1 ||
      alertResult.rows[0].total !== 2 ||
      alertProcessed.rows[0].total !== 1
    ) {
      throw new Error("RabbitMQ idempotency test failed.");
    }

    console.log("\nSUCCESS: Both consumers processed the event only once.");
  } catch (error) {
    console.error("\nRabbitMQ idempotency test failed:", error);
    process.exitCode = 1;
  } finally {
    await Promise.all([
      storageDatabase.end(),
      alertDatabase.end(),
      rabbitmqChannel.close(),
      rabbitmqConnection.close(),
    ]);
  }
}

main();
