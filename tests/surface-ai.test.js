const test = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../public/js/surface-ai.js');

const D2R = Math.PI / 180;

test('basis + dirToEquirect: the crop centre is the hotspot position', () => {
  for (const [yaw, pitch] of [[0, 0], [75.8, 35.94], [-120, -40], [179, 10]]) {
    const B = AI.basis(yaw, pitch);
    // centre ray (0,0,-1) in the hotspot frame
    const e = AI.dirToEquirect(-B[0][2], -B[1][2], -B[2][2]);
    assert.ok(Math.abs((e.u - 0.5) * 360 - yaw) < 1e-6, `yaw ${yaw}`);
    assert.ok(Math.abs((0.5 - e.v) * 180 - pitch) < 1e-6, `pitch ${pitch}`);
  }
});

test('basis: crop right and down match the screen when looking at the hotspot', () => {
  const B = AI.basis(30, 0);
  const right = AI.dirToEquirect(B[0][0] * 0.1 - B[0][2], B[1][0] * 0.1 - B[1][2], B[2][0] * 0.1 - B[2][2]);
  const down = AI.dirToEquirect(B[0][1] * 0.1 - B[0][2], B[1][1] * 0.1 - B[1][2], B[2][1] * 0.1 - B[2][2]);
  assert.ok((right.u - 0.5) * 360 > 30, 'right of the hotspot has a larger yaw');
  assert.ok((0.5 - down.v) * 180 < 0, 'below the hotspot has a lower pitch');
});

test('sampleCrop: a uniform panorama gives a uniform crop', () => {
  const W = 64, H = 32;
  const data = new Uint8ClampedArray(W * H * 4).fill(200);
  const crop = AI.sampleCrop({ data, width: W, height: H }, 10, 20, 16, 60);
  assert.equal(crop.length, 16 * 16 * 4);
  assert.ok(crop.every((v, i) => (i % 4 === 3 ? v === 255 : v === 200)));
});

// A Metric3D-style normal map (camera axes: z forward) filled with one normal.
function normalMap(nCam, H, W) {
  const out = new Float32Array(3 * H * W);
  for (let i = 0; i < H * W; i++) { out[i] = nCam[0]; out[H * W + i] = nCam[1]; out[2 * H * W + i] = nCam[2]; }
  return out;
}

test('meanNormal: converts camera axes to the hotspot frame and faces the camera', () => {
  const m = AI.meanNormal(normalMap([0, -0.6, -0.8], 20, 20), null, 20, 20);
  assert.deepEqual(m.normal.map(v => +v.toFixed(3)), [0, -0.6, 0.8]);
  assert.ok(Math.abs(m.consistency - 1) < 1e-9);
});

test('meanNormal: mixed normals lower the consistency', () => {
  const H = 20, W = 20;
  const map = normalMap([0, 0, -1], H, W);
  for (let i = 0; i < H * W; i += 2) { map[i] = 1; map[2 * H * W + i] = 0; } // half point sideways
  const m = AI.meanNormal(map, null, H, W, 0.5);
  assert.ok(m.consistency < 0.85, `consistency ${m.consistency}`);
});

const near = (a, b, tol = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < tol);

test('snapToBuilding: a nearly flat street becomes an exact floor', () => {
  // Looking 50° down; the street normal is world up. Model said 12° off.
  const B = AI.basis(0, -50);
  const up = [0, -1, 0];
  const exact = [0, 1, 2].map(i => B[0][i] * up[0] + B[1][i] * up[1] + B[2][i] * up[2]);
  const off = [exact[0] + 0.1, exact[1] + 0.15, exact[2] - 0.05];
  const r = AI.snapToBuilding(off.map(v => v / Math.hypot(...off)), 0, -50);
  assert.equal(r.kind, 'floor');
  assert.ok(near(r.normal, exact), `${r.normal} vs ${exact}`);
});

test('snapToBuilding: walls keep their direction, lose the lean', () => {
  // Level view, wall turned 30° right, model adds a 10° lean.
  const lean = 10 * D2R, turn = 30 * D2R;
  const n = [Math.sin(turn) * Math.cos(lean), -Math.sin(lean), Math.cos(turn) * Math.cos(lean)];
  const r = AI.snapToBuilding(n, 0, 0);
  assert.equal(r.kind, 'wall');
  assert.ok(near(r.normal, [Math.sin(turn), 0, Math.cos(turn)]));
});

test('snapToBuilding: a ceiling seen from below and a 45° ramp', () => {
  const B = AI.basis(10, 60);
  const down = [0, 1, 0];
  const n = [0, 1, 2].map(i => B[0][i] * down[0] + B[1][i] * down[1] + B[2][i] * down[2]);
  assert.equal(AI.snapToBuilding(n, 10, 60).kind, 'ceiling');
  const ramp = [0, -Math.SQRT1_2, Math.SQRT1_2]; // level view, 45° slope
  const r = AI.snapToBuilding(ramp, 0, 0);
  assert.equal(r.kind, 'slanted');
  assert.ok(near(r.normal, ramp));
});
