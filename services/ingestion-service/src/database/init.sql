CREATE TABLE IF NOT EXISTS ingestion_measurements (
    id UUID PRIMARY KEY,
    sensor_id VARCHAR(100) NOT NULL,
    pm25 NUMERIC(10, 2) NOT NULL,
    pm10 NUMERIC(10, 2) NOT NULL,
    location VARCHAR(255),
    measured_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox_events (
    id UUID PRIMARY KEY,
    aggregate_id UUID NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_outbox_unpublished
ON outbox_events (created_at)
WHERE published_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_ingestion_measurements_sensor
ON ingestion_measurements (sensor_id, measured_at DESC);