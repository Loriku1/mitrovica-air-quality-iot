CREATE TABLE IF NOT EXISTS measurements (
    id UUID NOT NULL,
    sensor_id VARCHAR(100) NOT NULL,
    pm25 NUMERIC(10, 2) NOT NULL,
    pm10 NUMERIC(10, 2) NOT NULL,
    location VARCHAR(255),
    measured_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, measured_at)
);

SELECT create_hypertable(
    'measurements',
    'measured_at',
    if_not_exists => TRUE
);

CREATE TABLE IF NOT EXISTS processed_events (
    event_id UUID PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_storage_measurements_sensor
ON measurements (sensor_id, measured_at DESC);
