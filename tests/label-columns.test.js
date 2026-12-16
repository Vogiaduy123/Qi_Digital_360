const test = require('node:test');
const assert = require('node:assert/strict');
const { labelColumns, writeWithLabelFallback } = require('../backend/services/labelColumns');

test('labelColumns: only sent fields, null/empty means auto', () => {
  assert.deepEqual(labelColumns({}), {});
  assert.deepEqual(labelColumns({ title: 'x' }), {});
  assert.deepEqual(labelColumns({ labelTilt: 20 }), { label_tilt: 20 });
  assert.deepEqual(labelColumns({ labelTilt: null, labelRotate: null }), { label_tilt: null, label_rotate: null });
  assert.deepEqual(labelColumns({ labelTilt: '', labelRotate: '12' }), { label_tilt: null, label_rotate: 12 });
  assert.deepEqual(labelColumns({ labelTilt: 'abc' }), { label_tilt: null });
});

test('writeWithLabelFallback: passes through when columns exist', async () => {
  const calls = [];
  const res = await writeWithLabelFallback(async p => { calls.push(p); return { error: null }; }, { yaw: 1, label_tilt: 5 });
  assert.equal(res.error, null);
  assert.deepEqual(calls, [{ yaw: 1, label_tilt: 5 }]);
});

test('writeWithLabelFallback: retries without label columns when missing', async () => {
  const calls = [];
  const run = async p => {
    calls.push(p);
    return 'label_tilt' in p ? { error: { message: "Could not find the 'label_tilt' column of 'media_hotspots'" } } : { error: null };
  };
  const warn = console.warn; console.warn = () => {};
  try {
    const res = await writeWithLabelFallback(run, { yaw: 1, label_tilt: 5, label_rotate: null });
    assert.equal(res.error, null);
  } finally { console.warn = warn; }
  assert.deepEqual(calls, [{ yaw: 1, label_tilt: 5, label_rotate: null }, { yaw: 1 }]);
});

test('writeWithLabelFallback: other errors are returned, not retried', async () => {
  let n = 0;
  const res = await writeWithLabelFallback(async () => { n++; return { error: { message: 'permission denied' } }; }, { yaw: 1, label_tilt: 5 });
  assert.equal(n, 1);
  assert.equal(res.error.message, 'permission denied');
});

test('labelColumns: label_turn is passed through like the others', () => {
  assert.deepEqual(labelColumns({ labelTurn: 30 }), { label_turn: 30 });
  assert.deepEqual(labelColumns({ labelTurn: '' }), { label_turn: null });
});

test('writeWithLabelFallback: drops label_turn too when the column is missing', async () => {
  const seen = [];
  const run = async p => { seen.push(p); return seen.length === 1 ? { error: { message: 'column "label_turn" does not exist' } } : { error: null }; };
  await writeWithLabelFallback(run, { yaw: 1, label_tilt: 2, label_rotate: 3, label_turn: 4 });
  assert.deepEqual(seen[1], { yaw: 1 });
});
