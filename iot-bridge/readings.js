'use strict';

// Kept in step with backend/services/sensorReadingService.js (FIELDS); the bridge ships alone to customer sites.
const ALLOWED_FIELDS = ['temperature', 'humidity', 'pm25', 'co2', 'smoke'];

function scaleValue(raw, { scale = 1, signed = false, decimals = 2 } = {}) {
  const v = signed && raw > 0x7fff ? raw - 0x10000 : raw;
  const f = 10 ** decimals;
  return Math.round(v * scale * f) / f;
}

function devicePointsToValues(device, registers) {
  const out = {};
  for (const p of device.points) {
    const raw = registers[p.offset];
    if (raw !== undefined) out[p.field] = scaleValue(raw, p);
  }
  return out;
}

function fail(msg) {
  throw new Error(`config: ${msg}`);
}

function validateConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') fail('must be an object');
  if (!/^[A-Za-z0-9_-]+$/.test(cfg.site || '')) fail('site must be letters, digits, - or _');
  if (!cfg.mqtt || !cfg.mqtt.url) fail('mqtt.url is required');
  if (!cfg.gateway || !cfg.gateway.host) fail('gateway.host is required');
  if (!Array.isArray(cfg.devices) || cfg.devices.length === 0) fail('devices must be a non-empty array');

  const devices = cfg.devices.map((d, i) => {
    const where = `devices[${i}]`;
    if (!(Number.isInteger(d.sensorId) && d.sensorId > 0)) fail(`${where}.sensorId must be a positive integer`);
    if (!(Number.isInteger(d.unitId) && d.unitId >= 1 && d.unitId <= 247)) fail(`${where}.unitId must be 1..247`);
    const fc = d.fc ?? 3;
    if (fc !== 3 && fc !== 4) fail(`${where}.fc must be 3 or 4`);
    if (!(Number.isInteger(d.start) && d.start >= 0 && d.start <= 0xffff)) fail(`${where}.start must be 0..65535`);
    if (!(Number.isInteger(d.count) && d.count >= 1 && d.count <= 125)) fail(`${where}.count must be 1..125`);
    if (!Array.isArray(d.points) || d.points.length === 0) fail(`${where}.points must be a non-empty array`);
    d.points.forEach((p, j) => {
      if (!ALLOWED_FIELDS.includes(p.field)) fail(`${where}.points[${j}].field must be one of ${ALLOWED_FIELDS.join(', ')}`);
      if (!(Number.isInteger(p.offset) && p.offset >= 0 && p.offset < d.count)) fail(`${where}.points[${j}].offset must be 0..count-1`);
    });
    return { name: d.name || `unit ${d.unitId}`, ...d, fc };
  });

  return {
    ...cfg,
    gateway: { port: 502, timeoutMs: 1500, ...cfg.gateway },
    pollIntervalMs: cfg.pollIntervalMs ?? 5000,
    devices
  };
}

const telemetryTopic = (site, sensorId) => `qi/${site}/sensor/${sensorId}/telemetry`;
const statusTopic = (site) => `qi/${site}/bridge/status`;

// Same key logs at most once per interval; keys are a fixed set (device names, 'mqtt', 'gateway').
function createThrottledLogger({ intervalMs = 60000, log = console.warn, now = Date.now } = {}) {
  const last = new Map();
  return (key, message) => {
    const t = now();
    const prev = last.get(key);
    if (prev !== undefined && t - prev < intervalMs) return;
    last.set(key, t);
    log(message);
  };
}

module.exports = {
  ALLOWED_FIELDS, scaleValue, devicePointsToValues, validateConfig, telemetryTopic, statusTopic, createThrottledLogger
};
