/*
 * AQUASMART — Wokwi ESP32 Simulation Firmware (Pond 3 — Catla & Shrimp)
 *
 * Uses a separate TOPIC_PREFIX ("aquasmart/demo/thanish-pond-03") and
 * DEVICE_ID ("sim-pond-03") so you can run Pond 3 independently from Pond 1 & 2.
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

const char* WIFI_SSID = "Wokwi-GUEST";
const char* WIFI_PASSWORD = "";

const char* MQTT_HOST = "broker.hivemq.com";
const int MQTT_PORT = 1883;
const char* DEVICE_ID = "sim-pond-03";
const char* TOPIC_PREFIX = "aquasmart/demo/thanish-pond-03";

String telemetryTopic;
String commandTopic;

const int PIN_POT_DO = 34;
const int PIN_POT_TEMP = 35;
const int PIN_POT_PH = 32;
const int PIN_POT_WATER = 33;

const int PIN_LED_AERATOR = 25;
const int PIN_LED_FEEDER = 26;

// Catla & Shrimp pond local safety limit (5.2 mg/L)
const float LOCAL_DO_LOW_LIMIT = 5.2f;

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

bool aeratorOn = false;
bool manualAeratorOverride = false;
bool feederRunning = false;
unsigned long feederUntilMs = 0;
unsigned long lastPublishMs = 0;
unsigned long lastReconnectAttemptMs = 0;

float mapFloat(int raw, float inMin, float inMax, float outMin, float outMax) {
  float norm = (float)(raw - inMin) / (inMax - inMin);
  if (norm < 0.0f) norm = 0.0f;
  if (norm > 1.0f) norm = 1.0f;
  return outMin + norm * (outMax - outMin);
}

void readSimulatedSensors(float &dissolvedOxygen, float &temperature, float &ph, int &waterLevel) {
  dissolvedOxygen = mapFloat(analogRead(PIN_POT_DO), 0, 4095, 1.0f, 12.0f);
  temperature = mapFloat(analogRead(PIN_POT_TEMP), 0, 4095, 18.0f, 38.0f);
  ph = mapFloat(analogRead(PIN_POT_PH), 0, 4095, 5.5f, 9.5f);
  waterLevel = (int)round(mapFloat(analogRead(PIN_POT_WATER), 0, 4095, 0.0f, 100.0f));
}

void applyOutputs() {
  digitalWrite(PIN_LED_AERATOR, aeratorOn ? HIGH : LOW);
  digitalWrite(PIN_LED_FEEDER, feederRunning ? HIGH : LOW);
}

void publishTelemetry(float dissolvedOxygen, float temperature, float ph, int waterLevel) {
  if (!mqtt.connected()) return;

  JsonDocument doc;
  doc["deviceId"] = DEVICE_ID;
  doc["timestamp"] = String("2026-01-01T00:00:00.000Z");
  doc["dissolvedOxygen"] = roundf(dissolvedOxygen * 100.0f) / 100.0f;
  doc["temperature"] = roundf(temperature * 100.0f) / 100.0f;
  doc["ph"] = roundf(ph * 100.0f) / 100.0f;
  doc["waterLevel"] = waterLevel;
  doc["aerator"] = aeratorOn ? "on" : "off";
  doc["feeder"] = feederRunning ? "running" : "idle";
  doc["simulated"] = true;

  char buffer[256];
  size_t len = serializeJson(doc, buffer);
  mqtt.publish(telemetryTopic.c_str(), buffer, false);

  Serial.print("[TX ");
  Serial.print(telemetryTopic);
  Serial.print("] ");
  Serial.write((const uint8_t*)buffer, len);
  Serial.println();
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  if (String(topic) != commandTopic) return;

  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) return;

  const char* target = doc["target"] | "";
  const char* action = doc["action"] | "";

  if (strcmp(target, "aerator") == 0) {
    if (strcmp(action, "on") == 0) {
      manualAeratorOverride = true;
      aeratorOn = true;
    } else if (strcmp(action, "off") == 0) {
      manualAeratorOverride = false;
      aeratorOn = false;
    }
    applyOutputs();
  } else if (strcmp(target, "feeder") == 0 && strcmp(action, "trigger") == 0) {
    feederRunning = true;
    feederUntilMs = millis() + 3500;
    applyOutputs();
  }
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(300);
    attempts++;
  }
}

void reconnectMqtt() {
  if (WiFi.status() != WL_CONNECTED) return;
  String clientId = String("aquasmart-esp32-p3-") + String(random(0xffff), HEX);
  if (mqtt.connect(clientId.c_str())) {
    mqtt.subscribe(commandTopic.c_str());
    Serial.println("[MQTT] Subscribed to " + commandTopic);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED_AERATOR, OUTPUT);
  pinMode(PIN_LED_FEEDER, OUTPUT);
  applyOutputs();

  telemetryTopic = String(TOPIC_PREFIX) + "/telemetry";
  commandTopic = String(TOPIC_PREFIX) + "/commands";

  connectWifi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
}

void loop() {
  unsigned long now = millis();
  float dissolvedOxygen, temperature, ph;
  int waterLevel;
  readSimulatedSensors(dissolvedOxygen, temperature, ph, waterLevel);

  if (dissolvedOxygen < LOCAL_DO_LOW_LIMIT) {
    aeratorOn = true;
  }

  if (feederRunning && now >= feederUntilMs) {
    feederRunning = false;
  }
  applyOutputs();

  if (!mqtt.connected()) {
    if (now - lastReconnectAttemptMs > 4000) {
      lastReconnectAttemptMs = now;
      reconnectMqtt();
    }
  } else {
    mqtt.loop();
  }

  if (now - lastPublishMs >= 3000) {
    lastPublishMs = now;
    publishTelemetry(dissolvedOxygen, temperature, ph, waterLevel);
  }
}
