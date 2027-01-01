"""Replaceable, honestly unconfigured production integration adapters.

Nothing here fabricates delivery, weather, AI responses, or hardware acknowledgements.
All database passwords, MQTT credentials, and Firebase service account paths stay in backend/.env.
"""
from __future__ import annotations

import json
import logging
import math
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from app.config import Settings

logger = logging.getLogger("aquasmart.adapters")


@dataclass
class AdapterResult:
    ok: bool
    configured: bool
    message: str
    data: dict[str, Any] | None = None


def validate_wokwi_telemetry(raw_payload: bytes, *, retain: bool) -> tuple[dict[str, Any] | None, str | None]:
    """Strictly validates Wokwi MQTT telemetry per AQUASMART truth rules."""
    if retain:
        return None, "Retained message ignored"
    try:
        obj = json.loads(raw_payload.decode("utf-8"))
    except Exception:
        return None, "Invalid JSON payload"
    if not isinstance(obj, dict):
        return None, "Payload must be a JSON object"
    if obj.get("simulated") is not True:
        return None, "Rejected: simulated must be true on Wokwi topic"
    device_id = obj.get("deviceId")
    if not isinstance(device_id, str) or not device_id.strip():
        return None, "Missing deviceId"

    try:
        do_val = float(obj["dissolvedOxygen"])
        temp_val = float(obj["temperature"])
        ph_val = float(obj["ph"])
        wl_val = float(obj["waterLevel"])
    except Exception:
        return None, "Missing or non-numeric sensor readings"

    if not (math.isfinite(do_val) and 0.0 <= do_val <= 25.0):
        return None, "Invalid dissolvedOxygen value"
    if not (math.isfinite(temp_val) and -5.0 <= temp_val <= 55.0):
        return None, "Invalid temperature value"
    if not (math.isfinite(ph_val) and 0.0 <= ph_val <= 14.0):
        return None, "Invalid pH value"
    if not (math.isfinite(wl_val) and 0.0 <= wl_val <= 100.0):
        return None, "Invalid waterLevel value"

    aerator = obj.get("aerator")
    feeder = obj.get("feeder")
    if aerator not in ("on", "off") or feeder not in ("idle", "running"):
        return None, "Invalid aerator/feeder state"

    ts_raw = obj.get("timestamp")
    now_utc = datetime.now(timezone.utc)
    recorded_at = now_utc
    if isinstance(ts_raw, str):
        try:
            parsed_ts = datetime.fromisoformat(ts_raw.replace("Z", "+00:00"))
            # Use server receive time if virtual ESP32 has no synced NTP clock
            if abs((now_utc - parsed_ts).total_seconds()) < timedelta(days=1).total_seconds():
                recorded_at = parsed_ts
        except ValueError:
            pass

    return {
        "device_id": device_id.strip(),
        "recorded_at": recorded_at,
        "dissolved_oxygen": do_val,
        "temperature": temp_val,
        "ph": ph_val,
        "water_level": wl_val,
        "aerator": aerator,
        "feeder": feeder,
        "simulated": True,
    }, None


class MqttTransportInterface(ABC):
    """Interface for production authenticated MQTT over TLS (paho-mqtt)."""

    @abstractmethod
    def is_configured(self) -> bool: ...

    @abstractmethod
    def publish_command(self, topic: str, payload: dict[str, Any]) -> AdapterResult: ...


