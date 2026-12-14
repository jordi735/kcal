import { localDate } from './helpers';
import { withTestDb } from './test-db';
import { expect } from '@playwright/test';
import { productFields } from '../../server/mcp/schemas';
import type {
  EntryWithMacros, McpDayResult, McpEntriesCreateResult, McpMealsResult,
  McpProductCreateResult, McpSummaryResult, McpWeekResult, Product,
} from '../../shared/types';
import contracts from './fixtures/quality-backend-contracts.json' with { type: 'json' };
import legacyEntry from './fixtures/quality-legacy-entry-receipt.json' with { type: 'json' };
import { call, createMcpTest, reject, rest } from './mcp-helpers';
import { runServerFixture } from './server-fixture';

const test = createMcpTest({ emailPrefix: 'quality-backend', scope: 'kcal:read kcal:write' });
test.use({ storageState: { cookies: [], origins: [] } });

const NUTRITION = { kcal: 50, protein: 10, carbs: 20, fat: 5 };
const ZERO = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
const APPLIED_AT = Date.parse('2024-02-29T12:00:00.000Z');

// Captured from the real MCP creation path at 20defe4, before the cleanup.
// These fixed hashes protect compatibility with receipts written by that build.
const PRODUCT_BASELINES = [
  {
    key: 'quality-defaults',
    input: { name: 'Food', unit: 'g', per100: NUTRITION },
    normalized: { name: 'Food', brand: null, barcode: null },
    hash: '935fde704b43700d3e52d337483f3196a523b0ac85fb1228d750916cfa6a49d7',
  },
  {
    key: 'quality-text',
    input: { name: '  RECEIPT   FOOD ', brand: '  aCME  ', barcode: ' 00123 ', unit: 'g', per100: NUTRITION },
    normalized: { name: 'Receipt food', brand: 'Acme', barcode: '00123' },
    hash: '4ccb11a52fad51cb1778634b4fa36f685885fc431147649cdbca0f71b3e5693e',
  },
  {
    key: 'quality-unicode',
    input: { name: 'ßoup', brand: 'ﬃrm', unit: 'g', per100: NUTRITION },
    normalized: { name: 'Ssoup', brand: 'Ffirm', barcode: null },
    hash: 'd9c2d5afd73a6be5df69fefca3e3d53e56856c3246fadaf29f649ca5d8c682d4',
  },
] as const;

test('[J-430] ordinary half-calorie portions agree across REST MCP and the displayed consumed total', async ({ page, request, account, mcp }) => {
  const date = await localDate(page);
  const product = (await call<McpProductCreateResult>(mcp, 'create_product', {
    name: 'Half-calorie boundary', unit: 'g', per100: NUTRITION,
  })).product;
  await rest<EntryWithMacros>(request, account.token, 'post', '/entries', {
    product_id: product.id, amount: 29, local_date: date, local_time: '12:00',
  });
  const rows = await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${date}`);
  const day = await call<McpDayResult>(mcp, 'get_day', { date });
  const range = { start_date: date, end_date: date };
  const meals = await call<McpMealsResult>(mcp, 'get_meals', range);
  const week = await call<McpWeekResult>(mcp, 'get_week', { date });
  const summary = await call<McpSummaryResult>(mcp, 'get_summary', range);
  expect.soft(rows[0]!.macros.kcal, 'REST entry arithmetic').toBe(14.5);
  expect.soft(day.totals.kcal, 'MCP day arithmetic').toBe(14.5);
  expect.soft(meals.days[date]!.totals.kcal, 'MCP meals arithmetic').toBe(14.5);
  expect.soft(week.days[date]!.totals.kcal, 'MCP week arithmetic').toBe(14.5);
  expect.soft(summary.totals.kcal, 'MCP summary arithmetic').toBe(14.5);
  await page.goto('/');
  await expect(page.locator('[class*="consumedValue"]')).toHaveText('15 kcal');
});

test('[J-431] multiple fractional portions are summed before rounding for display', async ({ page, request, account, mcp }) => {
  const date = await localDate(page);
  const product = (await call<McpProductCreateResult>(mcp, 'create_product', {
    name: 'Fractional calorie portions', unit: 'g', per100: NUTRITION,
  })).product;
  const batch = await call<McpEntriesCreateResult>(mcp, 'create_entries', {
    entries: Array.from({ length: 3 }, () => ({ product_id: product.id, amount: 1 })),
    local_date: date, local_time: '12:00',
  });
  expect(batch.entries.map((entry) => entry.macros.kcal)).toEqual([0.5, 0.5, 0.5]);
  expect(batch.totals.kcal).toBe(1.5);
  const rows = await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${date}`);
  expect(rows.reduce((sum, row) => sum + row.macros.kcal, 0)).toBe(1.5);
  expect((await call<McpDayResult>(mcp, 'get_day', { date })).totals.kcal).toBe(1.5);
  expect((await call<McpWeekResult>(mcp, 'get_week', { date })).days[date]!.totals.kcal).toBe(1.5);
  await page.goto('/');
  await expect(page.locator('[class*="consumedValue"]')).toHaveText('2 kcal');
});

