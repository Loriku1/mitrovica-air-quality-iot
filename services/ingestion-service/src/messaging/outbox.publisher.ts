import { database } from "../config/database.js";
import { rabbitmqChannel, MEASUREMENT_EXCHANGE } from "../config/rabbitmq.js";

interface OutboxEvent {
  id: string;
  event_type: string;
  payload: Record<string, unknown>;
}

export async function publishPendingEvents(): Promise<number> {
  const client = await database.connect();
  let publishedCount = 0;

  try {
    await client.query("BEGIN");

    const result = await client.query<OutboxEvent>(
      `SELECT id, event_type, payload
       FROM outbox_events
       WHERE published_at IS NULL
       ORDER BY created_at
       FOR UPDATE SKIP LOCKED
       LIMIT 10`,
    );

    for (const event of result.rows) {
      const message = Buffer.from(JSON.stringify(event.payload));

      await new Promise<void>((resolve, reject) => {
        rabbitmqChannel.publish(
          MEASUREMENT_EXCHANGE,
          "",
          message,
          {
            persistent: true,
            contentType: "application/json",
            messageId: event.id,
            type: event.event_type,
          },
          (error) => {
            if (error) {
              reject(error);
            } else {
              resolve();
            }
          },
        );
      });

      await client.query(
        `UPDATE outbox_events
         SET published_at = NOW(),
             attempts = attempts + 1
         WHERE id = $1`,
        [event.id],
      );

      publishedCount++;
    }

    await client.query("COMMIT");

    return publishedCount;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
