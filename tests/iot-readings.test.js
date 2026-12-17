const test = require('node:test');
const assert = require('node:assert/strict');
const {
  scaleValue, devicePointsToValues, validateConfig, telemetryTopic, statusTopic, createThrottledLogger
} = require('../iot-bridge/readings');

const baseConfig = () => ({
  site: 'test-office',
  mqtt: { url: 'mqtt://127.0.0.1:1883', username: 'bridge', password: 'x' },
  gateway: { host: '192.168.137.200' },
  devices: [{
    name: 'TH', unitId: 1, start: 0, count: 2, sensorId: 1765000000000,
    points: [{ field: 'humidity', offset: 0, scale: 0.1 }, { field: 'temperature', offset: 1, scale: 0.1, signed: true }]
  }]
});

test('scaleValue applies scale and two-complement sign', () => {
  assert.equal(scaleValue(253, { scale: 0.1 }), 25.3);
  assert.equal(scaleValue(65526, { scale: 0.1, signed: true }), -1);
  assert.equal(scaleValue(65526, { scale: 1 }), 65526);
});

test('devicePointsToValues maps registers to fields', () => {
  const device = baseConfig().devices[0];
  assert.deepEqual(devicePointsToValues(device, [621, 253]), { humidity: 62.1, temperature: 25.3 });
});

test('validateConfig fills defaults', () => {
  const cfg = validateConfig(baseConfig());
  assert.equal(cfg.gateway.port, 502);
  assert.equal(cfg.gateway.timeoutMs, 1500);
  assert.equal(cfg.pollIntervalMs, 5000);
  assert.equal(cfg.devices[0].fc, 3);
});

test('validateConfig rejects bad values', () => {
  const bad = (mutate) => { const c = baseConfig(); mutate(c); return () => validateConfig(c); };
  assert.throws(bad((c) => { c.site = 'a/b'; }), /site/);
  assert.throws(bad((c) => { c.devices[0].sensorId = 0; }), /sensorId/);
  assert.throws(bad((c) => { c.devices[0].unitId = 300; }), /unitId/);
  assert.throws(bad((c) => { c.devices[0].points[0].field = 'pressure'; }), /field/);
  assert.throws(bad((c) => { c.devices[0].points[0].offset = 2; }), /offset/);
});

test('topics', () => {
  assert.equal(telemetryTopic('test-office', 42), 'qi/test-office/sensor/42/telemetry');
  assert.equal(statusTopic('test-office'), 'qi/test-office/bridge/status');
});

test('throttled logger prints the same key once per interval', () => {
  let t = 0;
  const lines = [];
  const log = createThrottledLogger({ intervalMs: 60000, log: (m) => lines.push(m), now: () => t });
  log('dev', 'a');
  log('dev', 'b');
  t = 60000;
  log('dev', 'c');
  log('other', 'd');
  assert.deepEqual(lines, ['a', 'c', 'd']);
});
