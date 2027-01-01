# AQUASMART — Wokwi ESP32 Simulation Guide

This simulation uses **virtual potentiometers and LEDs** inside Wokwi. It is **not** connected to real pond probes or live farm equipment.

## Wiring & Pin Mapping

| Part | ESP32 Pin | Purpose | Range (Simulated) |
| --- | --- | --- | --- |
| `pot_do` | GPIO34 (ADC1) | Dissolved Oxygen | 1.0 – 12.0 mg/L |
| `pot_temp` | GPIO35 (ADC1) | Water Temperature | 18.0 – 38.0 °C |
| `pot_ph` | GPIO32 (ADC1) | Water pH | 5.5 – 9.5 pH |
| `pot_water` | GPIO33 (ADC1) | Water Level | 0 – 100 % |
| `led_aerator` (+220Ω) | GPIO25 | Aerator state indicator | ON / OFF |
| `led_feeder` (+220Ω) | GPIO26 | Feeder pulse indicator | IDLE / RUNNING (3.5s) |

All potentiometers connect to `3V3` and `GND`. ADC1 pins are used intentionally because ADC2 pins conflict with WiFi on ESP32.

## MQTT Broker & Topics

- **Wokwi ESP32 (TCP):** `broker.hivemq.com:1883`
- **AQUASMART Web App (WebSocket):** `wss://broker.hivemq.com:8884/mqtt`
- **Default telemetry topic:** `aquasmart/demo/pond-01/telemetry`
- **Default command topic:** `aquasmart/demo/pond-01/commands`

> **Security notice:** Public MQTT brokers are **not private** and topics may collide with other learners/demos. Use **synthetic data only**. To isolate your test, change `TOPIC_PREFIX` in `sketch.ino` and in the AQUASMART app's Wokwi settings to a unique value (e.g., `aquasmart/demo/yourname-pond-01`).

## Expected Telemetry JSON

```json
{
  "deviceId": "sim-pond-01",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "dissolvedOxygen": 6.2,
  "temperature": 28.5,
  "ph": 7.6,
  "waterLevel": 75,
  "aerator": "off",
  "feeder": "idle",
  "simulated": true
}
```

The web app strictly rejects retained messages, invalid JSON, out-of-range values, and any message missing `"simulated": true`.

## Commands

```json
{"target":"aerator","action":"on"}
{"target":"aerator","action":"off"}
{"target":"feeder","action":"trigger"}
```

The web app does **not** update equipment state optimistically in Wokwi mode — it waits until telemetry from the ESP32 confirms the change.

## How to Run

1. Open [Wokwi](https://wokwi.com/) and create a new **ESP32** project.
2. Replace `sketch.ino`, `diagram.json`, and `libraries.txt` with the files from this `wokwi/` folder.
3. Click **Start Simulation**.
4. In the AQUASMART web app, open the dashboard → switch data mode to **Wokwi simulation** → click **Connect Wokwi**.
5. Turn the virtual potentiometers to watch readings, charts, animated pond water level/bubbles, and the shrimp call alert react live.
6. Test **local low-oxygen protection** by turning `pot_do` below `4.0 mg/L`: the green Aerator LED turns ON locally inside the ESP32 even without cloud connectivity.