test('[J-590] batch, day, preview and SQLite totals agree at a fractional rounding boundary', async ({ mcp, page }) => {
  const date = await localDate(page);
  const { product } = await call<McpProductCreateResult>(mcp, 'create_product', {
    name: 'Fractional portions', unit: 'g', per100: { ...NUTRITION, kcal: 73, protein: 73 },
    high_quality_protein: true,
  });
  const batch = await call<McpEntriesCreateResult>(mcp, 'create_entries', {
    entries: [10, 120, 20].map(amount => ({ product_id: product.id, amount })),
    local_date: date, local_time: '12:00',
  });
  const range = { start_date: date, end_date: date };
  const day = await call<McpDayResult>(mcp, 'get_day', { date });
  const meals = await call<McpMealsResult>(mcp, 'get_meals', range);
  const week = await call<McpWeekResult>(mcp, 'get_week', { date });
  const summary = await call<McpSummaryResult>(mcp, 'get_summary', range);
  expect(batch.entries.map(entry => entry.macros.kcal)).toEqual([7.3, 87.6, 14.6]);
  for (const totals of [batch.totals, day.totals, meals.days[date]?.totals, week.days[date]?.totals, summary.totals]) {
    expect.soft(totals).toMatchObject({ kcal: 109.5, protein: 109.5 });
  }
  await page.goto('/');
  await expect(page.locator('.food-row')).toHaveCount(3);
  const consumed = page.getByText('Consumed', { exact: true }).locator('..');
  await expect.soft(consumed).toContainText('110 kcal');
  const protein = page.getByRole('button', { name: 'High-quality protein' });
  await protein.tap();
  await expect.soft(protein).toHaveAccessibleDescription(/High-quality protein, 110 grams/);
  await page.locator('.food-row').last().getByRole('button', { name: /Fractional portions/ }).tap();
  await expect(page.getByRole('group', { name: 'Daily totals' })).toContainText('110/ 2400');
});

test('[J-591] same-time portions prefill the most recently inserted distinct amounts', async ({ request, account, mcp }) => {
  const { product } = await call<McpProductCreateResult>(mcp, 'create_product', {
    name: 'Recent batch', unit: 'g', per100: NUTRITION,
  });
  await call<McpEntriesCreateResult>(mcp, 'create_entries', {
    entries: [150, 75, 125, 50, 100, 75, 10].map(amount => ({ product_id: product.id, amount })),
    local_date: '2026-03-12', local_time: '12:00',
  });
  withTestDb(db => db.prepare('UPDATE entries SET created_at = 100 WHERE user_id = ? AND product_id = ?')
    .run(account.user.id, product.id));
  const result = await rest<{ amounts: number[] }>(request, account.token, 'get', `/entries/recent-amounts?product_id=${product.id}`);
  expect(result.amounts).toEqual([10, 75, 100, 50, 125]);
});

