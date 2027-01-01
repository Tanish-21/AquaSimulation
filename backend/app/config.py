from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    log_level: str = "INFO"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    database_url: str = ""

    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440

    # Wokwi public demo MQTT bridge (synthetic data only, disabled unless opted in)
    wokwi_mqtt_enabled: bool = False
    wokwi_mqtt_host: str = "broker.hivemq.com"
    wokwi_mqtt_port: int = 1883
    wokwi_topic_prefix: str = "aquasmart/demo/pond-01"
    wokwi_device_id: str = "sim-pond-01"
    wokwi_farm_id: str = "00000000-0000-0000-0000-000000000001"
    wokwi_pond_id: str = "00000000-0000-0000-0000-000000000101"

    # Production MQTT over TLS
    mqtt_broker_host: str = ""
    mqtt_broker_port: int = 8883
    mqtt_username: str = ""
    mqtt_password: str = ""
    mqtt_tls_ca_cert: str = ""
    mqtt_client_id: str = "aquasmart-backend"

    # Firebase Cloud Messaging (backend-only service account credentials)
    fcm_project_id: str = ""
    fcm_service_account_json_path: str = ""

    telephony_provider: str = ""
    telephony_account_sid: str = ""
    telephony_auth_token: str = ""
    telephony_from_number: str = ""
    emergency_ack_timeout_seconds: int = 60
    emergency_call_max_retries: int = 2

    weather_provider: str = ""
    weather_api_key: str = ""

    ai_provider: str = ""
    ai_api_key: str = ""

    @property
    def wokwi_telemetry_topic(self) -> str:
        return f"{self.wokwi_topic_prefix.rstrip('/')}/telemetry"

    @property
    def wokwi_command_topic(self) -> str:
        return f"{self.wokwi_topic_prefix.rstrip('/')}/commands"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def integration_status(self) -> dict[str, dict[str, object]]:
        return {
            "database": {
                "configured": bool(self.database_url),
                "message": "Configured" if self.database_url else "Set DATABASE_URL in backend/.env",
            },
            "auth": {
                "configured": bool(self.jwt_secret_key),
                "message": "Configured" if self.jwt_secret_key else "Set JWT_SECRET_KEY in backend/.env",
            },
            "wokwi_mqtt_bridge": {
                "configured": bool(self.wokwi_mqtt_enabled and self.wokwi_mqtt_host),
                "message": (
                    f"Enabled ({self.wokwi_telemetry_topic}, synthetic data only)"
                    if (self.wokwi_mqtt_enabled and self.wokwi_mqtt_host)
                    else "Disabled (set WOKWI_MQTT_ENABLED=true in backend/.env)"
                ),
            },
            "mqtt_tls": {
                "configured": bool(self.mqtt_broker_host and self.mqtt_username and self.mqtt_password),
                "message": (
                    "Configured"
                    if (self.mqtt_broker_host and self.mqtt_username and self.mqtt_password)
                    else "Set MQTT_BROKER_HOST, MQTT_USERNAME, MQTT_PASSWORD in backend/.env"
                ),
            },
            "fcm_push": {
                "configured": bool(self.fcm_project_id and self.fcm_service_account_json_path),
                "message": (
                    "Configured"
                    if (self.fcm_project_id and self.fcm_service_account_json_path)
                    else "Firebase Cloud Messaging credentials not configured"
                ),
            },
            "telephony": {
                "configured": bool(self.telephony_provider and self.telephony_account_sid and self.telephony_auth_token),
                "message": (
                    "Configured"
                    if (self.telephony_provider and self.telephony_account_sid and self.telephony_auth_token)
                    else "Telephony provider credentials not configured"
                ),
            },
            "weather": {
                "configured": bool(self.weather_provider and self.weather_api_key),
                "message": (
                    "Configured"
                    if (self.weather_provider and self.weather_api_key)
                    else "Weather service not configured"
                ),
            },
            "ai": {
                "configured": bool(self.ai_provider and self.ai_api_key),
                "message": (
                    "Configured"
                    if (self.ai_provider and self.ai_api_key)
                    else "External AI API not configured"
                ),
            },
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
