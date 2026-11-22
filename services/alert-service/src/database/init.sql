CREATE TABLE IF NOT EXISTS alerts (
    id UUID PRIMARY KEY,
    event_id UUID NOT NULL,
    sensor_id TEXT NOT NULL,
    pollutant TEXT NOT NULL,
    measured_value NUMERIC(10, 2) NOT NULL,
    threshold_value NUMERIC(10, 2) NOT NULL,
    severity TEXT NOT NULL,
    message TEXT NOT NULL,
    measured_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (event_id, pollutant)
);

CREATE TABLE IF NOT EXISTS processed_events (
    event_id UUID PRIMARY KEY,
    event_type TEXT NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_sensor
ON alerts (sensor_id, measured_at DESC);

CREATE INDEX IF NOT EXISTS idx_alerts_created
ON alerts (created_at DESC);
