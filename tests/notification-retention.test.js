const test = require('node:test');
const assert = require('node:assert/strict');
const { pruneNotifications } = require('../backend/services/notificationRetention');

function fakeClient(idsNewestFirst) {
  const deleted = [];
  return {
    deleted,
    from(table) {
      assert.equal(table, 'notifications');
      return {
        select() { return this; },
        order(col, opts) { assert.equal(col, 'id'); assert.equal(opts.ascending, false); return this; },
        range(from, to) {
          return Promise.resolve({ data: idsNewestFirst.slice(from, to + 1).map((id) => ({ id })), error: null });
        },
        delete() {
          return { lt: (col, val) => { deleted.push([col, val]); return Promise.resolve({ error: null }); } };
        }
      };
    }
  };
}

test('deletes rows older than the newest maxRows', async () => {
  const client = fakeClient([50, 40, 30, 20, 10]);
  await pruneNotifications(client, 3);
  assert.deepEqual(client.deleted, [['id', 30]]);
});

test('does nothing while under the limit', async () => {
  const client = fakeClient([50, 40]);
  await pruneNotifications(client, 3);
  assert.deepEqual(client.deleted, []);
});

test('maxRows 0 turns pruning off', async () => {
  const client = fakeClient([50, 40, 30]);
  await pruneNotifications(client, 0);
  assert.deepEqual(client.deleted, []);
});
