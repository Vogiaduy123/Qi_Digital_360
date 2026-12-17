'use strict';

// Latest reading of each sensor, kept in memory. Database writes are throttled, so these
// values are newer than the stored ones; every sensor list the server hands out
// (GET /api/sensors, SSE) is overlaid with them, so clients see readings as they arrive.
// Holds one entry per sensor that has sent a reading, so memory stays bounded.

const FIELDS = ['temperature', 'humidity', 'pm25', 'co2', 'smoke'];

function createLiveSensorValues() {
  const live = new Map(); // sensorId -> { values: { field: number }, at: ms }

  // Records the numeric fields of a reading. Returns true when a value differs from the last one.
  function record(sensorId, values, at) {
    const id = Number(sensorId);
    const entry = live.get(id) || { values: {}, at: 0 };
    let changed = false;
    for (const f of FIELDS) {
      const raw = values ? values[f] : undefined;
      if (raw === undefined || raw === null || raw === '') continue;
      const val = Number(raw);
      if (!Number.isFinite(val)) continue;
      if (entry.values[f] !== val) changed = true;
      entry.values[f] = val;
    }
    entry.at = at;
    live.set(id, entry);
    return changed;
  }

  // The sensor with its live values, when they are newer than its stored lastUpdate.
  function overlay(sensor) {
    const entry = sensor && live.get(Number(sensor.id));
    if (!entry || sensor.type === 'camera') return sensor;
    const stored = Date.parse(sensor.lastUpdate || '') || 0;
    if (entry.at <= stored) return sensor;
    const data = { ...(sensor.sensors || {}) };
    for (const [f, val] of Object.entries(entry.values)) data[f] = { ...(data[f] || {}), value: val };
    return { ...sensor, lastUpdate: new Date(entry.at).toISOString(), sensors: data };
  }

  function overlayAll(list) {
    return Array.isArray(list) ? list.map(overlay) : list;
  }

  function forget(sensorId) {
    live.delete(Number(sensorId));
  }

  return { record, overlay, overlayAll, forget };
}

module.exports = createLiveSensorValues();
module.exports.createLiveSensorValues = createLiveSensorValues;
