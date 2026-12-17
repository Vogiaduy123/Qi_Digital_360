const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePayload, parseTopicMap, MAX_PAYLOAD_BYTES } = require('../backend/services/telemetryParser');

const buf = (s) => Buffer.from(s, 'utf8');

test('reads the controller text as it is sent today', () => {
  const r = parsePayload(buf('{"Temp":28.0độ C,"WaterLevel":0,"Smoke":0}'));
  assert.deepEqual(r, { values: { temperature: 28, smoke: 0 } });
});

test('reads standard JSON with full and short names', () => {
  assert.deepEqual(parsePayload(buf('{"temperature":25.3,"humidity":62.1,"smoke":1}')).values, { temperature: 25.3, humidity: 62.1, smoke: 1 });
  assert.deepEqual(parsePayload(buf('{"TEMP":-3.5,"Hum":40,"PM2_5":12,"CO2":450}')).values, { temperature: -3.5, humidity: 40, pm25: 12, co2: 450 });
});

test('accepts numeric strings, skips other values', () => {
  assert.deepEqual(parsePayload(buf('{"temp":"27.5","hum":"n/a","smoke":true}')).values, { temperature: 27.5 });
});

test('rejects oversize, garbage and payloads with no known field', () => {
  assert.equal(parsePayload(Buffer.alloc(MAX_PAYLOAD_BYTES + 1, 32)).error, 'size');
  assert.equal(parsePayload(buf('hello')).error, 'format');
  assert.equal(parsePayload(buf('{"WaterLevel":3}')).error, 'empty');
  assert.equal(parsePayload(buf('[1,2]')).error, 'format');
});

test('parseTopicMap reads topic=sensorId pairs and reports bad entries', () => {
  const { map, invalid } = parseTopicMap(' mqttsub=1765000000000 , site/a=12,bad, x=abc ,=5');
  assert.deepEqual([...map], [['mqttsub', 1765000000000], ['site/a', 12]]);
  assert.deepEqual(invalid, ['bad', 'x=abc', '=5']);
});

test('parseTopicMap rejects MQTT wildcards', () => {
  const { map, invalid } = parseTopicMap('a/+/b=1,c/#=2');
  assert.equal(map.size, 0);
  assert.deepEqual(invalid, ['a/+/b=1', 'c/#=2']);
});

test('parseTopicMap of empty input is empty', () => {
  assert.equal(parseTopicMap('').map.size, 0);
  assert.equal(parseTopicMap(undefined).map.size, 0);
});
