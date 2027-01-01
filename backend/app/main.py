import asyncio
import logging
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.adapters import (
    AiAssistantAdapter,
    PushNotificationAdapter,
    UnconfiguredOrTlsMqttAdapter,
    WeatherServiceAdapter,
)
from app.config import get_settings
from app.db import PostgresRepository
from app.schemas import (
    DeviceCommandAck,
    DeviceCommandRequest,
    IntegrationNotice,
    ProductionTopics,
    TelemetryPayload,
)
from app.ws_manager import PondWebSocketHub

settings = get_settings()
logging.basicConfig(level=settings.log_level)
logger = logging.getLogger("aquasmart.api")

ws_hub = PondWebSocketHub()
repo = PostgresRepository(settings)
mqtt_adapter = UnconfiguredOrTlsMqttAdapter(settings)
fcm_adapter = PushNotificationAdapter(settings)
weather_adapter = WeatherServiceAdapter(settings)
ai_adapter = AiAssistantAdapter(settings)

_event_loop: asyncio.AbstractEventLoop | None = None


def _evaluate_alert(data: dict) -> tuple[str, str, str, str, str] | None:
    """Editable demo threshold check for backend alert logging + optional FCM push."""
    do_val = float(data["dissolved_oxygen"])
    wl_val = float(data["water_level"])
    temp_val = float(data["temperature"])
    ph_val = float(data["ph"])

    if do_val < 4.0:
        return (
            "critical",
            "lowOxygen",
            f"{do_val:.1f} mg/L",
            "రైతు గారూ, చెరువులో ఆక్సిజన్ తక్కువగా ఉంది. వెంటనే ఏరేటర్ ఆన్ చేయండి.",
            "Low oxygen detected. Turn on the aerator immediately.",
        )
    if wl_val < 50.0:
        return (
            "warning",
            "lowWater",
            f"{wl_val:.0f}%",
            "చెరువులో నీటి మట్టం తక్కువగా ఉంది. నీరు నింపండి.",
            "Water level is low. Please refill.",
        )
    if temp_val < 25.0:
        return (
            "warning",
            "lowTemp",
            f"{temp_val:.1f} °C",
            "నీరు చల్లగా ఉంది. మేత తగ్గించండి.",
            "Water is cool. Reduce feeding.",
        )
    if temp_val > 32.0:
        return (
            "warning",
            "highTemp",
            f"{temp_val:.1f} °C",
            "నీరు వేడిగా ఉంది. ఏరేటర్ ఆన్ చేసి, మేత తగ్గించండి.",
            "Water is warm. Run aeration and reduce feeding.",
        )
    if ph_val < 7.0 or ph_val > 8.5:
        return (
            "warning",
            "badPh",
            f"{ph_val:.2f}",
            "pH సరిగా లేదు. నీటిని పరీక్షించి నిపుణుడిని అడగండి.",
            "pH is out of range. Re-test and consult an expert.",
        )
    return None


def _dispatch_alert_and_fcm(pond_id: str, data: dict, is_simulated: bool) -> None:
    alert = _evaluate_alert(data)
    if alert is None:
        return
    severity, issue_code, value_text, msg_te, msg_en = alert
    alert_id = None
    if repo.is_configured():
        try:
            alert_id = repo.insert_alert(
                pond_id=pond_id,
                severity=severity,
                issue_code=issue_code,
                value_text=value_text,
                message_te=msg_te,
                message_en=msg_en,
                is_simulated=is_simulated,
            )
        except Exception as exc:
            logger.warning("Failed to persist alert: %s", exc)

    if fcm_adapter.is_configured() and repo.is_configured():
        prefix = "[SIMULATED] " if is_simulated else ""
        event_id = alert_id or str(uuid.uuid4())
        for token in repo.list_fcm_tokens_for_pond(pond_id):
            res = fcm_adapter.send(token, f"{prefix}AQUASMART Alert", f"{msg_te} ({value_text})", event_id)
            if not res.ok:
                logger.warning("FCM send failed for event %s: %s", event_id, res.message)


