import amqp from "amqplib";
import dotenv from "dotenv";

dotenv.config();

const rabbitmqUrl = process.env.RABBITMQ_URL;

if (!rabbitmqUrl) {
  throw new Error("RABBITMQ_URL is not configured");
}

export const rabbitmqConnection = await amqp.connect(rabbitmqUrl);
export const rabbitmqChannel = await rabbitmqConnection.createChannel();

export const ALERT_QUEUE = "alert.measurements";

await rabbitmqChannel.assertQueue(ALERT_QUEUE, {
  durable: true,
});

console.log("Alert Service connected to RabbitMQ");
console.log(`Listening queue: ${ALERT_QUEUE}`);
