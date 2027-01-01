import mqtt from 'mqtt';

export const DEFAULT_WOKWI_CONFIG = {
  brokerUrl: 'wss://broker.hivemq.com:8884/mqtt',
  topicPrefix: 'aquasmart/demo/thanish-pond-01',
};

export function getWokwiTopics(topicPrefix) {
  const clean = (topicPrefix || DEFAULT_WOKWI_CONFIG.topicPrefix).replace(/\/+$/, '');
  return {
    telemetryTopic: `${clean}/telemetry`,
    commandTopic: `${clean}/commands`,
  };
}

/**
 * Validates incoming MQTT telemetry strictly per AQUASMART truth rules:
 * - Rejects retained messages
 * - Rejects invalid JSON
 * - Rejects messages missing `simulated: true`
 * - Rejects out-of-range / NaN sensor values
 */
export function parseAndValidateWokwiTelemetry(raw, retain) {
  if (retain) {
    return { ok: false, reason: 'Retained message ignored' };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'Invalid JSON payload' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, reason: 'Payload must be a JSON object' };
  }

  if (parsed.simulated !== true) {
    return { ok: false, reason: 'Rejected: simulated must be true on Wokwi topic' };
  }

  if (typeof parsed.deviceId !== 'string' || parsed.deviceId.trim().length === 0) {
    return { ok: false, reason: 'Missing deviceId' };
  }

  const dissolvedOxygen = Number(parsed.dissolvedOxygen);
  const temperature = Number(parsed.temperature);
  const ph = Number(parsed.ph);
  const waterLevel = Number(parsed.waterLevel);

  if (!Number.isFinite(dissolvedOxygen) || dissolvedOxygen < 0 || dissolvedOxygen > 25) {
    return { ok: false, reason: 'Invalid dissolvedOxygen value' };
  }
  if (!Number.isFinite(temperature) || temperature < -5 || temperature > 55) {
    return { ok: false, reason: 'Invalid temperature value' };
  }
  if (!Number.isFinite(ph) || ph < 0 || ph > 14) {
    return { ok: false, reason: 'Invalid pH value' };
  }
  if (!Number.isFinite(waterLevel) || waterLevel < 0 || waterLevel > 100) {
    return { ok: false, reason: 'Invalid waterLevel value' };
  }

  const aerator =
    parsed.aerator === 'on' ? 'on' : parsed.aerator === 'off' ? 'off' : null;
  const feeder =
    parsed.feeder === 'running' ? 'running' : parsed.feeder === 'idle' ? 'idle' : null;

  if (!aerator || !feeder) {
    return { ok: false, reason: 'Invalid aerator/feeder state' };
  }

  const timestamp =
    typeof parsed.timestamp === 'string' && !Number.isNaN(Date.parse(parsed.timestamp))
      ? parsed.timestamp
      : new Date().toISOString();

  return {
    ok: true,
    data: {
      deviceId: parsed.deviceId.trim(),
      timestamp,
      dissolvedOxygen,
      temperature,
      ph,
      waterLevel,
      aerator,
      feeder,
      simulated: true,
    },
  };
}

export class WokwiMqttService {
  constructor() {
    this.client = null;
    this.currentConfig = null;
  }

  connect(config, callbacks) {
    this.disconnect();
    const { telemetryTopic, commandTopic } = getWokwiTopics(config.topicPrefix);
    this.currentConfig = {
      brokerUrl: config.brokerUrl,
      telemetryTopic,
      commandTopic,
    };

    callbacks.onStatus('connecting');
    const clientId = `aquasmart-web-${Math.random().toString(16).slice(2, 10)}`;

    try {
      const client = mqtt.connect(config.brokerUrl, {
        clientId,
        clean: true,
        connectTimeout: 8000,
        reconnectPeriod: 4000,
      });

      this.client = client;

      client.on('connect', () => {
        callbacks.onStatus('connected');
        client.subscribe(telemetryTopic, { qos: 0 }, (err) => {
          if (err) {
            callbacks.onIgnoredMessage(`Subscribe failed: ${err.message}`);
          }
        });
      });

      client.on('reconnect', () => callbacks.onStatus('connecting'));
      client.on('offline', () => callbacks.onStatus('disconnected'));
      client.on('close', () => callbacks.onStatus('disconnected'));
      client.on('error', () => callbacks.onStatus('disconnected'));

      client.on('message', (topic, message, packet) => {
        if (topic !== telemetryTopic) return;
        const result = parseAndValidateWokwiTelemetry(
          message.toString('utf8'),
          Boolean(packet?.retain)
        );
        if (!result.ok) {
          callbacks.onIgnoredMessage(result.reason);
          return;
        }
        callbacks.onTelemetry(result.data);
      });
    } catch {
      callbacks.onStatus('disconnected');
    }
  }

  publishCommand(payload) {
    if (!this.client || !this.client.connected || !this.currentConfig) {
      return false;
    }
    const msg = JSON.stringify({
      target: payload.target,
      action: payload.action,
    });
    this.client.publish(this.currentConfig.commandTopic, msg, { qos: 0, retain: false });
    return true;
  }

  disconnect() {
    if (this.client) {
      try {
        this.client.end(true);
      } catch {
        // Ignore cleanup errors
      }
      this.client = null;
    }
    this.currentConfig = null;
  }
}