class UnconfiguredOrTlsMqttAdapter(MqttTransportInterface):
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._wokwi_client: Any = None
        self.connected_wokwi: bool = False
        self.ignored_count: int = 0
        self.last_ignore_reason: str | None = None

    def is_configured(self) -> bool:
        return bool(
            self.settings.mqtt_broker_host
            and self.settings.mqtt_username
            and self.settings.mqtt_password
        )

    def start_wokwi_subscriber(
        self,
        on_valid_telemetry: Callable[[dict[str, Any]], None],
    ) -> AdapterResult:
        if not self.settings.wokwi_mqtt_enabled:
            return AdapterResult(
                ok=False,
                configured=False,
                message="Wokwi MQTT bridge disabled (set WOKWI_MQTT_ENABLED=true in backend/.env).",
            )
        try:
            import paho.mqtt.client as mqtt  # type: ignore[import-untyped]
        except Exception as exc:
            return AdapterResult(
                ok=False,
                configured=True,
                message=f"paho-mqtt unavailable: {exc}",
            )

        client = mqtt.Client(
            callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
            client_id=f"{self.settings.mqtt_client_id}-wokwi",
            clean_session=True,
        )

        def _on_connect(cli: Any, _userdata: Any, _flags: Any, rc: Any, _props: Any = None) -> None:
            if int(rc) == 0:
                self.connected_wokwi = True
                cli.subscribe(self.settings.wokwi_telemetry_topic, qos=0)
                logger.info("Subscribed to Wokwi telemetry topic: %s", self.settings.wokwi_telemetry_topic)
            else:
                self.connected_wokwi = False
                logger.warning("Wokwi MQTT connect failed rc=%s", rc)

        def _on_disconnect(_cli: Any, _userdata: Any, _flags: Any, _rc: Any, _props: Any = None) -> None:
            self.connected_wokwi = False

        def _on_message(_cli: Any, _userdata: Any, msg: Any) -> None:
            if msg.topic != self.settings.wokwi_telemetry_topic:
                return
            data, err = validate_wokwi_telemetry(msg.payload, retain=bool(msg.retain))
            if err or data is None:
                self.ignored_count += 1
                self.last_ignore_reason = err
                return
            on_valid_telemetry(data)

        client.on_connect = _on_connect
        client.on_disconnect = _on_disconnect
        client.on_message = _on_message
        client.reconnect_delay_set(min_delay=2, max_delay=15)

        try:
            client.connect_async(self.settings.wokwi_mqtt_host, self.settings.wokwi_mqtt_port, keepalive=30)
            client.loop_start()
            self._wokwi_client = client
            return AdapterResult(
                ok=True,
                configured=True,
                message=f"Wokwi MQTT subscriber started on {self.settings.wokwi_mqtt_host}:{self.settings.wokwi_mqtt_port}",
            )
        except Exception as exc:
            return AdapterResult(ok=False, configured=True, message=f"Wokwi MQTT start failed: {exc}")

    def stop_wokwi_subscriber(self) -> None:
        if self._wokwi_client is not None:
            try:
                self._wokwi_client.loop_stop()
                self._wokwi_client.disconnect()
            except Exception:
                pass
            self._wokwi_client = None
            self.connected_wokwi = False

    def publish_wokwi_command(self, target: str, action: str) -> AdapterResult:
        if not self._wokwi_client or not self.connected_wokwi:
            return AdapterResult(
                ok=False,
                configured=self.settings.wokwi_mqtt_enabled,
                message="Wokwi MQTT bridge is not connected.",
            )
        payload = json.dumps({"target": target, "action": action})
        info = self._wokwi_client.publish(self.settings.wokwi_command_topic, payload, qos=0, retain=False)
        if info.rc != 0:
            return AdapterResult(ok=False, configured=True, message=f"MQTT publish error rc={info.rc}")
        return AdapterResult(
            ok=True,
            configured=True,
            message=f"Published command to {self.settings.wokwi_command_topic} (awaiting telemetry confirmation).",
        )

    def publish_command(self, topic: str, payload: dict[str, Any]) -> AdapterResult:
        if not self.is_configured():
            return AdapterResult(
                ok=False,
                configured=False,
                message="Production MQTT/TLS broker is not configured. Set MQTT_* vars in backend/.env.",
            )
        try:
            import paho.mqtt.publish as publish  # type: ignore[import-untyped]
            tls_cfg = {"ca_certs": self.settings.mqtt_tls_ca_cert} if self.settings.mqtt_tls_ca_cert else {}
            publish.single(
                topic=topic,
                payload=json.dumps(payload),
                hostname=self.settings.mqtt_broker_host,
                port=self.settings.mqtt_broker_port,
                auth={
                    "username": self.settings.mqtt_username,
                    "password": self.settings.mqtt_password,
                },
                tls=tls_cfg or None,
                qos=1,
                retain=False,
            )
            return AdapterResult(
                ok=True,
                configured=True,
                message="Command published over MQTT/TLS (awaiting device acknowledgement).",
            )
        except Exception as exc:
            return AdapterResult(ok=False, configured=True, message=f"MQTT/TLS publish failed: {exc}")


