'use strict';

// Keeps the newest maxRows notifications (ids are Date.now() timestamps) and deletes the rest.
async function pruneNotifications(client, maxRows) {
  if (!(maxRows > 0)) return;
  const { data, error } = await client
    .from('notifications')
    .select('id')
    .order('id', { ascending: false })
    .range(maxRows - 1, maxRows - 1);
  if (error) throw error;
  if (!data || data.length === 0) return;
  const { error: delError } = await client.from('notifications').delete().lt('id', data[0].id);
  if (delError) throw delError;
}

module.exports = { pruneNotifications };
