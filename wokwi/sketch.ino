/*
 * AQUASMART — Wokwi ESP32 Simulation Firmware
 *
 * WARNING:
 * - All potentiometer inputs below are SIMULATED virtual hardware inputs.
 *   They are NOT real aquaculture probes.
 * - Uses the public HiveMQ demo broker for SYNTHETIC data only.
 *   Public MQTT topics are not private and may collide with other demos.
 * - Browser app connects via WebSocket: wss://broker.hivemq.com:8884/mqtt
 *   This ESP32 simulator connects via TCP: broker.hivemq.com:1883
 *   (HiveMQ bridges both to the exact same topic namespace).
 *
 * Local safety rule:
 * - Critical low-oxygen aerator activation runs LOCALLY on the ESP32
 *   even if WiFi or MQTT is disconnected.
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// Wokwi built-in virtual WiFi
const char* WIFI_SSID = "Wokwi-GUEST";
const char* WIFI_PASSWORD = "";

// Public demo broker — change TOPIC_PREFIX to avoid collisions with other users
const char* MQTT_HOST = "broker.hivemq.com";
const int MQTT_PORT = 1883;
const char* DEVICE_ID = "sim-pond-01";
const char* TOPIC_PREFIX = "aquasmart/demo/thanish-pond-01";

String telemetryTopic;
String commandTopic;

// ADC1 pins (safe while WiFi is enabled)
const int PIN_POT_DO = 34;     // Simulated dissolved oxygen (1.0 - 12.0 mg/L)
const int PIN_POT_TEMP = 35;   // Simulated temperature (18.0 - 38.0 C)
const int PIN_POT_PH = 32;     // Simulated pH (5.5 - 9.5)
const int PIN_POT_WATER = 33;  // Simulated water level (0 - 100 %)

const char* SIM_NOTE = "Simulated potentiometer inputs only — not real pond sensors";

// Virtual actuator LEDs
const int PIN_LED_AERATOR = 25;
const int PIN_LED_FEEDER = 26;

// Local editable demo safety limit (must be validated for species before real use)
const float LOCAL_DO_LOW_LIMIT = 4.0f;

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
  // Relative uptime ISO-like marker; browser falls back to receive time if not full UTC clock
  doc["timestamp"] = String("2026-01-01T00:00:00.000Z");
  doc["dissolvedOxygen"] = roundf(dissolvedOxygen * 100.0f) / 100.0f;
  doc["temperature"] = roundf(temperature * 100.0f) / 100.0f;
  doc["ph"] = roundf(ph * 100.0f) / 100.0f;
  doc["waterLevel"] = waterLevel;
  doc["aerator"] = aeratorOn ? "on" : "off";
  doc["feeder"] = feederRunning ? "running" : "idle";
  doc["simulated"] = true; // REQUIRED — app rejects messages without simulated:true

  char buffer[256];
  size_t len = serializeJson(doc, buffer);
  // retain MUST be false — app rejects retained messages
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
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.println("[RX] Ignored invalid JSON command");
    return;
  }

  const char* target = doc["target"] | "";
  const char* action = doc["action"] | "";

  if (strcmp(target, "aerator") == 0) {
    if (strcmp(action, "on") == 0) {
      manualAeratorOverride = true;
      aeratorOn = true;
      Serial.println("[CMD] Aerator ON (confirmed via next telemetry)");
    } else if (strcmp(action, "off") == 0) {
      manualAeratorOverride = false;
      aeratorOn = false;
      Serial.println("[CMD] Aerator OFF (local low-DO protection still applies)");
    }
    applyOutputs();
  } else if (strcmp(target, "feeder") == 0 && strcmp(action, "trigger") == 0) {
    feederRunning = true;
    feederUntilMs = millis() + 3500;
    applyOutputs();
    Serial.println("[CMD] Feeder triggered for 3.5s");
  }
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to WiFi");
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(300);
    Serial.print(".");
    attempts++;
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi connected: " + WiFi.localIP().toString());
  } else {
    Serial.println("\nWiFi unavailable — continuing with local safety logic only.");
  }
}

void reconnectMqtt() {
  if (WiFi.status() != WL_CONNECTED) return;
  String clientId = String("aquasmart-esp32-") + String(random(0xffff), HEX);
  if (mqtt.connect(clientId.c_str())) {
    Serial.println("[MQTT] Connected to " + String(MQTT_HOST));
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

  Serial.println("========================================");
  Serial.println("AQUASMART Wokwi ESP32 Simulator");
  Serial.println(SIM_NOTE);
  Serial.println("========================================");

  connectWifi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
}

void loop() {
  unsigned long now = millis();

  float dissolvedOxygen, temperature, ph;
  int waterLevel;
  readSimulatedSensors(dissolvedOxygen, temperature, ph, waterLevel);

  // CRITICAL: Local low-oxygen protection runs regardless of WiFi / MQTT / cloud!
  if (dissolvedOxygen < LOCAL_DO_LOW_LIMIT) {
    if (!aeratorOn) {
      Serial.println("[LOCAL SAFETY] Low DO detected — forcing aerator ON locally!");
    }
    aeratorOn = true;
  } else if (!manualAeratorOverride) {
    // Allow remote OFF once oxygen is safely back above demo limit
  }

  // Stop feeder pulse after 3.5s
  if (feederRunning && now >= feederUntilMs) {
    feederRunning = false;
  }
  applyOutputs();

  // Maintain MQTT connection gracefully
  if (!mqtt.connected()) {
    if (now - lastReconnectAttemptMs > 4000) {
      lastReconnectAttemptMs = now;
      reconnectMqtt();
    }
  } else {
    mqtt.loop();
  }

  // Publish telemetry every 3 seconds (well inside app's 12s stale timeout)
  if (now - lastPublishMs >= 3000) {
    lastPublishMs = now;
    publishTelemetry(dissolvedOxygen, temperature, ph, waterLevel);
  }
}
