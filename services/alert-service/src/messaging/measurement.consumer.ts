import type { ConsumeMessage } from "amqplib";
import {
  rabbitmqChannel,
  ALERT_QUEUE,
} from "../config/rabbitmq.js";
import {
  processMeasurementEvent,
  type MeasurementEvent,
} from "../repositories/alert.repository.js";

function isValidMeasurementEvent(
  event: unknown,
): event is MeasurementEvent {
  if (typeof event !== "object" || event === null) {
    return false;
  }

  const value = event as Record<string, unknown>;

  return (
    typeof value.event_id === "string" &&
    typeof value.sensor_id === "string" &&
    typeof value.pm25 === "number" &&
    Number.isFinite(value.pm25) &&
    value.pm25 >= 0 &&
    typeof value.pm10 === "number" &&
    Number.isFinite(value.pm10) &&
    value.pm10 >= 0 &&
    typeof value.timestamp === "string" &&
    !Number.isNaN(Date.parse(value.timestamp)) &&
    (typeof value.location === "string" || value.location === null)
  );
}

export async function startMeasurementConsumer(): Promise<void> {
  await rabbitmqChannel.prefetch(10);

  await rabbitmqChannel.consume(
    ALERT_QUEUE,
    async (message: ConsumeMessage | null) => {
      if (!message) return;

      let event: unknown;

      try {
        event = JSON.parse(message.content.toString());
      } catch (error) {
        console.error("Invalid JSON message:", error);
        rabbitmqChannel.nack(message, false, false);
        return;
      }

      if (!isValidMeasurementEvent(event)) {
        console.error("Invalid measurement event received");
        rabbitmqChannel.nack(message, false, false);
        return;
      }

      try {
        const result = await processMeasurementEvent(event);

        if (result.processed) {
          console.log(
            `Measurement processed. Event ID: ${event.event_id}. ` +
            `Alerts created: ${result.alertsCreated}`,
          );
        } else {
          console.log(
            `Duplicate event ignored. Event ID: ${event.event_id}`,
          );
        }

        rabbitmqChannel.ack(message);
      } catch (error) {
        console.error("Alert processing failed:", error);
        rabbitmqChannel.nack(message, false, true);
      }
    },
    { noAck: false },
  );

  console.log(`Alert Consumer listening on ${ALERT_QUEUE}`);
}
