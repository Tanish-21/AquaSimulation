from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field


class TelemetryPayload(BaseModel):
    schema_version: int = Field(default=1, ge=1)
    farm_id: str = Field(..., min_length=1)
    pond_id: str = Field(..., min_length=1)
    device_id: str = Field(..., min_length=1)
    timestamp: datetime
    dissolved_oxygen: float = Field(..., ge=0.0, le=25.0)
    temperature: float = Field(..., ge=-5.0, le=55.0)
    ph: float = Field(..., ge=0.0, le=14.0)
    water_level: float = Field(..., ge=0.0, le=100.0)
    aerator: Literal["on", "off"]
    feeder: Literal["idle", "running"]
    simulated: bool = False


class DeviceCommandRequest(BaseModel):
    target: Literal["aerator", "feeder", "pump", "filter"]
    action: Literal["on", "off", "trigger"]
    expires_in_seconds: int = Field(default=30, ge=5, le=300)


class DeviceCommandAck(BaseModel):
    command_id: str
    pond_id: str
    device_id: str
    status: Literal["acknowledged", "failed"]
    detail: Optional[str] = None
    acknowledged_at: datetime


class IntegrationNotice(BaseModel):
    configured: bool
    service: str
    message: str


class ProductionTopics:
    """Standard versioned MQTT topic scheme for multi-pond production hardware."""

    @staticmethod
    def telemetry(farm_id: str, pond_id: str) -> str:
        return f"aquasmart/{farm_id}/{pond_id}/telemetry"

    @staticmethod
    def status(farm_id: str, pond_id: str) -> str:
        return f"aquasmart/{farm_id}/{pond_id}/status"

    @staticmethod
    def command(farm_id: str, pond_id: str) -> str:
        return f"aquasmart/{farm_id}/{pond_id}/command"

    @staticmethod
    def command_ack(farm_id: str, pond_id: str) -> str:
        return f"aquasmart/{farm_id}/{pond_id}/command_ack"

    @staticmethod
    def alerts(farm_id: str, pond_id: str) -> str:
        return f"aquasmart/{farm_id}/{pond_id}/alerts"
