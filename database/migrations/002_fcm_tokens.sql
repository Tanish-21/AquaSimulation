-- AQUASMART Migration 002: FCM device push tokens (for farmer notifications)
-- Keeps existing 001_initial_schema.sql untouched and avoids any competing database.

CREATE TABLE IF NOT EXISTS fcm_device_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    pond_id UUID REFERENCES ponds(id) ON DELETE CASCADE,
    device_token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL DEFAULT 'android', -- android | web | ios
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fcm_tokens_pond ON fcm_device_tokens (pond_id);