test('[J-432] product creation keeps pre-cleanup normalized fingerprints and equivalent retries', async ({ account, mcp }) => {
  for (const baseline of PRODUCT_BASELINES) {
    const created = await call<McpProductCreateResult>(mcp, 'create_product', {
      ...baseline.input, idempotency_key: baseline.key,
    });
    expect(created.product).toMatchObject({ ...baseline.normalized, high_quality_protein: false });
    const receipt = withTestDb((db) => db.prepare(`SELECT request_hash FROM mcp_creation_receipts
      WHERE user_id = ? AND idempotency_key = ?`).get(account.user.id, baseline.key)) as { request_hash: string };
    expect(receipt.request_hash).toBe(baseline.hash);
    expect(await call<McpProductCreateResult>(mcp, 'create_product', {
      ...baseline.input, ...baseline.normalized, high_quality_protein: false, idempotency_key: baseline.key,
    })).toEqual({ ...created, receipt: { ...created.receipt, replayed: true } });
    await reject(mcp, 'create_product', {
      ...baseline.input, high_quality_protein: true, idempotency_key: baseline.key,
    }, 'idempotency_key_conflict');
  }
});

test('[J-555] a barcode over the storage limit consumes no key and a corrected retry succeeds', async ({ account, mcp }) => {
  const product = { name: 'Unicode barcode', unit: 'g', per100: NUTRITION, idempotency_key: 'barcode-boundary' };
  // Each symbol uses two UTF-16 code units. The longer value fits the MCP
  // schema's code point limit but exceeds the raw field's storage limit.
  const boundary = '🫛'.repeat(32);
  await reject(mcp, 'create_product', { ...product, barcode: boundary + ' ' }, 'invalid_product');
  const saved = await call<McpProductCreateResult>(mcp, 'create_product', { ...product, barcode: boundary });
  expect(saved.receipt.replayed).toBe(false);
  expect(saved.product.barcode).toBe(boundary);
  const rows = withTestDb(db => db.prepare('SELECT id FROM products WHERE created_by = ?').all(account.user.id));
  expect(rows).toEqual([{ id: saved.product.id }]);
});

test('[J-433] receipts from the pre-cleanup fingerprint format replay without recreating deleted foods', async ({ request, account, mcp }) => {
  for (const [index, baseline] of PRODUCT_BASELINES.entries()) {
    const original = {
      user_id: account.user.id,
      product: { id: 1_000_000 + index, ...baseline.normalized, unit: 'g', per100: NUTRITION, is_temp: false },
      receipt: { idempotency_key: baseline.key, applied_at: new Date(APPLIED_AT).toISOString(), replayed: false },
    };
    withTestDb((db) => db.prepare(`INSERT INTO mcp_creation_receipts
      (user_id, idempotency_key, tool_name, request_hash, result_json, applied_at, schema_version)
      VALUES (?, ?, 'create_product', ?, ?, ?, 4)`)
      .run(account.user.id, baseline.key, baseline.hash, JSON.stringify(original), APPLIED_AT));
    expect(await call<McpProductCreateResult>(mcp, 'create_product', {
      ...baseline.input, idempotency_key: baseline.key,
    })).toEqual({
      ...original,
      product: { ...original.product, high_quality_protein: false },
      receipt: { ...original.receipt, replayed: true },
    });
  }
  expect(await rest<Product[]>(request, account.token, 'get', '/products/all')).toEqual([]);
});

test('[J-434] product and summary cleanup preserves MCP discovery and public input output contracts', async ({ mcp }) => {
  const { tools } = await mcp.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual(contracts.tool_names);
  const affected = new Set(contracts.contracts.map((tool) => tool.name));
  // Apply the approved schema descriptions and protein fields to the historical contracts.
  const expected = structuredClone(contracts.contracts);
  for (const tool of expected) {
    const input = tool.inputSchema.properties;
    const output = tool.outputSchema.properties;
    if (tool.name === 'get_summary') {
      input.start_date!.description = 'First local calendar date to include (YYYY-MM-DD).';
      input.end_date!.description = 'Last local calendar date to include (YYYY-MM-DD). It can equal start_date or be up to 365 calendar days later.';
      continue;
    }

    if (tool.name === 'create_product') {
      input.idempotency_key!.description = 'Generate a fresh key for each new creation in this KCAL account, across all create tools. A UUID is recommended. When retrying the same create request, use the same tool with the original key and arguments.';
      output.receipt!.properties.idempotency_key.description = 'The idempotency_key supplied with the original successful create request. A replay returns the same key.';
    }

    const product = output.product!;
    const proteinDescription = tool.name === 'create_product'
      ? 'If true, all logged protein from this food counts toward the high-quality protein subtotal. Defaults to false.'
      : 'If true, all logged protein from this food counts toward the high-quality protein subtotal. If false, the subtotal excludes this food’s protein. Omit to keep the current classification.';
    Object.assign(input, { high_quality_protein: { type: 'boolean', description: proteinDescription } });
    Object.assign(product.properties, { high_quality_protein: { type: 'boolean' } });
    product.required.push('high_quality_protein');
  }
  expect(tools.filter((tool) => affected.has(tool.name)).map((tool) => ({
    name: tool.name, inputSchema: tool.inputSchema, outputSchema: tool.outputSchema, annotations: tool.annotations,
  })).sort((a, b) => a.name.localeCompare(b.name))).toEqual(expected);
});

