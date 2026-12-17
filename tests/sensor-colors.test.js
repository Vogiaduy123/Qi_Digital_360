const test = require('node:test');
const assert = require('node:assert/strict');
const SensorColors = require('../public/js/sensor-colors.js');

const { DEFAULT_RULES, normalizeRules, borderFor } = SensorColors;
const rules = () => JSON.parse(JSON.stringify(DEFAULT_RULES));
const data = (extra) => ({ colorRules: rules(), ...extra });

test('no rules or rules turned off: keep the default border', () => {
  assert.equal(borderFor({ temperature: { value: 30 } }), null);
  assert.equal(borderFor({ temperature: { value: 30 }, colorRules: { ...rules(), enabled: false } }), null);
  assert.equal(borderFor(null), null);
});

test('temperature picks the band below each step', () => {
  const c = DEFAULT_RULES.temperature.colors;
  assert.equal(borderFor(data({ temperature: { value: 10 } })).color, c[0]);
  assert.equal(borderFor(data({ temperature: { value: 18 } })).color, c[1]);
  assert.equal(borderFor(data({ temperature: { value: 26.9 } })).color, c[1]);
  assert.equal(borderFor(data({ temperature: { value: 30.2 } })).color, c[2]);
  assert.equal(borderFor(data({ temperature: { value: 35 } })).color, c[3]);
  assert.equal(borderFor(data({ temperature: { value: 40 } })).color, c[4]);
  assert.equal(borderFor(data({ temperature: 30.2 })).color, c[2], 'plain number value');
});

test('smoke alarm wins over temperature and blinks', () => {
  const r = borderFor(data({ temperature: { value: 20 }, smoke: { value: 1 } }));
  assert.deepEqual(r, { color: DEFAULT_RULES.smoke.alarmColor, blink: true, reason: 'smoke' });
});

test('smoke below the alarm level: temperature colour, or the normal colour on a smoke-only sensor', () => {
  assert.equal(borderFor(data({ temperature: { value: 20 }, smoke: { value: 0 } })).reason, 'temperature');
  assert.deepEqual(borderFor(data({ smoke: { value: 0 } })), { color: DEFAULT_RULES.smoke.normalColor, blink: false, reason: 'smoke' });
});

test('blink can be turned off and the alarm level changed', () => {
  const d = data({ smoke: { value: 40 } });
  d.colorRules.smoke.alarmAt = 50;
  assert.equal(borderFor(d).color, DEFAULT_RULES.smoke.normalColor);
  d.smoke.value = 60;
  d.colorRules.smoke.blink = false;
  assert.deepEqual(borderFor(d), { color: DEFAULT_RULES.smoke.alarmColor, blink: false, reason: 'smoke' });
});

test('no readings yet: keep the default border', () => {
  assert.equal(borderFor(data({})), null);
  assert.equal(borderFor(data({ temperature: { value: null } })), null);
});

test('normalizeRules repairs bad input part by part', () => {
  const r = normalizeRules({
    enabled: true,
    temperature: { steps: [30, 20, 'x', 40], colors: ['#000000', 'red', '#111111', '#222222', '#333333'] },
    smoke: { alarmAt: 'abc', alarmColor: '#123456', normalColor: 'nope', blink: false }
  });
  assert.deepEqual(r.temperature, DEFAULT_RULES.temperature, 'steps not ascending -> default band');
  assert.equal(r.smoke.alarmAt, DEFAULT_RULES.smoke.alarmAt);
  assert.equal(r.smoke.alarmColor, '#123456');
  assert.equal(r.smoke.normalColor, DEFAULT_RULES.smoke.normalColor);
  assert.equal(r.smoke.blink, false);
  assert.equal(normalizeRules(undefined), null);
});
