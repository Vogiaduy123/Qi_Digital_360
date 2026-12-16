const test = require('node:test');
const assert = require('node:assert/strict');
const LabelTilt = require('../public/js/label-tilt.js');

const D2R = Math.PI / 180;

test('autoTilt: ceiling / wall / floor by pitch (pitch up = positive)', () => {
  assert.equal(LabelTilt.autoTilt(60), -50);
  assert.equal(LabelTilt.autoTilt(35.01), -50);
  assert.equal(LabelTilt.autoTilt(35), 0);
  assert.equal(LabelTilt.autoTilt(0), 0);
  assert.equal(LabelTilt.autoTilt(-35), 0);
  assert.equal(LabelTilt.autoTilt(-35.01), 50);
  assert.equal(LabelTilt.autoTilt(-80), 50);
});

test('resolve: null/undefined/empty means auto', () => {
  assert.deepEqual(LabelTilt.resolve({ pitch: 50 }), { tilt: -50, rotate: 0, turn: 0, auto: true });
  assert.deepEqual(LabelTilt.resolve({ pitch: -50, labelTilt: null, labelRotate: null, labelTurn: null }),
    { tilt: 50, rotate: 0, turn: 0, auto: true });
  assert.deepEqual(LabelTilt.resolve({ pitch: 10, labelTilt: '', labelRotate: '', labelTurn: '' }),
    { tilt: 0, rotate: 0, turn: 0, auto: true });
});

test('resolve: manual values override auto and are clamped to the custom limits', () => {
  assert.deepEqual(LabelTilt.resolve({ pitch: 60, labelTilt: 20, labelRotate: -10 }), { tilt: 20, rotate: -10, turn: 0, auto: false });
  assert.deepEqual(LabelTilt.resolve({ pitch: 0, labelTilt: 95, labelRotate: 200, labelTurn: 90 }),
    { tilt: 80, rotate: 180, turn: 80, auto: false });
  assert.deepEqual(LabelTilt.resolve({ pitch: 0, labelTilt: '-70', labelRotate: '-120', labelTurn: '-30' }),
    { tilt: -70, rotate: -120, turn: -30, auto: false });
  assert.deepEqual(LabelTilt.resolve({ pitch: 0, labelTilt: 0 }), { tilt: 0, rotate: 0, turn: 0, auto: false });
});

test('resolve: manual rotate or turn only keeps auto tilt', () => {
  assert.deepEqual(LabelTilt.resolve({ pitch: 60, labelRotate: 15 }), { tilt: -50, rotate: 15, turn: 0, auto: false });
  assert.deepEqual(LabelTilt.resolve({ pitch: 60, labelTurn: 25 }), { tilt: -50, rotate: 0, turn: 25, auto: false });
});

test('extraTransforms string: turn, then tilt, then spin', () => {
  assert.equal(LabelTilt.extraTransforms({ tilt: -50, rotate: 10, turn: 20 }), 'rotateY(20deg) rotateX(-50deg) rotateZ(10deg)');
  assert.equal(LabelTilt.extraTransforms({ tilt: -50, rotate: 10 }), 'rotateY(0deg) rotateX(-50deg) rotateZ(10deg)');
});

test('surfaceName for admin hint', () => {
  assert.equal(LabelTilt.surfaceName(60), 'Trần');
  assert.equal(LabelTilt.surfaceName(0), 'Tường');
  assert.equal(LabelTilt.surfaceName(-60), 'Sàn');
});

test('fromNormal: simple surfaces', () => {
  // Facing the camera: no change.
  assert.deepEqual(LabelTilt.fromNormal([0, 0, 1]), { tilt: 0, rotate: 0, turn: 0 });
  // Ceiling seen 60° up: world normal (0,1,0) is (0, cos60, sin60) in the hotspot frame.
  assert.deepEqual(LabelTilt.fromNormal([0, Math.cos(60 * D2R), Math.sin(60 * D2R)]), { tilt: -30, rotate: 0, turn: 0 });
  // Floor seen 60° down.
  assert.deepEqual(LabelTilt.fromNormal([0, -Math.cos(60 * D2R), Math.sin(60 * D2R)]), { tilt: 30, rotate: 0, turn: 0 });
  // Side wall turned 40° to the right.
  assert.deepEqual(LabelTilt.fromNormal([Math.sin(40 * D2R), 0, Math.cos(40 * D2R)]), { tilt: 0, rotate: 0, turn: 40 });
  // A normal pointing away from the camera is flipped to face it.
  assert.deepEqual(LabelTilt.fromNormal([0, 0, -1]), { tilt: 0, rotate: 0, turn: 0 });
  assert.equal(LabelTilt.fromNormal([0, 0, 0]), null);
});

// CSS rotation matrices (x right, y down, z toward the viewer), as Marzipano composes them.
const rx = a => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const ry = a => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const rz = a => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
const mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const col = (M, j) => M.map(r => r[j]);

test('fromNormal: the angles put the label on the surface with the text upright', () => {
  const normals = [[0.3, 0.5, 0.8], [-0.6, 0.2, 0.7], [0.1, -0.9, 0.4], [0.7, -0.3, 0.2], [-0.2, 0.95, 0.1]];
  for (const raw of normals) {
    const l = Math.hypot(...raw);
    const n = raw.map(v => v / l);
    const r = LabelTilt.fromNormal(n);
    const M = mul(mul(ry(r.turn * D2R), rx(r.tilt * D2R)), rz(r.rotate * D2R));
    const z = col(M, 2);
    const y = col(M, 1);
    const x = col(M, 0);
    z.forEach((v, i) => assert.ok(Math.abs(v - n[i]) < 0.01, `normal ${raw}: ${z} vs ${n}`));
    // Text right edge stays horizontal on screen, and text "down" points down on screen.
    assert.ok(Math.abs(x[1]) < 0.01, `right.y should be 0 for ${raw}, got ${x[1]}`);
    assert.ok(y[1] > 0, `down should point down for ${raw}`);
  }
});
