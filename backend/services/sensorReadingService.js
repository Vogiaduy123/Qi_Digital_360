'use strict';

const FIELDS = ['temperature', 'humidity', 'pm25', 'co2', 'smoke'];
const CHANGE_TEXT = {
  temperature: (a, b) => `Nhiệt độ: ${a}°C -> ${b}°C`,
  humidity: (a, b) => `Độ ẩm: ${a}% -> ${b}%`,
  pm25: (a, b) => `PM2.5: ${a} -> ${b} µg/m³`,
  co2: (a, b) => `CO2: ${a} -> ${b} ppm`,
  smoke: (a, b) => `Khói: ${a} -> ${b}`
};

/**
 * Applies one reading to a sensor: threshold filter, per-sensor write throttle,
 * per-sensor notification cooldown (a new smoke alarm always notifies).
 * Values are stored in sensor.sensors.<field>.value, as db.saveSensors and the viewer expect.
 * Caches hold only sensors that exist, so memory stays bounded by the sensor list.
 */
function createSensorReadingService({
  getSensors, saveSensor, getThresholds, broadcast, notify,
  now = Date.now, notifyCooldownMs = 5 * 60 * 1000, minWriteIntervalMs = 2000
}) {
  const lastState = new Map();
  const lastWriteAt = new Map();
  const lastNotifyAt = new Map();

  function forget(sId) {
    lastState.delete(sId);
    lastWriteAt.delete(sId);
    lastNotifyAt.delete(sId);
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
    const lastWrite = lastWriteAt.get(sId);
    if (lastWrite !== undefined && t - lastWrite < minWriteIntervalMs) return { status: 'throttled' };

    const thresholds = (await getThresholds()) || {};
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
    if (changes.length === 0) return { status: 'unchanged' };

    // Write only this sensor, then broadcast the list already in hand (no second read).
    const updated = { ...sensor, lastUpdate: new Date(t).toISOString(), sensors: { ...data, ...updates } };
    await saveSensor(updated);
    Object.assign(state, nextState);
    lastWriteAt.set(sId, t);
    await broadcast(sensors.map((s) => (Number(s.id) === sId ? updated : s)));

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