def _handle_wokwi_telemetry_threadsafe(data: dict) -> None:
    """Runs on paho-mqtt thread: Wokwi ESP32 -> PostgreSQL -> Alert/FCM -> WebSocket."""
    pond_id = settings.wokwi_pond_id
    farm_id = settings.wokwi_farm_id
    persisted = False

    if repo.is_configured():
        try:
            persisted = repo.insert_reading(
                pond_id=pond_id,
                device_id=data["device_id"],
                recorded_at=data["recorded_at"],
                dissolved_oxygen=data["dissolved_oxygen"],
                temperature=data["temperature"],
                ph=data["ph"],
                water_level=data["water_level"],
                aerator_state=data["aerator"],
                feeder_state=data["feeder"],
                is_simulated=True,
            )
        except Exception as exc:
            logger.warning("Failed to persist Wokwi reading to PostgreSQL: %s", exc)

    _dispatch_alert_and_fcm(pond_id, data, is_simulated=True)

    if _event_loop is not None:
        ws_event = {
            "type": "telemetry",
            "farm_id": farm_id,
            "pond_id": pond_id,
            "device_id": data["device_id"],
            "simulated": True,
            "persisted_to_db": persisted,
            "data": {
                **data,
                "recorded_at": data["recorded_at"].isoformat(),
            },
        }
        asyncio.run_coroutine_threadsafe(
            ws_hub.broadcast_to_pond(pond_id, ws_event),
            _event_loop,
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _event_loop
    _event_loop = asyncio.get_running_loop()
    res = mqtt_adapter.start_wokwi_subscriber(_handle_wokwi_telemetry_threadsafe)
    logger.info("Wokwi MQTT startup: %s", res.message)
    try:
        yield
    finally:
        mqtt_adapter.stop_wokwi_subscriber()


app = FastAPI(
    title="AQUASMART API",
    version="0.3.0",
    description=(
        "Multi-pond aquaculture backend reusing PostgreSQL, MQTT, WebSockets, and FCM adapters. "
        "Never fabricates live sensor data, database writes, FCM deliveries, or device acknowledgements."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class FcmTokenRequest(BaseModel):
    device_token: str = Field(..., min_length=10)
    pond_id: str | None = None
    platform: str = "android"


@app.get("/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "service": "aquasmart-backend",
        "environment": settings.app_env,
        "database_connected": repo.ping() if repo.is_configured() else False,
        "wokwi_mqtt_connected": mqtt_adapter.connected_wokwi,
        "wokwi_ignored_messages": mqtt_adapter.ignored_count,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/v1/integrations/status")
def integrations_status() -> dict:
    status_map = settings.integration_status
    status_map["database"]["connected"] = repo.ping() if repo.is_configured() else False
    status_map["wokwi_mqtt_bridge"]["connected"] = mqtt_adapter.connected_wokwi
    return {
        "note": "Unconfigured integrations are intentionally disabled and never return fabricated success.",
        "integrations": status_map,
    }


@app.post("/api/v1/auth/login", status_code=status.HTTP_503_SERVICE_UNAVAILABLE)
def login_placeholder() -> IntegrationNotice:
    if not settings.jwt_secret_key or not settings.database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication requires DATABASE_URL and JWT_SECRET_KEY in backend/.env.",
        )
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Wire SQLAlchemy user verification before enabling production login.",
    )


@app.post("/api/v1/farms/{farm_id}/ponds/{pond_id}/telemetry")
async def ingest_telemetry(farm_id: str, pond_id: str, payload: TelemetryPayload) -> dict:
    if payload.farm_id != farm_id or payload.pond_id != pond_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payload farm_id/pond_id must match route path parameters.",
        )

    persisted = False
    if repo.is_configured():
        try:
            persisted = repo.insert_reading(
                pond_id=pond_id,
                device_id=payload.device_id,
                recorded_at=payload.timestamp,
                dissolved_oxygen=payload.dissolved_oxygen,
                temperature=payload.temperature,
                ph=payload.ph,
                water_level=payload.water_level,
                aerator_state=payload.aerator,
                feeder_state=payload.feeder,
                is_simulated=payload.simulated,
                schema_version=payload.schema_version,
            )
        except Exception as exc:
            logger.warning("PostgreSQL insert failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Database write failed: {exc}",
            )

    _dispatch_alert_and_fcm(pond_id, payload.model_dump(), is_simulated=payload.simulated)

    event = {
        "type": "telemetry",
        "farm_id": farm_id,
        "pond_id": pond_id,
        "device_id": payload.device_id,
        "simulated": payload.simulated,
        "persisted_to_db": persisted,
        "data": payload.model_dump(mode="json"),
    }
    await ws_hub.broadcast_to_pond(pond_id, event)
    return {
        "accepted": True,
        "persisted_to_db": persisted,
        "simulated": payload.simulated,
        "topic": ProductionTopics.telemetry(farm_id, pond_id),
        "note": (
            "Stored in PostgreSQL and broadcast over WebSocket."
            if persisted
            else "Broadcast over WebSocket only (DATABASE_URL not configured)."
        ),
    }


@app.get("/api/v1/farms/{farm_id}/ponds/{pond_id}/telemetry/latest")
def get_latest_telemetry(farm_id: str, pond_id: str) -> dict:
    if not repo.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="DATABASE_URL is not configured in backend/.env.",
        )
    row = repo.get_latest_reading(pond_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No readings stored for this pond.")
    return {"farm_id": farm_id, "pond_id": pond_id, "reading": row}


@app.get("/api/v1/farms/{farm_id}/ponds/{pond_id}/telemetry/history")
def get_telemetry_history(
    farm_id: str,
    pond_id: str,
    limit: int = Query(default=40, ge=1, le=200),
) -> dict:
    if not repo.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="DATABASE_URL is not configured in backend/.env.",
        )
    rows = repo.get_recent_readings(pond_id, limit=limit)
    return {"farm_id": farm_id, "pond_id": pond_id, "readings": rows}


