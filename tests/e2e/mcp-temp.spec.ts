import { expect } from '@playwright/test';
import Database from 'better-sqlite3';
import type {
  EntryWithMacros, McpDayResult, McpEntriesCreateResult, McpMealsResult, McpProductCreateResult,
  McpProductSearchResult, McpWeekResult, Product,
} from '../../shared/types';
import { call, createMcpTest, mcpEntry, reject, rest, storedRecords } from './mcp-helpers';
import { E2E_DATABASE_PATH } from './test-config';

const test = createMcpTest({ emailPrefix: 'mcp-temp', scope: 'kcal:read kcal:write' });
test.use({ storageState: { cookies: [], origins: [] } });

const WHEN = { local_date: '2024-04-07', local_time: '13:45' };
const NUTRITION = { kcal: 200, protein: 8, carbs: 24, fat: 4 };
const SOUP = { name: 'Soup of the day', unit: 'ml', per100: NUTRITION };

test('[J-535] mixed MCP meals log distinct temporary foods in order and keep them outside product discovery', async ({ mcp, request, account }) => {
  const soup = { ...SOUP, name: `Soup of the day ${account.user.id}`, barcode: `temp-${account.user.id}` };
  const { product: bread } = await call<McpProductCreateResult>(mcp, 'create_product', {
    name: `Bread ${account.user.id}`, unit: 'g', per100: NUTRITION,
  });
  const meal = await call<McpEntriesCreateResult>(mcp, 'create_entries', {
    ...WHEN, group_name: 'Lunch', entries: [
      { temp_product: { ...soup, high_quality_protein: true }, amount: 12.5 },
      { product_id: bread.id, amount: 50 }, { temp_product: soup, amount: 37.5 },
    ],
  });
  expect(meal.user_id).toBe(account.user.id);
  expect(meal.group).toEqual({ id: expect.any(Number), name: 'Lunch', local_date: WHEN.local_date });
  expect(meal.entries.map(({ product, amount }) => [product, amount])).toEqual([
    [{ ...soup, id: expect.any(Number), is_temp: true, brand: null, high_quality_protein: true }, 12.5],
    [bread, 50],
    [{ ...soup, id: expect.any(Number), is_temp: true, brand: null, high_quality_protein: false }, 37.5],
  ]);
  expect(new Set(meal.entries.map((entry) => entry.product.id)).size).toBe(3);
  for (const entry of meal.entries) {
    expect(entry).toMatchObject({ ...WHEN, group: { id: meal.group!.id, name: 'Lunch' } });
  }
  expect(meal.totals).toEqual(NUTRITION);
  const day = await call<McpDayResult>(mcp, 'get_day', { date: WHEN.local_date });
  expect(day).toMatchObject({ entries: meal.entries, totals: NUTRITION });
  const range = await call<McpMealsResult>(mcp, 'get_meals', { start_date: WHEN.local_date, end_date: WHEN.local_date });
  expect(range.days[WHEN.local_date]).toMatchObject({ entries: meal.entries, totals: NUTRITION });
  expect((await call<McpWeekResult>(mcp, 'get_week', { date: WHEN.local_date })).totals).toEqual(NUTRITION);
  const appDay = await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${WHEN.local_date}`);
  expect(appDay.map(mcpEntry)).toEqual(meal.entries);
  for (const args of [{}, { sort: 'recent' }]) {
    expect((await call<McpProductSearchResult>(mcp, 'search_products', args)).products).toEqual([bread]);
  }
  expect(await call<McpProductSearchResult>(mcp, 'search_products', { barcode: soup.barcode }))
    .toEqual({ user_id: account.user.id, products: [], template: null, next_offset: null });
  expect(await rest<Product[]>(request, account.token, 'get', `/products/search?global=1&q=${encodeURIComponent(soup.name)}`))
    .toEqual([]);
  const tempId = meal.entries[0]!.product.id;
  await reject(mcp, 'create_entries', { ...WHEN, entries: [{ product_id: tempId, amount: 20 }] }, 'product_not_loggable');
  await reject(mcp, 'update_entry', { entry_id: meal.entries[1]!.id, product_id: tempId, amount: 20 }, 'product_not_loggable');

  const db = new Database(E2E_DATABASE_PATH, { readonly: true });
  try {
    const count = db.prepare('SELECT count(*) AS n FROM products WHERE created_by = ?');
    expect(count.get(account.user.id)).toEqual({ n: 3 });
    const existingFood = await call<McpEntriesCreateResult>(mcp, 'create_entries', {
      ...WHEN, entries: [{ product_id: bread.id, amount: 30 }],
    });
    expect(existingFood.entries[0]!.product).toEqual(bread);
    expect(count.get(account.user.id)).toEqual({ n: 3 });
  } finally { db.close(); }
});

test('[J-536] invalid temporary batches roll back all rows and the same key can log fifty temporary foods', async ({ mcp, page, account }) => {
  const { product: saved } = await call<McpProductCreateResult>(mcp, 'create_product', SOUP);
  await page.close();
  const before = storedRecords();
  const base = { ...WHEN, idempotency_key: `temp-rollback:${account.user.id}`, group_name: 'Lunch' };
  const item = { temp_product: SOUP, amount: 50 };
  for (const invalid of [
    { amount: 50 }, { ...item, product_id: saved.id }, { ...item, amount: 0 },
    { ...item, temp_product: { ...SOUP, is_temp: false } }, { ...item, temp_product: { ...SOUP, name: ' ' } },
    { ...item, temp_product: { ...SOUP, high_quality_protein: 1 } },
    { ...item, temp_product: { ...SOUP, per100: { ...NUTRITION, fat: -1 } } },
    { ...item, temp_product: { ...SOUP, per100: { kcal: 100 } } },
  ]) {
    await reject(mcp, 'create_entries', { ...base, entries: [item, invalid] });
  }
  await reject(mcp, 'create_entries', {
    ...base, entries: [item, { product_id: Number.MAX_SAFE_INTEGER, amount: 50 }],
  }, 'product_not_found');
  await reject(mcp, 'create_entries', { ...base, entries: Array.from({ length: 51 }, () => item) });
  expect(storedRecords()).toEqual(before);
  const result = await call<McpEntriesCreateResult>(mcp, 'create_entries', { ...base, entries: Array.from({ length: 50 }, () => item) });
  expect(result.entries).toHaveLength(50);
  expect(new Set(result.entries.map((entry) => entry.product.id)).size).toBe(50);
  expect(result.entries.every((entry) => entry.product.is_temp)).toBe(true);
  expect(result.totals).toEqual({ kcal: 5000, protein: 200, carbs: 600, fat: 100 });
  expect(result.receipt.replayed).toBe(false);
});

test('[J-537] normalized temporary batches replay original snapshots and changed inputs conflict', async ({ mcp, page, account }) => {
  const input = { ...WHEN, idempotency_key: `temp-replay:${account.user.id}`, entries: [
    { temp_product: { ...SOUP, name: '  SOUP  OF THE DAY ', brand: '  cafe\u0301  BISTRO  ', barcode: ' 123 ', high_quality_protein: true }, amount: 50 },
    { temp_product: SOUP, amount: 25 },
  ] };
  const result = await call<McpEntriesCreateResult>(mcp, 'create_entries', input);
  expect(result.receipt.replayed).toBe(false);
  expect(result.entries[0]!.product).toMatchObject({ name: SOUP.name, brand: 'Café Bistro', barcode: '123', is_temp: true, high_quality_protein: true });
  expect(result.entries[1]!.product).toMatchObject({ name: SOUP.name, brand: null, barcode: null, is_temp: true, high_quality_protein: false });
  const canonical = [
    { temp_product: { ...SOUP, brand: 'Café Bistro', barcode: '123', high_quality_protein: true }, amount: 50 },
    { temp_product: { ...SOUP, brand: null, barcode: null, high_quality_protein: false }, amount: 25 },
  ] as const;
  await call(mcp, 'update_product', { product_id: result.entries[0]!.product.id, per100: { kcal: 0 }, high_quality_protein: false });
  await call(mcp, 'delete_product', { product_id: result.entries[1]!.product.id });
  await page.close();
  const before = storedRecords();
  expect(await call<McpEntriesCreateResult>(mcp, 'create_entries', { ...input, entries: canonical }))
    .toEqual({ ...result, receipt: { ...result.receipt, replayed: true } });
  await reject(mcp, 'create_entries', { ...input, entries: [...canonical].reverse() }, 'idempotency_key_conflict');
  await reject(mcp, 'create_entries', { ...input, entries: [
    { ...canonical[0], temp_product: { ...canonical[0].temp_product, unit: 'g' } }, canonical[1],
  ] }, 'idempotency_key_conflict');
  await reject(mcp, 'create_entries', { ...input, entries: [
    { ...canonical[0], temp_product: { ...canonical[0].temp_product, high_quality_protein: false } }, canonical[1],
  ] }, 'idempotency_key_conflict');
  expect(storedRecords()).toEqual(before);
});
