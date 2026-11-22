import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { database } from "../config/database.js";

export interface MeasurementInput {
  sensorId: string;
  pm25: number;
  pm10: number;
  location: string | null;
  measuredAt: string;
}

export async function saveMeasurement(input: MeasurementInput) {
  const client: PoolClient = await database.connect();

  const measurementId = randomUUID();
  const eventId = randomUUID();

  const eventPayload = {
    event_id: eventId,
    sensor_id: input.sensorId,
    pm25: input.pm25,
    pm10: input.pm10,
    timestamp: input.measuredAt,
    location: input.location,
  };

  try {
    await client.query("BEGIN");

    await client.query(
      `INSERT INTO ingestion_measurements
       (id, sensor_id, pm25, pm10, location, measured_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        measurementId,
        input.sensorId,
        input.pm25,
        input.pm10,
        input.location,
        input.measuredAt,
      ],
    );

    await client.query(
      `INSERT INTO outbox_events
       (id, aggregate_id, event_type, payload)
       VALUES ($1, $2, $3, $4)`,
      [
        eventId,
        measurementId,
        "measurement.received",
        JSON.stringify(eventPayload),
      ],
    );

    await client.query("COMMIT");

    return {
      measurementId,
      eventId,
      eventType: "measurement.received",
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