class GatewayTransportInterface(ABC):
    """Interface for LoRa / LoRaWAN gateway uplink once actual hardware/protocol is specified."""

    @abstractmethod
    def decode_uplink(self, raw_frame: bytes) -> AdapterResult: ...


class PushNotificationAdapter:
    """Firebase Cloud Messaging adapter using backend-only service account credentials.

    Never fabricates delivery or marks a delivered push as read.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._firebase_app: Any = None

    def is_configured(self) -> bool:
        return bool(self.settings.fcm_project_id and self.settings.fcm_service_account_json_path)

    def _ensure_initialized(self) -> Any:
        import firebase_admin  # type: ignore[import-untyped]
        from firebase_admin import credentials  # type: ignore[import-untyped]

        if self._firebase_app is not None:
            return self._firebase_app
        if firebase_admin._apps:
            self._firebase_app = firebase_admin.get_app()
            return self._firebase_app
        cred = credentials.Certificate(self.settings.fcm_service_account_json_path)
        self._firebase_app = firebase_admin.initialize_app(
            cred,
            {"projectId": self.settings.fcm_project_id},
        )
        return self._firebase_app

    def send(self, device_token: str, title: str, body: str, event_id: str) -> AdapterResult:
        if not self.is_configured():
            return AdapterResult(
                ok=False,
                configured=False,
                message="FCM push notifications are not configured. Set FCM_PROJECT_ID and FCM_SERVICE_ACCOUNT_JSON_PATH in backend/.env.",
            )
        try:
            from firebase_admin import messaging  # type: ignore[import-untyped]

            self._ensure_initialized()
            message = messaging.Message(
                notification=messaging.Notification(title=title, body=body),
                data={"event_id": event_id, "source": "aquasmart"},
                token=device_token,
            )
            message_id = messaging.send(message)
            return AdapterResult(
                ok=True,
                configured=True,
                message="Notification handed off to FCM (delivery != farmer read acknowledgement).",
                data={"event_id": event_id, "fcm_message_id": message_id},
            )
        except Exception as exc:
            return AdapterResult(
                ok=False,
                configured=True,
                message=f"FCM send failed: {exc}",
                data={"event_id": event_id},
            )


class TelephonyCallAdapter:
    """Emergency phone call adapter — triggers only after ack timeout, never on push send."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def is_configured(self) -> bool:
        return bool(
            self.settings.telephony_provider
            and self.settings.telephony_account_sid
            and self.settings.telephony_auth_token
        )

    def place_emergency_call(self, phone_number: str, message: str, event_id: str) -> AdapterResult:
        if not self.is_configured():
            return AdapterResult(
                ok=False,
                configured=False,
                message="Telephony provider is not configured. Set TELEPHONY_* vars in backend/.env.",
            )
        return AdapterResult(
            ok=False,
            configured=True,
            message=f"Telephony provider ({self.settings.telephony_provider}) selected; implement provider API client with retry limit {self.settings.emergency_call_max_retries}.",
            data={"event_id": event_id, "ack_timeout_seconds": self.settings.emergency_ack_timeout_seconds},
        )


class WeatherServiceAdapter:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def fetch_forecast(self, lat: float, lon: float) -> AdapterResult:
        if not (self.settings.weather_provider and self.settings.weather_api_key):
            return AdapterResult(
                ok=False,
                configured=False,
                message="Weather service not configured. Set WEATHER_PROVIDER and WEATHER_API_KEY in backend/.env.",
            )
        return AdapterResult(
            ok=False,
            configured=True,
            message="Weather credentials present; connect selected provider HTTP client.",
        )


class AiAssistantAdapter:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def answer_question(self, prompt: str, context: dict[str, Any]) -> AdapterResult:
        if not (self.settings.ai_provider and self.settings.ai_api_key):
            return AdapterResult(
                ok=False,
                configured=False,
                message="External AI API not configured. Frontend falls back to offline rule-based guide.",
            )
        return AdapterResult(
            ok=False,
            configured=True,
            message="AI credentials present; connect selected provider HTTP client.",
        )
