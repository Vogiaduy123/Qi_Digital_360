const test = require('node:test');
const assert = require('node:assert/strict');
const { math } = require('../public/js/admin-viewer.js');

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('toMarzipano: deg Pannellum -> rad Marzipano, pitch inverted', () => {
  const m = math.toMarzipano(90, 30);
  close(m.yaw, Math.PI / 2);
  close(m.pitch, -Math.PI / 6);
});

test('fromMarzipano: inverse of toMarzipano', () => {
  for (const [yaw, pitch] of [[0, 0], [45.5, -20.25], [-179, 89], [120, -60]]) {
    const m = math.toMarzipano(yaw, pitch);
    const p = math.fromMarzipano(m.yaw, m.pitch);
    close(p.yaw, yaw);
    close(p.pitch, pitch);
  }
});

test('fromMarzipano: normalizes yaw to (-180, 180]', () => {
  close(math.fromMarzipano(3 * Math.PI / 2, 0).yaw, -90);
  close(math.fromMarzipano(-3 * Math.PI / 2, 0).yaw, 90);
  close(math.fromMarzipano(Math.PI, 0).yaw, 180);
});

test('hfov <-> vfov by aspect ratio', () => {
  const v = math.hfovToVfov(100, 1440, 900);
  const expected = 2 * Math.atan(Math.tan((100 * Math.PI / 180) / 2) * 900 / 1440);
  close(v, expected);
  close(math.vfovToHfov(v, 1440, 900), 100);
});

test('hfovToVfov: square frame keeps the same angle', () => {
  close(math.hfovToVfov(90, 500, 500), Math.PI / 2);
  close(math.vfovToHfov(Math.PI / 2, 500, 500), 90);
});
