import '../../../server/env.js';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { db } from '../../../server/db.js';
import { statements } from '../../../server/statements.js';
import { initializeGoalHistory, saveGoals, localDateInTimeZone } from '../../../server/goals.js';

let now = Date.parse('2024-03-30T23:30:00Z');
Date.now = () => now;
try {
  const user = Number(db.prepare('INSERT INTO users (email,created_at) VALUES (?,?)')
    .run('clock@test.local', now).lastInsertRowid);
  assert.equal(localDateInTimeZone('Europe/Amsterdam'), '2024-03-31');
  assert.equal(localDateInTimeZone('America/Los_Angeles'), '2024-03-30');
  const baseline = initializeGoalHistory(user, 'Europe/Amsterdam');
  const first = baseline.goal_history[0];
  assert.ok(first);
  assert.equal(first.effective_date, '2024-03-31');
  const original = first.goals;
  const history = mock.method(statements.goalHistory.all, 'all');
  const latest = mock.method(statements.goalHistory.latest, 'get');
  const writes = mock.method(statements.goalHistory.upsert, 'run');
  assert.deepEqual(initializeGoalHistory(user, 'Europe/Amsterdam'), baseline);
  now = Date.parse('2024-04-01T12:00:00Z');
  assert.deepEqual(saveGoals(user, original, 'Europe/Amsterdam'), {
    ...baseline, effective_date: '2024-04-01',
  });
  assert.equal(history.mock.callCount(), 2, 'one history read for each unchanged snapshot');
  assert.equal(latest.mock.callCount(), 0, 'full history already includes the latest goals');
  assert.equal(writes.mock.callCount(), 0);
  const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const saved = saveGoals(user, zero, 'Europe/Amsterdam');
  assert.deepEqual(saved.goal_history, [
    { effective_date: '2024-03-31', goals: original },
    { effective_date: '2024-04-01', goals: zero },
  ]);
  now = Date.parse('2024-04-01T23:30:00Z');
  saveGoals(user, original, 'Europe/Amsterdam');
  assert.throws(() => saveGoals(user, zero, 'America/Los_Angeles'), { message: 'goal_date_before_latest' });
  assert.throws(() => saveGoals(user, original, 'America/Los_Angeles'), { message: 'goal_date_before_latest' });
} finally {
  mock.restoreAll();
  db.close();
}
process.stdout.write('goal-clock-ok');
