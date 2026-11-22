import amqp from "amqplib";
import dotenv from "dotenv";

dotenv.config();

const rabbitmqUrl = process.env.RABBITMQ_URL;

if (!rabbitmqUrl) {
  throw new Error("RABBITMQ_URL is not configured");
}

export const rabbitmqConnection = await amqp.connect(rabbitmqUrl);

export const rabbitmqChannel =
  await rabbitmqConnection.createChannel();

export const STORAGE_QUEUE = "storage.measurements";

await rabbitmqChannel.assertQueue(STORAGE_QUEUE, {
  durable: true,
});

console.log("Storage Service connected to RabbitMQ");
console.log(`Listening queue: ${STORAGE_QUEUE}`);
