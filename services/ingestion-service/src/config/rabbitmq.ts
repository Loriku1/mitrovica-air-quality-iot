import amqp from "amqplib";
import dotenv from "dotenv";

dotenv.config();

const rabbitmqUrl = process.env.RABBITMQ_URL;

if (!rabbitmqUrl) {
  throw new Error("RABBITMQ_URL is not configured");
}

export const rabbitmqConnection = await amqp.connect(rabbitmqUrl);

export const rabbitmqChannel =
  await rabbitmqConnection.createConfirmChannel();

export const MEASUREMENT_EXCHANGE = "measurement.events";

export const STORAGE_QUEUE = "storage.measurements";
export const ALERT_QUEUE = "alert.measurements";

await rabbitmqChannel.assertExchange(
  MEASUREMENT_EXCHANGE,
  "fanout",
  { durable: true },
);

await rabbitmqChannel.assertQueue(STORAGE_QUEUE, {
  durable: true,
});

await rabbitmqChannel.assertQueue(ALERT_QUEUE, {
  durable: true,
});

await rabbitmqChannel.bindQueue(
  STORAGE_QUEUE,
  MEASUREMENT_EXCHANGE,
  "",
);

await rabbitmqChannel.bindQueue(
  ALERT_QUEUE,
  MEASUREMENT_EXCHANGE,
  "",
);

console.log("RabbitMQ connection established successfully");
console.log("Measurement exchange and queues are ready");
