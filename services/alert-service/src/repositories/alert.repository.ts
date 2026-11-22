import { randomUUID } from "node:crypto";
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
  alertsCreated: number;
  reason?: string;
}

interface AlertDefinition {
  pollutant: string;
  value: number;
  threshold: number;
  severity: "WARNING" | "CRITICAL";
}

function evaluateMeasurement(event: MeasurementEvent): AlertDefinition[] {
  const alerts: AlertDefinition[] = [];

  if (event.pm25 >= 50) {
    alerts.push({
      pollutant: "PM2.5",
      value: event.pm25,
      threshold: 50,
      severity: "CRITICAL",
    });
  } else if (event.pm25 >= 25) {
    alerts.push({
      pollutant: "PM2.5",
      value: event.pm25,
      threshold: 25,
      severity: "WARNING",
    });
  }

  if (event.pm10 >= 100) {
    alerts.push({
      pollutant: "PM10",
      value: event.pm10,
      threshold: 100,
      severity: "CRITICAL",
    });
  } else if (event.pm10 >= 50) {
    alerts.push({
      pollutant: "PM10",
      value: event.pm10,
      threshold: 50,
      severity: "WARNING",
    });
  }

  return alerts;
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
        alertsCreated: 0,
        reason: "Duplicate event ignored",
      };
    }

    const detectedAlerts = evaluateMeasurement(event);

    for (const alert of detectedAlerts) {
      const message =
        `${alert.pollutant} level is ${alert.value} µg/m³. ` +
        `Threshold: ${alert.threshold} µg/m³.`;

      await client.query(
        `INSERT INTO alerts (
          id, event_id, sensor_id, pollutant,
          measured_value, threshold_value,
          severity, message, measured_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          randomUUID(),
          event.event_id,
          event.sensor_id,
          alert.pollutant,
          alert.value,
          alert.threshold,
          alert.severity,
          message,
          event.timestamp,
        ],
      );
    }

    await client.query("COMMIT");

    return {
      processed: true,
      alertsCreated: detectedAlerts.length,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
