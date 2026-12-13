import '../../../server/env.js';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { db } from '../../../server/db.js';
import { statements } from '../../../server/statements.js';
import { readWeights } from '../../../server/reads.js';
import { createWeight, updateWeight } from '../../../server/weights.js';

try {
  const account = db.prepare('INSERT INTO users (email, created_at) VALUES (?, ?)')
    .run('rollback@test.local', 0);
  const userId = Number(account.lastInsertRowid);
  const input = { local_date: '2026-10-01', weight_kg: 75.5, note: 'Original' };
  const existing = createWeight(userId, input);

  // Simulate a failure after SQLite accepts the write but before the API can
  // return the saved record. A retry should still see the original history.
  const readBack = mock.method(statements.weights.selectById, 'get', () => undefined);
  const next = { ...input, local_date: '2026-10-02', weight_kg: 74.2 };
  assert.throws(() => createWeight(userId, next), { message: 'insert_failed', status: 500 });
  assert.throws(() => updateWeight(userId, existing.id, next), { message: 'not_found', status: 404 });
  assert.equal(readBack.mock.callCount(), 2);
  assert.deepEqual(readWeights(userId), [existing]);

  readBack.mock.restore();
  const retried = createWeight(userId, next);
  assert.deepEqual(readWeights(userId), [retried, existing]);
} finally {
  mock.restoreAll();
  db.close();
}
