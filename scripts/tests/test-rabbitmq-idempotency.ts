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

const STORAGE_QUEUE = "storage.measurements";
const ALERT_QUEUE = "alert.measurements";

async function waitForProcessing(eventId: string): Promise<void> {
  const timeout = 30000;
  const interval = 500;
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeout) {
    const [storage, alert] = await Promise.all([
      storageDatabase.query(
        "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
        [eventId],
      ),
      alertDatabase.query(
        "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
        [eventId],
      ),
    ]);

    if (
      Number(storage.rows[0].total) === 1 &&
      Number(alert.rows[0].total) === 1
    ) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, interval));
  }

  throw new Error("Consumers did not process the event within 30 seconds.");
}

async function waitForQueuesToDrain(): Promise<void> {
  const timeout = 15000;
  const interval = 250;
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeout) {
    const [storageQueue, alertQueue] = await Promise.all([
      rabbitmqChannel.checkQueue(STORAGE_QUEUE),
      rabbitmqChannel.checkQueue(ALERT_QUEUE),
    ]);

    if (
      storageQueue.messageCount === 0 &&
      alertQueue.messageCount === 0
    ) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, interval));
  }

  throw new Error("RabbitMQ queues did not drain within 15 seconds.");
}

async function main() {
  const eventId = randomUUID();

  const event = {
    event_id: eventId,
    sensor_id: "sensor-ci-rabbitmq-idempotency",
    pm25: 42.5,
    pm10: 78.3,
    timestamp: new Date().toISOString(),
    location: "Mitrovica",
  };

  try {
    const message = Buffer.from(JSON.stringify(event));

    console.log("RabbitMQ Idempotency Test");
    console.log("Event ID:", eventId);
    console.log("\nSending the same event TWICE...");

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

    console.log("\nWaiting for both consumers...");
    await waitForProcessing(eventId);

    console.log("Waiting for RabbitMQ queues to drain...");
    await waitForQueuesToDrain();

    const [storageResult, storageProcessed, alertResult, alertProcessed] =
      await Promise.all([
        storageDatabase.query(
          "SELECT COUNT(*)::int AS total FROM measurements WHERE id = $1",
          [eventId],
        ),
        storageDatabase.query(
          "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
          [eventId],
        ),
        alertDatabase.query(
          "SELECT COUNT(*)::int AS total FROM alerts WHERE event_id = $1",
          [eventId],
        ),
        alertDatabase.query(
          "SELECT COUNT(*)::int AS total FROM processed_events WHERE event_id = $1",
          [eventId],
        ),
      ]);

    const storageMeasurements = Number(storageResult.rows[0].total);
    const storageEvents = Number(storageProcessed.rows[0].total);
    const alertCount = Number(alertResult.rows[0].total);
    const alertEvents = Number(alertProcessed.rows[0].total);

    console.table([
      {
        service: "Storage",
        table: "measurements",
        records: storageMeasurements,
      },
      {
        service: "Storage",
        table: "processed_events",
        records: storageEvents,
      },
      {
        service: "Alert",
        table: "alerts",
        records: alertCount,
      },
      {
        service: "Alert",
        table: "processed_events",
        records: alertEvents,
      },
    ]);

    if (
      storageMeasurements !== 1 ||
      storageEvents !== 1 ||
      alertCount !== 2 ||
      alertEvents !== 1
    ) {
      throw new Error("RabbitMQ idempotency test failed.");
    }

    console.log("\nSUCCESS: Duplicate event was processed only once by each consumer.");
  } catch (error) {
    console.error("\nRabbitMQ idempotency test failed:", error);
    process.exitCode = 1;
  } finally {
    await Promise.allSettled([
      storageDatabase.end(),
      alertDatabase.end(),
      rabbitmqChannel.close(),
      rabbitmqConnection.close(),
    ]);
  }
}

main();