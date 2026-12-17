const test = require('node:test');
const assert = require('node:assert/strict');
const { createLiveSensorValues } = require('../backend/services/liveSensorValues');

const stored = (lastUpdate) => ({ id: 7, type: 'environment', lastUpdate, sensors: { temperature: { value: 20, min: 18 } } });

test('record reports whether a value changed', () => {
  const live = createLiveSensorValues();
  assert.equal(live.record(7, { temperature: 21 }, 1000), true);
  assert.equal(live.record(7, { temperature: 21 }, 2000), false);
  assert.equal(live.record(7, { temperature: 'x', smoke: null }, 3000), false);
});

test('overlay puts newer live values over the stored ones, keeping other keys', () => {
  const live = createLiveSensorValues();
  live.record(7, { temperature: 21.4, smoke: 0 }, Date.parse('2026-12-17T10:00:05Z'));
  const s = live.overlay(stored('2026-12-17T10:00:00Z'));
  assert.deepEqual(s.sensors.temperature, { value: 21.4, min: 18 });
  assert.deepEqual(s.sensors.smoke, { value: 0 });
  assert.equal(s.lastUpdate, '2026-12-17T10:00:05.000Z');
});

test('overlay leaves a sensor stored after the live reading, cameras and unknown sensors alone', () => {
  const live = createLiveSensorValues();
  live.record(7, { temperature: 21.4 }, Date.parse('2026-12-17T10:00:00Z'));
  const newer = stored('2026-12-17T10:00:09Z');
  assert.equal(live.overlay(newer), newer);
  const cam = { id: 7, type: 'camera', camera: {} };
  assert.equal(live.overlay(cam), cam);
  const other = { id: 8, sensors: {} };
  assert.equal(live.overlay(other), other);
});