@app.post("/api/v1/farms/{farm_id}/ponds/{pond_id}/devices/{device_id}/commands")
def issue_device_command(
    farm_id: str,
    pond_id: str,
    device_id: str,
    req: DeviceCommandRequest,
) -> dict:
    command_id = str(uuid.uuid4())
    issued_at = datetime.now(timezone.utc)
    expires_at = issued_at + timedelta(seconds=req.expires_in_seconds)

    # Support Wokwi demo command path explicitly when opted in and matching Wokwi pond/device
    is_wokwi_target = (
        settings.wokwi_mqtt_enabled
        and pond_id == settings.wokwi_pond_id
        and device_id == settings.wokwi_device_id
        and req.target in ("aerator", "feeder")
    )

    if is_wokwi_target:
        result = mqtt_adapter.publish_wokwi_command(req.target, req.action)
        topic = settings.wokwi_command_topic
    else:
        topic = ProductionTopics.command(farm_id, pond_id)
        payload = {
            "command_id": command_id,
            "farm_id": farm_id,
            "pond_id": pond_id,
            "device_id": device_id,
            "target": req.target,
            "action": req.action,
            "issued_at": issued_at.isoformat(),
            "expires_at": expires_at.isoformat(),
        }
        result = mqtt_adapter.publish_command(topic, payload)

    if not result.configured or not result.ok:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=result.message,
        )

    persisted = False
    if repo.is_configured():
        try:
            persisted = repo.insert_command(
                command_id=command_id,
                pond_id=pond_id,
                device_id=device_id,
                target=req.target,
                action=req.action,
                expires_at=expires_at,
            )
        except Exception as exc:
            logger.warning("Command DB insert failed: %s", exc)

    # NEVER return device_acknowledged=True optimistically
    return {
        "command_id": command_id,
        "status": "pending",
        "topic": topic,
        "device_acknowledged": False,
        "persisted_to_db": persisted,
        "note": result.message,
    }


@app.post("/api/v1/farms/{farm_id}/ponds/{pond_id}/command-ack")
async def record_command_ack(farm_id: str, pond_id: str, ack: DeviceCommandAck) -> dict:
    if ack.pond_id != pond_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Acknowledgement pond_id does not match route pond_id.",
        )
    if repo.is_configured():
        try:
            repo.acknowledge_command(
                command_id=ack.command_id,
                pond_id=pond_id,
                status_value=ack.status,
                detail=ack.detail,
            )
        except Exception as exc:
            logger.warning("Failed to update command ack in DB: %s", exc)

    await ws_hub.broadcast_to_pond(
        pond_id,
        {
            "type": "command_ack",
            "farm_id": farm_id,
            "pond_id": pond_id,
            "ack": ack.model_dump(mode="json"),
        },
    )
    return {"accepted": True, "command_id": ack.command_id, "status": ack.status}


@app.post("/api/v1/notifications/tokens")
def register_fcm_token(req: FcmTokenRequest) -> dict:
    if not repo.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="DATABASE_URL is not configured in backend/.env.",
        )
    repo.upsert_fcm_token(
        device_token=req.device_token.strip(),
        pond_id=req.pond_id,
        platform=req.platform,
    )
    return {"registered": True, "fcm_configured": fcm_adapter.is_configured()}


@app.post("/api/v1/farms/{farm_id}/ponds/{pond_id}/alerts/test-push")
def send_test_push(farm_id: str, pond_id: str) -> dict:
    if not fcm_adapter.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Cloud Messaging credentials are not configured in backend/.env.",
        )
    if not repo.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="DATABASE_URL is required to look up registered FCM device tokens.",
        )
    tokens = repo.list_fcm_tokens_for_pond(pond_id)
    if not tokens:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No FCM device tokens registered for this pond.",
        )
    event_id = str(uuid.uuid4())
    results = [
        fcm_adapter.send(tok, "[TEST] AQUASMART Alert", "Test push notification from FastAPI.", event_id)
        for tok in tokens
    ]
    sent_count = sum(1 for r in results if r.ok)
    return {"event_id": event_id, "sent": sent_count, "total": len(tokens), "read_acknowledged": False}


@app.get("/api/v1/weather")
def get_weather(lat: float, lon: float) -> dict:
    result = weather_adapter.fetch_forecast(lat, lon)
    if not result.configured:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=result.message)
    return {"configured": True, "message": result.message}


@app.post("/api/v1/ai/ask")
def ask_ai(body: dict) -> dict:
    prompt = str(body.get("question", "")).strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="Question is required.")
    result = ai_adapter.answer_question(prompt, body.get("context", {}))
    if not result.configured:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=result.message)
    return {"configured": True, "message": result.message}


@app.websocket("/ws/ponds/{pond_id}")
async def pond_websocket(websocket: WebSocket, pond_id: str) -> None:
    await ws_hub.connect(pond_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_hub.disconnect(pond_id, websocket)
