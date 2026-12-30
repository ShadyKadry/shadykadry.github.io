import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncProblem } from '../js/sync-alert.js';

test('a broken sync is shown at once, a bad connection only after 3 days', () => {
  const now = Date.now();
  const daysAgo = (n) => now - n * 86_400_000;
  assert.match(syncProblem({ status: 401 }, now, now), /token/);
  assert.match(syncProblem({ status: 404 }, now, now), /found/);
  assert.match(syncProblem({ code: 'wrong-passphrase' }, now, now), /passphrase/);
  assert.equal(syncProblem(new TypeError('Failed to fetch'), daysAgo(2), now), null);
  assert.equal(syncProblem({ status: 403 }, daysAgo(2), now), null);
  assert.match(syncProblem(new TypeError('Failed to fetch'), daysAgo(4), now), /4 days/);
  assert.equal(syncProblem(new TypeError('Failed to fetch'), 0, now), null, 'never synced yet: wait');
});