test('[J-435] summary characterization covers unknown and zero goals missing logs legacy dates and weights', async ({ page, request, account, mcp }) => {
  const food = (await call<McpProductCreateResult>(mcp, 'create_product', {
    name: 'Summary characterization', unit: 'g', per100: { kcal: 100, protein: 10, carbs: 20, fat: 5 },
  })).product;
  const water = (await call<McpProductCreateResult>(mcp, 'create_product', {
    name: 'Summary water', unit: 'ml', per100: ZERO,
  })).product;
  for (const [date, productId, amount] of [
    ['2024-02-28', food.id, 100], ['2024-02-29', water.id, 100],
    ['2024-03-02', food.id, 150], ['2024-03-03', food.id, 50],
  ] as const) {
    await rest(request, account.token, 'post', '/entries', {
      product_id: productId, amount, local_date: date, local_time: '12:00',
    });
  }
  for (const [local_date, weight_kg] of [['2024-02-28', 80], ['2024-03-03', 79.5]] as const) {
    await rest(request, account.token, 'post', '/weights', { local_date, weight_kg, note: null });
  }
  await page.close();
  const firstGoals = { kcal: 2000, protein: 100, carbs: 200, fat: 60 };
  const laterGoals = { kcal: 3000, protein: 150, carbs: 300, fat: 90 };
  withTestDb((db) => {
    db.prepare('DELETE FROM goal_history WHERE user_id = ?').run(account.user.id);
    const insert = db.prepare('INSERT INTO goal_history VALUES (?, ?, ?, ?, ?, ?, 0)');
    for (const [date, goals] of [['2024-02-29', firstGoals], ['2024-03-02', laterGoals], ['2024-03-03', ZERO]] as const) {
      insert.run(account.user.id, date, goals.kcal, goals.protein, goals.carbs, goals.fat);
    }
    // Existing impossible dates remain readable elsewhere but must not count
    // toward a valid calendar summary. New writes cannot create these rows.
    db.prepare(`INSERT INTO entries (user_id, product_id, amount, local_date, local_time, created_at)
      VALUES (?, ?, 100, '2024-02-30', '12:00', 0)`).run(account.user.id, food.id);
    db.prepare(`INSERT INTO weights (user_id, local_date, weight_kg, note, created_at)
      VALUES (?, '2024-02-30', 95, NULL, 0)`).run(account.user.id);
  });
  expect(await call<McpSummaryResult>(mcp, 'get_summary', { start_date: '2024-02-28', end_date: '2024-03-03' })).toEqual({
    user_id: account.user.id, start_date: '2024-02-28', end_date: '2024-03-03',
    days_total: 5, days_logged: 4, days_without_entries: 1,
    totals: { kcal: 300, protein: 30, carbs: 60, fat: 15 },
    average_on_logged_days: { kcal: 75, protein: 7.5, carbs: 15, fat: 3.75 },
    weight: {
      weighin_count: 2, first: { local_date: '2024-02-28', weight_kg: 80 },
      last: { local_date: '2024-03-03', weight_kg: 79.5 }, change_kg: -0.5,
    },
    goal_periods: [
      { start_date: '2024-02-28', end_date: '2024-02-28', daily_goals: null },
      { start_date: '2024-02-29', end_date: '2024-03-01', daily_goals: firstGoals },
      { start_date: '2024-03-02', end_date: '2024-03-02', daily_goals: laterGoals },
      { start_date: '2024-03-03', end_date: '2024-03-03', daily_goals: ZERO },
    ],
    goal_comparison: {
      days_compared: 3, logged_totals: { kcal: 200, protein: 20, carbs: 40, fat: 10 },
      goal_totals: { kcal: 5000, protein: 250, carbs: 500, fat: 150 },
    },
  });
});

