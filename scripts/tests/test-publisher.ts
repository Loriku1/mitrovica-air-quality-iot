import { database } from "../../services/ingestion-service/src/config/database.js";

import {
  rabbitmqConnection,
  rabbitmqChannel,
  STORAGE_QUEUE,
  ALERT_QUEUE,
} from "../../services/ingestion-service/src/config/rabbitmq.js";

import { publishPendingEvents } from "../../services/ingestion-service/src/messaging/outbox.publisher.js";

async function main() {
  try {
    console.log("\nStarting RabbitMQ publisher test...\n");

    const publishedCount = await publishPendingEvents();

    console.log("Published events:", publishedCount);

    const storageQueue = await rabbitmqChannel.checkQueue(STORAGE_QUEUE);
    const alertQueue = await rabbitmqChannel.checkQueue(ALERT_QUEUE);

    console.log("\nQueue verification:");

    console.table([
      {
        queue: STORAGE_QUEUE,
        messages: storageQueue.messageCount,
      },
      {
        queue: ALERT_QUEUE,
        messages: alertQueue.messageCount,
      },
    ]);

    if (
      storageQueue.messageCount === 0 ||
      alertQueue.messageCount === 0
    ) {
      throw new Error("Expected messages were not found in both queues");
    }

    console.log("\nSUCCESS: Messages reached both RabbitMQ queues.");
  } catch (error) {
    console.error("\nPublisher test failed:", error);
    process.exitCode = 1;
  } finally {
    await rabbitmqChannel.close();
    await rabbitmqConnection.close();
    await database.end();
  }
}

main();
