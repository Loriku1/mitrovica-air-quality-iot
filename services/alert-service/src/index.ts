import express from "express";

import {
  rabbitmqChannel,
  rabbitmqConnection,
} from "./config/rabbitmq.js";

import { database } from "./config/database.js";
import { startMeasurementConsumer } from "./messaging/measurement.consumer.js";
import { getLatestMeasurement } from "./clients/storage.client.js";

const app = express();
const PORT = 3103;

app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "alert-service",
    timestamp: new Date().toISOString(),
  });
});

// Synchronous HTTP communication with Storage Service
app.get("/internal/measurements/latest", async (req, res) => {
  const sensorId = req.query.sensorId;

  if (typeof sensorId !== "string" || sensorId.trim() === "") {
    return res.status(400).json({
      error: "sensorId query parameter is required",
    });
  }

  try {
    const measurement = await getLatestMeasurement(sensorId);

    return res.status(200).json({
      source: "storage-service",
      data: measurement,
    });
  } catch (error) {
    console.error("Failed to retrieve measurement from Storage Service:", error);

    return res.status(503).json({
      error: "Storage Service is currently unavailable",
      sensorId,
    });
  }
});

async function startServer() {
  try {
    await startMeasurementConsumer();

    app.listen(PORT, () => {
      console.log(`Alert Service running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Alert Service startup failed:", error);
    process.exitCode = 1;
  }
}

async function shutdown() {
  console.log("Shutting down Alert Service...");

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
