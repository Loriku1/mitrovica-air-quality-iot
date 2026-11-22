export interface LatestMeasurement {
  id: string;
  sensor_id: string;
  pm25: string | number;
  pm10: string | number;
  location: string | null;
  measured_at: string;
  received_at: string;
}

interface StorageResponse {
  data: LatestMeasurement;
}

const STORAGE_SERVICE_URL = process.env.STORAGE_SERVICE_URL;

if (!STORAGE_SERVICE_URL) {
  throw new Error("STORAGE_SERVICE_URL is not configured");
}

const REQUEST_TIMEOUT_MS = 1000;

// In-memory fallback cache
const measurementCache = new Map<string, LatestMeasurement>();

export async function getLatestMeasurement(
  sensorId: string,
): Promise<LatestMeasurement> {
  let lastError: unknown;

  // Two attempts in total: initial request + one retry
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const url = new URL(
        "/internal/measurements/latest",
        STORAGE_SERVICE_URL,
      );

      url.searchParams.set("sensorId", sensorId);

      const response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(
          `Storage Service returned HTTP ${response.status}`,
        );
      }

      const result = (await response.json()) as StorageResponse;

      if (!result.data || result.data.sensor_id !== sensorId) {
        throw new Error("Invalid Storage Service response");
      }

      measurementCache.set(sensorId, result.data);

      return result.data;
    } catch (error) {
      lastError = error;

      console.error(
        `Storage request attempt ${attempt} failed:`,
        error,
      );
    }
  }

  const cachedMeasurement = measurementCache.get(sensorId);

  if (cachedMeasurement) {
    console.warn(
      `Using cached measurement for sensor ${sensorId}`,
    );

    return cachedMeasurement;
  }

  throw new Error(
    `Storage Service unavailable and no cached measurement exists. Last error: ${String(lastError)}`,
  );
}
