'use strict';

const { createLiveSensorValues } = require('./liveSensorValues');

const FIELDS = ['temperature', 'humidity', 'pm25', 'co2', 'smoke'];
const CHANGE_TEXT = {
  temperature: (a, b) => `Nhiệt độ: ${a}°C -> ${b}°C`,
  humidity: (a, b) => `Độ ẩm: ${a}% -> ${b}%`,
  pm25: (a, b) => `PM2.5: ${a} -> ${b} µg/m³`,
  co2: (a, b) => `CO2: ${a} -> ${b} ppm`,
  smoke: (a, b) => `Khói: ${a} -> ${b}`
};

/**
 * Applies one reading to a sensor.
 * - Display: every reading that changes a value is broadcast at once, from memory (live).
 * - Database: written only when a value moved past its threshold, at most once per
 *   minWriteIntervalMs per sensor; a new smoke alarm is written at once.
 * - Notifications: per-sensor cooldown; a new smoke alarm always notifies.
 * Values are stored in sensor.sensors.<field>.value, as db.saveSensor and the viewer expect.
 * With store = false (a second server reading the same devices) readings are only shown live:
 * no database write and no notification, so they are not stored twice.
 * Caches hold only sensors that exist, so memory stays bounded by the sensor list.
 */
function createSensorReadingService({
  getSensors, saveSensor, getThresholds, broadcast, notify,
  live = createLiveSensorValues(), store = true,
  now = Date.now, notifyCooldownMs = 5 * 60 * 1000, minWriteIntervalMs = 2000,
  thresholdsTtlMs = 30 * 1000
}) {
  const lastState = new Map();
  const lastWriteAt = new Map();
  const lastNotifyAt = new Map();
  let thresholdsCache = null;
  let thresholdsAt = 0;

  function forget(sId) {
    lastState.delete(sId);
    lastWriteAt.delete(sId);
    lastNotifyAt.delete(sId);
    live.forget(sId);
  }

  // Thresholds change rarely; read them at most once per thresholdsTtlMs.
  async function readThresholds(t) {
    if (!thresholdsCache || t - thresholdsAt >= thresholdsTtlMs) {
      thresholdsCache = (await getThresholds()) || {};
      thresholdsAt = t;
    }
    return thresholdsCache;
  }

  async function apply(sensorId, values = {}) {
    const sId = Number(sensorId);
    const sensors = await getSensors();
    const sensor = Number.isFinite(sId) ? sensors.find((s) => Number(s.id) === sId) : null;
    if (!sensor) {
      forget(sId);
      return { status: 'not_found' };
    }

    const t = now();
    const liveChanged = live.record(sId, values, t);

    const thresholds = await readThresholds(t);
    const data = sensor.sensors || {};
    let state = lastState.get(sId);
    if (!state) {
      state = {};
      for (const f of FIELDS) state[f] = data[f]?.value ?? null;
      lastState.set(sId, state);
    }

    const updates = {};
    const nextState = {};
    const changes = [];
    let smokeAlarm = false;
    for (const f of FIELDS) {
      if (values[f] === undefined || values[f] === null) continue;
      const val = Number(values[f]);
      if (!Number.isFinite(val)) continue;
      const prev = state[f];
      if (prev === val) continue;
      if (prev !== null && Math.abs(val - prev) < Number(thresholds[f] ?? 0)) continue;
      updates[f] = { ...(data[f] || {}), value: val };
      nextState[f] = val;
      changes.push(CHANGE_TEXT[f](prev, val));
      if (f === 'smoke' && !(Number(prev) > 0) && val > 0) smokeAlarm = true;
    }

    const lastWrite = lastWriteAt.get(sId);
    const throttled = !smokeAlarm && lastWrite !== undefined && t - lastWrite < minWriteIntervalMs;

    if (!store || changes.length === 0 || throttled) {
      // Not stored now, but shown now.
      if (liveChanged) await broadcast(live.overlayAll(sensors));
      const status = !store ? 'live_only' : throttled ? 'throttled' : 'unchanged';
      return { status, live: liveChanged };
    }

    // Write only this sensor, then broadcast the list already in hand (no second read).
    const updated = { ...sensor, lastUpdate: new Date(t).toISOString(), sensors: { ...data, ...updates } };
    await saveSensor(updated);
    Object.assign(state, nextState);
    lastWriteAt.set(sId, t);
    await broadcast(live.overlayAll(sensors.map((s) => (Number(s.id) === sId ? updated : s))));

    const lastNotify = lastNotifyAt.get(sId);
    if (smokeAlarm || lastNotify === undefined || t - lastNotify >= notifyCooldownMs) {
      lastNotifyAt.set(sId, t);
      await notify(sensor, changes, smokeAlarm);
    }
    return { status: 'updated', changes };
  }

  return { apply };
}

module.exports = { createSensorReadingService, FIELDS };
