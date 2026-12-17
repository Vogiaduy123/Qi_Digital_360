const test = require('node:test');
const assert = require('node:assert/strict');
const { createSensorReadingService } = require('../backend/services/sensorReadingService');

function setup() {
  const state = {
    t: 1_000_000,
    sensors: [{ id: 11, name: 'Phòng A', type: 'sensor', sensors: { temperature: { value: null, min: 18, max: 30 } } }],
    saves: 0,
    broadcasts: 0,
    notes: []
  };
  const svc = createSensorReadingService({
    getSensors: async () => state.sensors,
    saveSensors: async (list) => { state.sensors = list; state.saves++; },
    getThresholds: async () => ({ temperature: 0.5, humidity: 2, pm25: 5, co2: 50, smoke: 1 }),
    broadcast: async () => { state.broadcasts++; },
    notify: async (sensor, changes, smokeAlarm) => { state.notes.push({ changes, smokeAlarm }); },
    now: () => state.t,
    notifyCooldownMs: 300000,
    minWriteIntervalMs: 2000
  });
  return { svc, state };
}

test('unknown sensor is reported, nothing saved', async () => {
  const { svc, state } = setup();
  assert.equal((await svc.apply(999, { temperature: 25 })).status, 'not_found');
  assert.equal(state.saves, 0);
});

test('first reading is written under sensor.sensors and keeps min/max', async () => {
  const { svc, state } = setup();
  const r = await svc.apply(11, { temperature: 25.3, humidity: 62 });
  assert.equal(r.status, 'updated');
  assert.deepEqual(state.sensors[0].sensors.temperature, { value: 25.3, min: 18, max: 30 });
  assert.deepEqual(state.sensors[0].sensors.humidity, { value: 62 });
  assert.equal(state.broadcasts, 1);
  assert.equal(state.notes.length, 1);
});

test('change below threshold is ignored', async () => {
  const { svc, state } = setup();
  await svc.apply(11, { temperature: 25 });
  state.t += 5000;
  assert.equal((await svc.apply(11, { temperature: 25.2 })).status, 'unchanged');
  assert.equal(state.saves, 1);
});

test('non-numeric and unknown fields are ignored', async () => {
  const { svc } = setup();
  assert.equal((await svc.apply(11, { temperature: 'abc', pressure: 3 })).status, 'unchanged');
});

test('writes closer than minWriteIntervalMs are throttled', async () => {
  const { svc, state } = setup();
  await svc.apply(11, { temperature: 25 });
  state.t += 1000;
  assert.equal((await svc.apply(11, { temperature: 30 })).status, 'throttled');
  state.t += 1500;
  assert.equal((await svc.apply(11, { temperature: 30 })).status, 'updated');
});

test('notifications respect the cooldown', async () => {
  const { svc, state } = setup();
  await svc.apply(11, { temperature: 25 });
  state.t += 5000;
  await svc.apply(11, { temperature: 27 });
  assert.equal(state.notes.length, 1);
  state.t += 300000;
  await svc.apply(11, { temperature: 29 });
  assert.equal(state.notes.length, 2);
});

test('smoke 0 -> 1 notifies at once, inside the cooldown', async () => {
  const { svc, state } = setup();
  await svc.apply(11, { smoke: 0, temperature: 25 });
  state.t += 5000;
  await svc.apply(11, { smoke: 1 });
  assert.equal(state.notes.length, 2);
  assert.equal(state.notes[1].smokeAlarm, true);
});
