const test = require('node:test');
const assert = require('node:assert/strict');
const LabelTilt = require('../public/js/label-tilt.js');

test('autoTilt: ceiling / wall / floor by pitch (pitch up = positive)', () => {
  assert.equal(LabelTilt.autoTilt(60), -60);
  assert.equal(LabelTilt.autoTilt(35.01), -60);
  assert.equal(LabelTilt.autoTilt(35), 0);
  assert.equal(LabelTilt.autoTilt(0), 0);
  assert.equal(LabelTilt.autoTilt(-35), 0);
  assert.equal(LabelTilt.autoTilt(-35.01), 60);
  assert.equal(LabelTilt.autoTilt(-80), 60);
});

test('resolve: null/undefined/empty means auto, clamped to readable range', () => {
  assert.deepEqual(LabelTilt.resolve({ pitch: 50 }), { tilt: -50, rotate: 0, auto: true });
  assert.deepEqual(LabelTilt.resolve({ pitch: -50, labelTilt: null, labelRotate: null }), { tilt: 50, rotate: 0, auto: true });
  assert.deepEqual(LabelTilt.resolve({ pitch: 10, labelTilt: '', labelRotate: '' }), { tilt: 0, rotate: 0, auto: true });
});

test('resolve: manual values override auto and are clamped', () => {
  assert.deepEqual(LabelTilt.resolve({ pitch: 60, labelTilt: 20, labelRotate: -10 }), { tilt: 20, rotate: -10, auto: false });
  assert.deepEqual(LabelTilt.resolve({ pitch: 0, labelTilt: 80, labelRotate: 90 }), { tilt: 50, rotate: 45, auto: false });
  assert.deepEqual(LabelTilt.resolve({ pitch: 0, labelTilt: '-70', labelRotate: '-60' }), { tilt: -50, rotate: -45, auto: false });
  assert.deepEqual(LabelTilt.resolve({ pitch: 0, labelTilt: 0 }), { tilt: 0, rotate: 0, auto: false });
});

test('resolve: manual rotate only keeps auto tilt', () => {
  assert.deepEqual(LabelTilt.resolve({ pitch: 60, labelRotate: 15 }), { tilt: -50, rotate: 15, auto: false });
});

test('extraTransforms string', () => {
  assert.equal(LabelTilt.extraTransforms({ tilt: -50, rotate: 10 }), 'rotateX(-50deg) rotateZ(10deg)');
});

test('surfaceName for admin hint', () => {
  assert.equal(LabelTilt.surfaceName(60), 'Trần');
  assert.equal(LabelTilt.surfaceName(0), 'Tường');
  assert.equal(LabelTilt.surfaceName(-60), 'Sàn');
});