test('[J-436] pre-cleanup entry receipts retain their original arithmetic after the food and logs are gone', async ({ account, mcp }) => {
  const original = { ...legacyEntry.result, user_id: account.user.id };
  withTestDb((db) => db.prepare(`INSERT INTO mcp_creation_receipts
    (user_id, idempotency_key, tool_name, request_hash, result_json, applied_at, schema_version)
    VALUES (?, ?, 'create_entries', ?, ?, ?, ?)`)
    .run(account.user.id, legacyEntry.input.idempotency_key, legacyEntry.receipt.request_hash,
      JSON.stringify(original), legacyEntry.receipt.applied_at, legacyEntry.receipt.schema_version));
  expect(await call<McpEntriesCreateResult>(mcp, 'create_entries', {
    ...legacyEntry.input,
    entries: legacyEntry.input.entries.map(({ grams, ...entry }) => ({ ...entry, amount: grams })),
  })).toEqual({
    ...original,
    entries: original.entries.map(({ grams, ...entry }) => ({
      ...entry, amount: grams, product: { ...entry.product, high_quality_protein: false },
    })),
    receipt: { ...original.receipt, replayed: true },
  });
  expect(original.totals.kcal).toBe(14.499999999999998);
  expect(withTestDb((db) => db.prepare('SELECT COUNT(*) AS count FROM entries WHERE user_id = ?')
    .get(account.user.id))).toEqual({ count: 0 });
  expect(withTestDb((db) => db.prepare('SELECT COUNT(*) AS count FROM products WHERE created_by = ?')
    .get(account.user.id))).toEqual({ count: 0 });
});

test('[J-437] summary reads aggregate totals goal history and weights once each', () => {
  const result = runServerFixture(new URL('./fixtures/quality-summary-query-count.ts', import.meta.url), ':memory:', {
    PORT: '3999', TEST_MODE: 'false', PUBLIC_ORIGIN: 'https://kcal.example.test',
  });
  expect(result.status, result.stderr || result.stdout).toBe(0);
  // Before query reuse, this same public call executed 3 aggregate + 2 history
  // queries. The budget ensures comparisons reuse the data behind the summary.
  expect(JSON.parse(result.stdout)).toEqual({ aggregate: 1, history: 1, weights: 1 });
});

function queryCounts(scenario: 'meals' | 'ungroup'): unknown {
  const child = runServerFixture(new URL('./fixtures/mcp-query-counts.ts', import.meta.url), ':memory:', {
    MCP_QUERY_SCENARIO: scenario,
  });
  expect(child.status, child.stderr || child.stdout).toBe(0);
  return JSON.parse(child.stdout);
}

test('[J-538] meal ranges read joined entries and goal history once for one or thirty-one days', () => {
  const perRange = { range: 1, day: 0, history: 1 };
  expect(queryCounts('meals')).toEqual([perRange, perRange]);
});

test('[J-539] ungrouping reads the group once and every child together for small and large groups', () => {
  const perGroup = { group: 1, children: 1, individual: 0, deletion: 1 };
  expect(queryCounts('ungroup')).toEqual([perGroup, perGroup]);
});

test('[J-438] product schema reports raw and normalized length failures without duplicate misleading issues', () => {
  for (const [schema, limit] of [[productFields.name, 200], [productFields.brand, 120]] as const) {
    const rawOversize = schema.safeParse(`     ${'a'.repeat(limit)}`);
    expect(rawOversize.success).toBe(false);
    expect(rawOversize.error?.issues.map((issue) => issue.code)).toEqual(['too_big']);

    const normalizedOversize = schema.safeParse(`ß${'a'.repeat(limit - 1)}`);
    expect(normalizedOversize.success).toBe(false);
    expect(normalizedOversize.error?.issues.map((issue) => issue.code)).toEqual(['custom']);

    const bothOversize = schema.safeParse('a'.repeat(limit + 1));
    expect(bothOversize.success).toBe(false);
    expect(bothOversize.error?.issues.map((issue) => issue.code)).toEqual(['too_big', 'custom']);
  }
});
