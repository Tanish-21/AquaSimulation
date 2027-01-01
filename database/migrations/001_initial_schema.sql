-- AQUASMART Initial PostgreSQL Schema (Migration 001)
-- Covers users, farms, ponds, devices, sensors, telemetry, acknowledgements,
-- feeding schedules/history, alerts, emergency call events, preferences,
-- growth sampling, and maintenance history.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users & Farmer Profiles
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    phone_number TEXT UNIQUE,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS farmer_preferences (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    language_code TEXT NOT NULL DEFAULT 'te',
    high_contrast BOOLEAN NOT NULL DEFAULT FALSE,
    reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
    push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    call_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    emergency_ack_timeout_seconds INTEGER NOT NULL DEFAULT 60,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Farms & Ponds (strict ownership hierarchy)
CREATE TABLE IF NOT EXISTS farms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    location TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ponds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    species TEXT NOT NULL,
    area_or_volume TEXT,
    -- Editable pond-specific thresholds (must be validated before production use)
    do_low DOUBLE PRECISION NOT NULL DEFAULT 4.0,
    do_high DOUBLE PRECISION,
    temp_low DOUBLE PRECISION NOT NULL DEFAULT 25.0,
    temp_high DOUBLE PRECISION NOT NULL DEFAULT 32.0,
    ph_low DOUBLE PRECISION NOT NULL DEFAULT 7.0,
    ph_high DOUBLE PRECISION NOT NULL DEFAULT 8.5,
    water_level_low DOUBLE PRECISION NOT NULL DEFAULT 50.0,
    water_level_high DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Devices & Sensors
CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY, -- unique hardware/simulated device id e.g. esp32-farm1-pond1
    pond_id UUID REFERENCES ponds(id) ON DELETE SET NULL,
    device_type TEXT NOT NULL DEFAULT 'esp32_pond_node', -- esp32_pond_node | lora_gateway
    is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
    firmware_version TEXT,
    last_seen_at TIMESTAMPTZ,
    aerator_state TEXT NOT NULL DEFAULT 'unknown',
    feeder_state TEXT NOT NULL DEFAULT 'unknown',
    pump_state TEXT NOT NULL DEFAULT 'unknown',
    filter_state TEXT NOT NULL DEFAULT 'unknown',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sensors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    sensor_type TEXT NOT NULL, -- dissolved_oxygen | temperature | ph | water_level | ammonia
    model_name TEXT,           -- left nullable until actual hardware is specified
    calibration_offset DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    last_calibrated_at TIMESTAMPTZ,
    UNIQUE (device_id, sensor_type)
);

-- 4. Sensor Telemetry (immutable time-series log)
CREATE TABLE IF NOT EXISTS sensor_readings (
    id BIGSERIAL PRIMARY KEY,
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    recorded_at TIMESTAMPTZ NOT NULL,
    dissolved_oxygen DOUBLE PRECISION,
    temperature DOUBLE PRECISION,
    ph DOUBLE PRECISION,
    water_level DOUBLE PRECISION,
    aerator_state TEXT,
    feeder_state TEXT,
    is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
    schema_version INTEGER NOT NULL DEFAULT 1,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_readings_pond_time ON sensor_readings (pond_id, recorded_at DESC);

-- 5. Device Commands & Explicit Acknowledgements
CREATE TABLE IF NOT EXISTS device_commands (
    command_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    target TEXT NOT NULL, -- aerator | feeder | pump | filter
    action TEXT NOT NULL, -- on | off | trigger
    status TEXT NOT NULL DEFAULT 'pending', -- pending | acknowledged | failed | expired
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    acknowledged_at TIMESTAMPTZ,
    ack_detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_commands_pond_status ON device_commands (pond_id, status);

-- 6. Feeding Schedules & Execution History
CREATE TABLE IF NOT EXISTS feeding_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    feed_time TIME NOT NULL,
    days_of_week SMALLINT[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
    quantity_kg DOUBLE PRECISION NOT NULL,
    feed_type TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feeding_history (
    event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- unique ID prevents duplicate feeds on reconnect
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    schedule_id UUID REFERENCES feeding_schedules(id) ON DELETE SET NULL,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    quantity_kg DOUBLE PRECISION NOT NULL,
    feed_type TEXT,
    status TEXT NOT NULL, -- completed | pending | failed
    is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT
);

-- 7. Alerts & Acknowledgements
CREATE TABLE IF NOT EXISTS alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    severity TEXT NOT NULL, -- critical | warning | info
    issue_code TEXT NOT NULL,
    value_text TEXT,
    message_te TEXT NOT NULL,
    message_en TEXT NOT NULL,
    is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    acknowledged_at TIMESTAMPTZ,
    acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_alerts_pond_time ON alerts (pond_id, created_at DESC);

-- 8. Emergency Escalation & Phone Call Records
CREATE TABLE IF NOT EXISTS emergency_events (
    event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    alert_id UUID REFERENCES alerts(id) ON DELETE SET NULL,
    issue_code TEXT NOT NULL,
    ack_timeout_seconds INTEGER NOT NULL DEFAULT 60,
    push_sent_at TIMESTAMPTZ,
    push_delivered_at TIMESTAMPTZ,
    acknowledged_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS call_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emergency_event_id UUID NOT NULL REFERENCES emergency_events(event_id) ON DELETE CASCADE,
    target_phone TEXT NOT NULL,
    provider TEXT NOT NULL,
    provider_call_sid TEXT,
    status TEXT NOT NULL, -- unconfigured | queued | ringing | answered | failed | no_answer
    attempt_number INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Growth Sampling & Maintenance History
CREATE TABLE IF NOT EXISTS growth_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    stocking_date DATE,
    initial_count INTEGER,
    sample_date DATE NOT NULL,
    avg_weight_grams DOUBLE PRECISION NOT NULL,
    feed_used_kg DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS maintenance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pond_id UUID NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
    equipment_name TEXT NOT NULL,
    task TEXT NOT NULL,
    scheduled_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled', -- scheduled | done
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
