import express from "express";

import {
  rabbitmqChannel,
  rabbitmqConnection,
} from "./config/rabbitmq.js";

import { database } from "./config/database.js";

import {
  startMeasurementConsumer,
} from "./messaging/measurement.consumer.js";

const app = express();
const PORT = 3102;

app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "storage-service",
    timestamp: new Date().toISOString(),
  });
});

// Internal synchronous HTTP endpoint
app.get("/internal/measurements/latest", async (req, res) => {
  const sensorId = req.query.sensorId;

  if (typeof sensorId !== "string" || sensorId.trim() === "") {
    return res.status(400).json({
      error: "sensorId query parameter is required",
    });
  }

  try {
    const result = await database.query(
      `SELECT
        id,
        sensor_id,
        pm25,
        pm10,
        location,
        measured_at,
        received_at
       FROM measurements
       WHERE sensor_id = $1
       ORDER BY measured_at DESC
       LIMIT 1`,
      [sensorId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "No measurement found for this sensor",
        sensorId,
      });
    }

    return res.status(200).json({
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Failed to retrieve latest measurement:", error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
});

async function startServer() {
  try {
    await startMeasurementConsumer();

    app.listen(PORT, () => {
      console.log(`Storage Service running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Storage Service startup failed:", error);
    process.exitCode = 1;
  }
}

async function shutdown() {
  console.log("Shutting down Storage Service...");

  await rabbitmqChannel.close();
  await rabbitmqConnection.close();
  await database.end();

  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown();
});

process.on("SIGTERM", () => {
  void shutdown();
});

void startServer();
