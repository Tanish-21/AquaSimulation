"""PostgreSQL repository reusing database/migrations/001_initial_schema.sql and 002_fcm_tokens.sql.

Never creates a competing database or silent SQLite fallback.
If DATABASE_URL is empty, all DB methods honestly report not configured.
"""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from app.config import Settings

logger = logging.getLogger("aquasmart.db")


class PostgresRepository:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._engine: Engine | None = None

    def is_configured(self) -> bool:
        return bool(self.settings.database_url)

    def _get_engine(self) -> Engine:
        if not self.settings.database_url:
            raise RuntimeError("DATABASE_URL is not configured.")
        if self._engine is None:
            self._engine = create_engine(
                self.settings.database_url,
                pool_pre_ping=True,
                future=True,
            )
        return self._engine

    def ping(self) -> bool:
        if not self.is_configured():
            return False
        try:
            with self._get_engine().connect() as conn:
                conn.execute(text("SELECT 1"))
            return True
        except Exception as exc:
            logger.warning("PostgreSQL ping failed: %s", exc)
            return False

    def insert_reading(
        self,
        *,
        pond_id: str,
        device_id: str,
        recorded_at: datetime,
        dissolved_oxygen: float,
        temperature: float,
        ph: float,
        water_level: float,
        aerator_state: str,
        feeder_state: str,
        is_simulated: bool,
        schema_version: int = 1,
    ) -> bool:
        if not self.is_configured():
            return False
        sql = text(
            """
            INSERT INTO sensor_readings (
                pond_id, device_id, recorded_at,
                dissolved_oxygen, temperature, ph, water_level,
                aerator_state, feeder_state, is_simulated, schema_version
            ) VALUES (
                :pond_id, :device_id, :recorded_at,
                :do, :temp, :ph, :water_level,
                :aerator, :feeder, :simulated, :schema_version
            )
            """
        )
        with self._get_engine().begin() as conn:
            conn.execute(
                sql,
                {
                    "pond_id": pond_id,
                    "device_id": device_id,
                    "recorded_at": recorded_at,
                    "do": dissolved_oxygen,
                    "temp": temperature,
                    "ph": ph,
                    "water_level": water_level,
                    "aerator": aerator_state,
                    "feeder": feeder_state,
                    "simulated": is_simulated,
                    "schema_version": schema_version,
                },
            )
            conn.execute(
                text(
                    """
                    UPDATE devices
                    SET last_seen_at = NOW(),
                        aerator_state = :aerator,
                        feeder_state = :feeder
                    WHERE id = :device_id
                    """
                ),
                {"aerator": aerator_state, "feeder": feeder_state, "device_id": device_id},
            )
        return True

    def get_latest_reading(self, pond_id: str) -> dict[str, Any] | None:
        if not self.is_configured():
            return None
        sql = text(
            """
            SELECT pond_id, device_id, recorded_at, dissolved_oxygen, temperature,
                   ph, water_level, aerator_state, feeder_state, is_simulated, ingested_at
            FROM sensor_readings
            WHERE pond_id = :pond_id
            ORDER BY recorded_at DESC
            LIMIT 1
            """
        )
        with self._get_engine().connect() as conn:
            row = conn.execute(sql, {"pond_id": pond_id}).mappings().first()
            return dict(row) if row else None

    def get_recent_readings(self, pond_id: str, limit: int = 40) -> list[dict[str, Any]]:
        if not self.is_configured():
            return []
        sql = text(
            """
            SELECT pond_id, device_id, recorded_at, dissolved_oxygen, temperature,
                   ph, water_level, aerator_state, feeder_state, is_simulated
            FROM sensor_readings
            WHERE pond_id = :pond_id
            ORDER BY recorded_at DESC
            LIMIT :limit
            """
        )
        with self._get_engine().connect() as conn:
            rows = conn.execute(sql, {"pond_id": pond_id, "limit": min(max(limit, 1), 200)}).mappings().all()
            return [dict(r) for r in reversed(rows)]

    def insert_alert(
        self,
        *,
        pond_id: str,
        severity: str,
        issue_code: str,
        value_text: str,
        message_te: str,
        message_en: str,
        is_simulated: bool,
    ) -> str | None:
        if not self.is_configured():
            return None
        sql = text(
            """
            INSERT INTO alerts (
                pond_id, severity, issue_code, value_text,
                message_te, message_en, is_simulated
            ) VALUES (
                :pond_id, :severity, :issue_code, :value_text,
                :message_te, :message_en, :is_simulated
            ) RETURNING id::text
            """
        )
        with self._get_engine().begin() as conn:
            return conn.execute(
                sql,
                {
                    "pond_id": pond_id,
                    "severity": severity,
                    "issue_code": issue_code,
                    "value_text": value_text,
                    "message_te": message_te,
                    "message_en": message_en,
                    "is_simulated": is_simulated,
                },
            ).scalar()

    def insert_command(
        self,
        *,
        command_id: str,
        pond_id: str,
        device_id: str,
        target: str,
        action: str,
        expires_at: datetime,
    ) -> bool:
        if not self.is_configured():
            return False
        sql = text(
            """
            INSERT INTO device_commands (
                command_id, pond_id, device_id, target, action, status, expires_at
            ) VALUES (
                :command_id, :pond_id, :device_id, :target, :action, 'pending', :expires_at
            )
            """
        )
        with self._get_engine().begin() as conn:
            conn.execute(
                sql,
                {
                    "command_id": command_id,
                    "pond_id": pond_id,
                    "device_id": device_id,
                    "target": target,
                    "action": action,
                    "expires_at": expires_at,
                },
            )
        return True

    def acknowledge_command(
        self,
        *,
        command_id: str,
        pond_id: str,
        status_value: str,
        detail: str | None,
    ) -> bool:
        if not self.is_configured():
            return False
        sql = text(
            """
            UPDATE device_commands
            SET status = :status_value,
                acknowledged_at = NOW(),
                ack_detail = :detail
            WHERE command_id = :command_id AND pond_id = :pond_id
            """
        )
        with self._get_engine().begin() as conn:
            conn.execute(
                sql,
                {
                    "command_id": command_id,
                    "pond_id": pond_id,
                    "status_value": status_value,
                    "detail": detail,
                },
            )
        return True

    def upsert_fcm_token(
        self,
        *,
        device_token: str,
        pond_id: str | None,
        platform: str = "android",
    ) -> bool:
        if not self.is_configured():
            return False
        sql = text(
            """
            INSERT INTO fcm_device_tokens (device_token, pond_id, platform, last_seen_at)
            VALUES (:token, :pond_id, :platform, NOW())
            ON CONFLICT (device_token)
            DO UPDATE SET pond_id = EXCLUDED.pond_id,
                          platform = EXCLUDED.platform,
                          last_seen_at = NOW()
            """
        )
        with self._get_engine().begin() as conn:
            conn.execute(sql, {"token": device_token, "pond_id": pond_id, "platform": platform})
        return True

    def list_fcm_tokens_for_pond(self, pond_id: str) -> list[str]:
        if not self.is_configured():
            return []
        sql = text(
            """
            SELECT device_token FROM fcm_device_tokens
            WHERE pond_id = :pond_id OR pond_id IS NULL
            """
        )
        with self._get_engine().connect() as conn:
            return [r[0] for r in conn.execute(sql, {"pond_id": pond_id}).all()]
