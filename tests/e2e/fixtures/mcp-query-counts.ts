import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type {} from '../../../server/auth.js';
import { db } from '../../../server/db.js';
import { createServer } from '../../../server/mcp/server.js';
import { readDayEntries } from '../../../server/reads.js';
import { statements } from '../../../server/statements.js';
import { createEntry, createEntryGroup, createProduct } from '../../../server/writes.js';
import { MAX_ENTRY_GROUP_MEMBERS } from '../../../shared/constraints.js';
import { datesFromStart } from '../../../shared/dates.js';
import type { McpDayResult, McpMealsResult, McpUngroupResult } from '../../../shared/types.js';

assert.equal(process.env.DATABASE_PATH, ':memory:');
db.prepare('INSERT INTO users (id, email, created_at) VALUES (1, ?, 0), (2, ?, 0)').run('one@test.local', 'two@test.local');
const food = { name: 'Portioned food', brand: null, barcode: null, unit: 'g' as const,
  per100: { kcal: 50, protein: 4, carbs: 1.5, fat: 2 }, is_temp: false };
const saved = createProduct(1, food);
const temp = createProduct(1, { ...food, name: 'Temporary drink', unit: 'ml', is_temp: true });
const client = new Client({ name: 'query-counts', version: '1' });
const server = createServer(1, ['kcal:read', 'kcal:write']);

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const result = await client.callTool({ name, arguments: args });
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  return result.structuredContent as T;
}

async function mealCounts() {
  const leap = '2024-02-29';
  const portion = { product_id: saved.id, local_date: leap, local_time: '20:00', amount: 23.5 };
  const first = createEntry(1, portion);
  createEntry(1, { ...portion, local_date: '2024-03-02' });
  const second = createEntry(1, { ...portion, local_time: '07:00', product_id: temp.id });
  createEntryGroup(1, 'Leap day', [second.id, first.id]);
  createEntry(2, { ...portion, product_id: createProduct(2, food).id });
  statements.entries.insert.run(1, saved.id, 50, '2024-02-30', '12:00', 0);
  db.prepare('INSERT INTO goal_history VALUES (1, ?, 1600, 80, 165, 40, 0)').run(leap);

  const counts = [];
  for (const dates of [[leap], datesFromStart('2024-02-01', 31)]) {
    const days: McpMealsResult['days'] = {};
    for (const date of dates) {
      const { entries, totals, daily_goals } = await call<McpDayResult>('get_day', { date });
      days[date] = { entries, totals, daily_goals };
    }
    const start_date = dates[0]!;
    const end_date = dates.at(-1)!;
    const rangeRead = mock.method(statements.entries.selectForRange, 'iterate');
    const dayRead = mock.method(statements.entries.selectForDay, 'all');
    const historyRead = mock.method(statements.goalHistory.all, 'all');
    const result = await call<McpMealsResult>('get_meals', { start_date, end_date });
    assert.deepEqual(result, { user_id: 1, start_date, end_date, days });
    assert.deepEqual(Object.keys(result.days), dates);
    counts.push({ range: rangeRead.mock.callCount(), day: dayRead.mock.callCount(), history: historyRead.mock.callCount() });
    mock.restoreAll();
  }
  return counts;
}

async function ungroupCounts() {
  const counts = [];
  for (const size of [2, MAX_ENTRY_GROUP_MEMBERS]) {
    const date = size === 2 ? '2024-02-29' : '2024-03-01';
    const portion = { product_id: saved.id, local_date: date, local_time: '12:00', amount: 25 };
    const unrelated = createEntry(1, portion);
    const ids = Array.from({ length: size }, (_, i) =>
      createEntry(1, { ...portion, product_id: i === 0 ? temp.id : saved.id }).id);
    const groupId = createEntryGroup(1, 'Group', [...ids].reverse()).group.id;
    // Legacy portions and app-only checkmarks must survive the FK update.
    db.prepare('UPDATE entries SET tagged = 1, amount = 0.5 WHERE user_id = ? AND id = ?').run(1, ids[0]!);
    const before = readDayEntries(1, date);
    const children = before.filter((entry) => entry.group !== null);
    const groupRead = mock.method(statements.entryGroups.selectById, 'get');
    const childrenRead = mock.method(statements.entries.selectForGroup, 'all');
    const individualRead = mock.method(statements.entries.selectById, 'get');
    const deletion = mock.method(statements.entryGroups.delete, 'run');
    const result = await call<McpUngroupResult>('ungroup_entries', { group_id: groupId });
    counts.push({ group: groupRead.mock.callCount(), children: childrenRead.mock.callCount(),
      individual: individualRead.mock.callCount(), deletion: deletion.mock.callCount() });
    mock.restoreAll();
    assert.deepEqual(result, { user_id: 1, ok: true, group_id: groupId,
      entries: children.map(({ tagged: _tagged, ...entry }) => ({ ...entry, group: null })) });
    assert.deepEqual(readDayEntries(1, date), [unrelated, ...children.map((entry) => ({ ...entry, group: null }))]);
    assert.equal(statements.entryGroups.selectById.get(1, groupId), undefined);
  }
  return counts;
}

const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
try {
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const scenario = process.env.MCP_QUERY_SCENARIO;
  assert.ok(scenario === 'meals' || scenario === 'ungroup');
  process.stdout.write(JSON.stringify(scenario === 'meals' ? await mealCounts() : await ungroupCounts()));
} finally {
  mock.restoreAll();
  await client.close();
  await server.close();
  db.close();
}
