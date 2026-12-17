// SensorColors: shared by the viewer (window.SensorColors) and admin (classic script).
// Border colour of an environment sensor icon from its live readings and the colour rules
// an admin set on that sensor (sensor.sensors.colorRules). No rules: the icon keeps its
// default border.
(function (root) {
  'use strict';

  const DEFAULT_RULES = {
    enabled: true,
    temperature: {
      // colors[i] applies below steps[i]; the last colour applies from the last step up.
      steps: [18, 27, 32, 40],
      colors: ['#3b82f6', '#22c55e', '#eab308', '#f97316', '#ef4444']
    },
    smoke: { alarmAt: 1, alarmColor: '#ff1744', normalColor: '#22c55e', blink: true }
  };

  const HEX = /^#[0-9a-fA-F]{6}$/;
  const isHex = (c) => typeof c === 'string' && HEX.test(c);
  const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function normalizeTemperature(t) {
    const d = DEFAULT_RULES.temperature;
    if (!t || !Array.isArray(t.steps) || !Array.isArray(t.colors)) return clone(d);
    const steps = t.steps.map(Number);
    const ok = steps.length === d.steps.length
      && steps.every(isNum)
      && steps.every((s, i) => i === 0 || s > steps[i - 1])
      && t.colors.length === d.colors.length
      && t.colors.every(isHex);
    return ok ? { steps, colors: t.colors.slice() } : clone(d);
  }

  function normalizeSmoke(s) {
    const d = DEFAULT_RULES.smoke;
    s = s || {};
    const alarmAt = Number(s.alarmAt);
    return {
      alarmAt: s.alarmAt !== '' && s.alarmAt != null && isNum(alarmAt) ? alarmAt : d.alarmAt,
      alarmColor: isHex(s.alarmColor) ? s.alarmColor : d.alarmColor,
      normalColor: isHex(s.normalColor) ? s.normalColor : d.normalColor,
      blink: typeof s.blink === 'boolean' ? s.blink : d.blink
    };
  }

  // Valid rules, each part repaired to its default when it is malformed; null when absent or off.
  function normalizeRules(raw) {
    if (!raw || typeof raw !== 'object' || raw.enabled === false) return null;
    return { enabled: true, temperature: normalizeTemperature(raw.temperature), smoke: normalizeSmoke(raw.smoke) };
  }

  // Reading as a number, from { value } or a plain number; null when missing.
  function readingOf(v) {
    const n = v && typeof v === 'object' ? v.value : v;
    if (n === null || n === undefined || n === '') return null;
    const num = Number(n);
    return Number.isFinite(num) ? num : null;
  }

  // sensorData is sensor.sensors. Returns { color, blink, reason } or null for the default border.
  // A smoke alarm wins over temperature.
  function borderFor(sensorData) {
    if (!sensorData) return null;
    const rules = normalizeRules(sensorData.colorRules);
    if (!rules) return null;

    const smoke = readingOf(sensorData.smoke);
    if (smoke !== null && smoke >= rules.smoke.alarmAt) {
      return { color: rules.smoke.alarmColor, blink: rules.smoke.blink, reason: 'smoke' };
    }
    const temp = readingOf(sensorData.temperature);
    if (temp !== null) {
      const { steps, colors } = rules.temperature;
      let i = 0;
      while (i < steps.length && temp >= steps[i]) i++;
      return { color: colors[i], blink: false, reason: 'temperature' };
    }
    if (smoke !== null) return { color: rules.smoke.normalColor, blink: false, reason: 'smoke' };
    return null;
  }

  const api = { DEFAULT_RULES, normalizeRules, readingOf, borderFor };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SensorColors = api;
})(typeof window !== 'undefined' ? window : this);
