import type { PoolClient } from "pg";
import { database } from "../config/database.js";

export interface MeasurementEvent {
  event_id: string;
  sensor_id: string;
  pm25: number;
  pm10: number;
  timestamp: string;
  location: string | null;
}

export interface ProcessResult {
  processed: boolean;
  reason?: string;
}

export async function processMeasurementEvent(
  event: MeasurementEvent,
): Promise<ProcessResult> {
  const client: PoolClient = await database.connect();

  try {
    await client.query("BEGIN");

    const eventResult = await client.query(
      `INSERT INTO processed_events (event_id, event_type)
       VALUES ($1, $2)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [event.event_id, "measurement.received"],
    );

    if (eventResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return {
        processed: false,
        reason: "Duplicate event ignored",
      };
    }

    await client.query(
      `INSERT INTO measurements
       (id, sensor_id, pm25, pm10, location, measured_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        event.event_id,
        event.sensor_id,
        event.pm25,
        event.pm10,
        event.location,
        event.timestamp,
      ],
    );

    await client.query("COMMIT");

    return {
      processed: true,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
