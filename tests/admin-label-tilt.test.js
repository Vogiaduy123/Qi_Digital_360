const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.LabelTilt = require('../public/js/label-tilt.js');
require('../public/js/admin-label-tilt.js');
const { badge } = globalThis.AdminLabelTilt;

test('badge is empty when the label tilt is automatic', () => {
  assert.equal(badge({ pitch: 60 }), '');
  assert.equal(badge({ pitch: 60, labelTilt: null, labelRotate: null }), '');
  assert.equal(badge(null), '');
});

test('badge shows the clamped manual tilt', () => {
  assert.match(badge({ pitch: 0, labelTilt: 20 }), /↗ 20°/);
  assert.match(badge({ pitch: 0, labelTilt: 80 }), /↗ 50°/);
});

test('badge mentions rotation in its title when set', () => {
  const html = badge({ pitch: 0, labelTilt: 0, labelRotate: -10 });
  assert.match(html, /↗ 0°/);
  assert.match(html, /xoay -10°/);
});
