import express from "express";

import {
  rabbitmqChannel,
  rabbitmqConnection,
} from "./config/rabbitmq.js";

import { database } from "./config/database.js";
import { saveMeasurement } from "./repositories/measurement.repository.js";
import { publishPendingEvents } from "./messaging/outbox.publisher.js";

const app = express();
const PORT = 3101;

app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "ingestion-service",
    timestamp: new Date().toISOString(),
  });
});

app.post("/measurements", async (req, res) => {
  const { sensorId, pm25, pm10, location, measuredAt } = req.body;

  if (
    typeof sensorId !== "string" ||
    sensorId.trim() === "" ||
    typeof pm25 !== "number" ||
    !Number.isFinite(pm25) ||
    pm25 < 0 ||
    typeof pm10 !== "number" ||
    !Number.isFinite(pm10) ||
    pm10 < 0 ||
    (location !== undefined && location !== null && typeof location !== "string") ||
    (measuredAt !== undefined &&
      (typeof measuredAt !== "string" || Number.isNaN(Date.parse(measuredAt))))
  ) {
    return res.status(400).json({
      error: "Invalid measurement data",
      required: {
        sensorId: "non-empty string",
        pm25: "non-negative number",
        pm10: "non-negative number",
        location: "optional string",
        measuredAt: "optional valid date string",
      },
    });
  }

  try {
    const result = await saveMeasurement({
      sensorId: sensorId.trim(),
      pm25,
      pm10,
      location: location ?? null,
      measuredAt: measuredAt ?? new Date().toISOString(),
    });

    // The measurement and outbox event are already committed.
    // Publishing is retried by the background poller if it fails.
    void publishPendingEvents().catch((error) => {
      console.error("Immediate outbox publishing failed:", error);
    });

    return res.status(201).json({
      message: "Measurement accepted successfully",
      measurementId: result.measurementId,
      eventId: result.eventId,
      eventType: result.eventType,
    });
  } catch (error) {
    console.error("Failed to save measurement:", error);

    return res.status(500).json({
      error: "Failed to save measurement",
    });
  }
});

let publisherRunning = false;

async function processOutbox() {
  if (publisherRunning) {
    return;
  }

  publisherRunning = true;

  try {
    const publishedCount = await publishPendingEvents();

    if (publishedCount > 0) {
      console.log(`Outbox published ${publishedCount} event(s)`);
    }
  } catch (error) {
    console.error("Background outbox publishing failed:", error);
  } finally {
    publisherRunning = false;
  }
}

async function startServer() {
  try {
    const server = app.listen(PORT, () => {
      console.log(`Ingestion Service running on port ${PORT}`);
    });

    const publisherInterval = setInterval(() => {
      void processOutbox();
    }, 2000);

    void processOutbox();

    async function shutdown() {
      console.log("Shutting down Ingestion Service...");

      clearInterval(publisherInterval);

      server.close();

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
  } catch (error) {
    console.error("Ingestion Service startup failed:", error);
    process.exitCode = 1;
  }
}

void startServer();
