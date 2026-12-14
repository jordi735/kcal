import { E2E_DATABASE_PATH } from './test-config';
import { expect } from '@playwright/test';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import Database from 'better-sqlite3';
import type {
  EntryGroup, EntryWithMacros, McpDayResult, McpEntry, McpProductSearchResult, Product,
  McpEntriesCreateResult, McpEntryWriteResult as EntryResult, McpEntryDeleteResult as DeleteEntryResult,
  McpProductCreateResult, McpProductWriteResult as ProductResult, McpProductDeleteResult as DeleteProductResult,
} from '../../shared/types';
import { browserTimeZone, fillNutField } from './helpers';
import { connectLegacyMcp } from './oauth-helpers';
import { call, createMcpTest, freshUser, mcpEntry, reject, rest, storedRecords } from './mcp-helpers';

const READ_TOOLS = ['get_day', 'get_meals', 'get_summary', 'get_week', 'get_weighins', 'search_products'];
const WRITE_TOOLS = [
  'create_entries', 'create_entry_group', 'create_product', 'delete_entry', 'delete_entry_group',
  'delete_product', 'ungroup_entries', 'update_entry',
  'update_entry_group', 'update_product',
];
const NUTRITION = { kcal: 200, protein: 10, carbs: 20, fat: 5 };
const ZERO = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

const test = createMcpTest({ emailPrefix: 'mcp-write', scope: 'kcal:read kcal:write' });

test.use({ storageState: { cookies: [], origins: [] } });

async function createProduct(mcp: Client, name: string, extra: Record<string, unknown> = {}): Promise<Product> {
  return (await call<ProductResult>(mcp, 'create_product', { name, unit: 'g', per100: NUTRITION, ...extra })).product;
}

async function createEntry(mcp: Client, product_id: number, local_date: string, amount = 100): Promise<McpEntry> {
  return (await call<McpEntriesCreateResult>(mcp, 'create_entries', { entries: [{ product_id, amount }], local_date, local_time: '12:30' })).entries[0]!;
}

test('[J-205] MCP advertises mutation schemas and denies writes and receipt replays to legacy read-only tokens', async ({ page, request, mcp, connection, account }) => {
  expect(connection.oauth.savedTokens!.scope!.split(' ').sort()).toEqual(['kcal:read', 'kcal:write']);
  const { tools } = await mcp.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual([...READ_TOOLS, ...WRITE_TOOLS].sort());
  const outputFields: Record<string, string[]> = {
    create_entries: ['user_id', 'entries', 'group', 'totals', 'receipt'], update_entry: ['user_id', 'entry'],
    delete_entry: ['user_id', 'ok', 'entry_id', 'dissolved_group_id'],
    create_product: ['user_id', 'product', 'receipt'], update_product: ['user_id', 'product'],
    delete_product: ['user_id', 'ok', 'product_id', 'deleted_entry_count'],
    create_entry_group: ['user_id', 'group', 'entries', 'receipt'],
    update_entry_group: ['user_id', 'group', 'entries'],
    ungroup_entries: ['user_id', 'ok', 'group_id', 'entries'],
    delete_entry_group: ['user_id', 'ok', 'group_id', 'deleted_entry_ids'],
  };
  for (const name of WRITE_TOOLS) {
    const tool = tools.find((item) => item.name === name)!;
    expect(tool.annotations).toMatchObject({
      readOnlyHint: false, destructiveHint: !name.startsWith('create_'), openWorldHint: false,
      idempotentHint: true,
    });
    expect(tool.inputSchema.properties).not.toHaveProperty('user_id');
    expect(tool.inputSchema.additionalProperties).toBe(false);
    expect(Object.keys(tool.outputSchema!.properties ?? {}).sort()).toEqual(outputFields[name]!.sort());
    expect(tool.outputSchema!.required).toEqual(expect.arrayContaining(outputFields[name]!));
    expect(JSON.stringify(tool.outputSchema)).not.toContain('"tagged"');
  }
  const updateEntry = tools.find((tool) => tool.name === 'update_entry')!;
  expect(Object.keys(updateEntry.inputSchema.properties ?? {}).sort()).toEqual(['amount', 'entry_id', 'local_time', 'product_id']);
  expect(updateEntry.inputSchema.required).toEqual(['entry_id']);

  const createEntries = tools.find((tool) => tool.name === 'create_entries')!;
  for (const text of [mcp.getInstructions(), createEntries.description]) {
    expect(text).toMatch(/only when the user explicitly asks for a temporary or one-off food/i);
    expect(text).toMatch(/failed library search is never a reason to use TEMP/i);
  }
  expect(createEntries.inputSchema.properties?.entries).toMatchObject({
    type: 'array', minItems: 1, maxItems: 50,
    items: { anyOf: [
      { additionalProperties: false, required: ['product_id', 'amount'] },
      {
        additionalProperties: false, required: ['temp_product', 'amount'],
        properties: { temp_product: {
          additionalProperties: false, required: ['name', 'unit', 'per100'],
          properties: { high_quality_protein: { type: 'boolean' } },
        } },
      },
    ] },
  });

  const productArgs = {
    idempotency_key: 'scope-product', name: `MCP scope ${account.user.id}`, unit: 'g', per100: NUTRITION,
  };
  const { product, receipt } = await call<McpProductCreateResult>(mcp, 'create_product', productArgs);
  expect(receipt.idempotency_key).toBe(productArgs.idempotency_key);
  const entryArgs = {
    idempotency_key: 'scope-entries', entries: [{ product_id: product.id, amount: 100 }],
    local_date: '2024-02-29', local_time: '12:30',
  };
  const created = await call<McpEntriesCreateResult>(mcp, 'create_entries', entryArgs);
  expect(created.receipt.idempotency_key).toBe(entryArgs.idempotency_key);
  const entry = created.entries[0]!;
  const ungrouped = [await createEntry(mcp, product.id, '2024-03-01'), await createEntry(mcp, product.id, '2024-03-01')];
  const grouped = [await createEntry(mcp, product.id, '2024-03-02'), await createEntry(mcp, product.id, '2024-03-02')];
  const group = await rest<EntryGroup>(request, account.token, 'post', '/entries/groups', {
    name: `MCP scoped group ${account.user.id}`, entry_ids: grouped.map((item) => item.id),
  });
  const readOnly = await connectLegacyMcp(account.user.id);
  try {
    expect((await readOnly.mcp.listTools()).tools.map((tool) => tool.name).sort()).toEqual(READ_TOOLS);
    expect((await call<McpDayResult>(readOnly.mcp, 'get_day', { date: entry.local_date })).entries).toEqual([entry]);
    // Closing the page also stops app-session revalidation during the snapshot.
    await page.close();
    const before = storedRecords();
    for (const [name, args] of [
      // Replaying the same account's committed creates also requires write access.
      ['create_product', productArgs],
      ['create_entries', entryArgs],
      ['create_entries', { entries: [{ product_id: product.id, amount: 50 }], local_date: entry.local_date, local_time: '09:00' }],
      ['create_entries', { entries: [{ temp_product: { name: 'One-off', unit: 'g', per100: NUTRITION }, amount: 50 }],
        local_date: entry.local_date, local_time: '09:00' }],
      ['update_entry', { entry_id: entry.id, amount: 50 }],
      ['delete_entry', { entry_id: entry.id }],
      ['create_product', { name: `MCP denied ${account.user.id}`, unit: 'g', per100: NUTRITION }],
      ['update_product', { product_id: product.id, high_quality_protein: true }],
      ['delete_product', { product_id: product.id }],
      ['create_entry_group', { name: 'Denied group', entry_ids: ungrouped.map((item) => item.id) }],
      ['update_entry_group', { group_id: group.id, name: 'Denied rename' }],
      ['set_entry_group_tagged', { group_id: group.id, tagged: true }],
      ['ungroup_entries', { group_id: group.id }],
      ['delete_entry_group', { group_id: group.id }],
    ] as const) await reject(readOnly.mcp, name, args);
    expect(storedRecords()).toEqual(before);
  } finally {
    await readOnly.mcp.close();
  }
});

test('[J-206] MCP product creates and partial edits match REST and recalculate logged nutrition', async ({ request, mcp, account }) => {
  const name = `MCP PRODUCT ${account.user.id}`;
  const created = await call<ProductResult>(mcp, 'create_product', {
    name: `  ${name}  `, unit: 'g', per100: NUTRITION, high_quality_protein: true,
  });
  const product = created.product;
  expect(created.user_id).toBe(account.user.id);
  expect(product).toEqual({ id: expect.any(Number), name: `Mcp product ${account.user.id}`,
    brand: null, barcode: null, unit: 'g', per100: NUTRITION, is_temp: false, high_quality_protein: true });
  expect(await rest<Product[]>(request, account.token, 'get', '/products/all')).toEqual([product]);
  const entry = await rest<EntryWithMacros>(request, account.token, 'post', '/entries', {
    product_id: product.id, amount: 150, local_date: '2024-02-29', local_time: '08:15',
  });
  expect(entry.macros).toEqual({ kcal: 300, protein: 15, carbs: 30, fat: 7.5 });

  const metadata = await call<ProductResult>(mcp, 'update_product', {
    product_id: product.id, name: `  UPDATED   PRODUCT ${account.user.id} `,
    brand: '  mY   MAKER ', barcode: `  mcp-partial-${account.user.id}  `, unit: 'ml',
  });
  expect(metadata).toEqual({ user_id: account.user.id, product: {
    ...product, name: `Updated product ${account.user.id}`, brand: 'My Maker',
    barcode: `mcp-partial-${account.user.id}`, unit: 'ml',
  } });
  const nutrition = await call<ProductResult>(mcp, 'update_product', {
    product_id: product.id, per100: { kcal: 300, protein: 20 },
  });
  expect(nutrition.product).toEqual({ ...metadata.product, per100: { ...NUTRITION, kcal: 300, protein: 20 } });
  expect(await rest<Product[]>(request, account.token, 'get', '/products/all')).toEqual([nutrition.product]);
  const day = await call<McpDayResult>(mcp, 'get_day', { date: entry.local_date });
  expect(day.entries).toEqual((await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${entry.local_date}`)).map(mcpEntry));
  expect(day.entries).toEqual([{ ...mcpEntry(entry), product: nutrition.product, macros: { kcal: 450, protein: 30, carbs: 30, fat: 7.5 } }]);
  expect(day.totals).toEqual({ kcal: 450, protein: 30, carbs: 30, fat: 7.5 });

  const cleared = await call<ProductResult>(mcp, 'update_product', { product_id: product.id, brand: null, barcode: null });
  expect(cleared.product).toEqual({ ...nutrition.product, brand: null, barcode: null });
  const blank = await call<ProductResult>(mcp, 'update_product', { product_id: product.id, brand: '   ', barcode: '   ' });
  expect(blank).toEqual(cleared);
  expect(await rest<Product[]>(request, account.token, 'get', '/products/all')).toEqual([cleared.product]);

  const unchecked = await call<ProductResult>(mcp, 'update_product', {
    product_id: product.id, high_quality_protein: false,
  });
  expect(unchecked.product).toEqual({ ...cleared.product, high_quality_protein: false });
  expect(await call<McpDayResult>(mcp, 'get_day', { date: entry.local_date })).toMatchObject({
    entries: [{ product: unchecked.product }], totals: day.totals,
  });
});

test('[J-207] MCP entry create update and delete match REST and preserve or dissolve groups', async ({ request, mcp, account }) => {
  const product = await createProduct(mcp, `MCP entry ${account.user.id}`);
  const date = '2024-02-29';
  const first = await createEntry(mcp, product.id, date, 62.5);
  expect(first).toMatchObject({ product, amount: 62.5, local_date: date, local_time: '12:30',
    macros: { kcal: 125, protein: 6.25, carbs: 12.5, fat: 3.125 }, group: null });
  expect(await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${date}`)).toEqual([{ ...first, tagged: false }]);
  await rest(request, account.token, 'patch', `/entries/${first.id}`, { tagged: true });
  const edited = await call<EntryResult>(mcp, 'update_entry', { entry_id: first.id, amount: 150 });
  expect(edited).toEqual({ user_id: account.user.id, entry: { ...first, amount: 150,
    macros: { kcal: 300, protein: 15, carbs: 30, fat: 7.5 } } });
  expect(await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${date}`)).toEqual([{ ...edited.entry, tagged: true }]);

  const second = await createEntry(mcp, product.id, date, 50);
  const third = await createEntry(mcp, product.id, date, 25);
  const group = await rest<EntryGroup>(request, account.token, 'post', '/entries/groups', {
    name: `MCP deletion group ${account.user.id}`, entry_ids: [first.id, second.id, third.id],
  });
  const groupRef = { id: group.id, name: group.name };
  await rest(request, account.token, 'patch', `/entries/${third.id}`, { tagged: true });
  const grouped = await call<EntryResult>(mcp, 'update_entry', { entry_id: third.id, amount: 25 });
  expect(grouped.entry.group).toEqual(groupRef);

  expect(await call<DeleteEntryResult>(mcp, 'delete_entry', { entry_id: first.id })).toEqual({
    user_id: account.user.id, ok: true, entry_id: first.id, dissolved_group_id: null,
  });
  const two = await call<McpDayResult>(mcp, 'get_day', { date });
  expect(two.entries.map((entry) => entry.group)).toEqual([groupRef, groupRef]);
  expect(two.totals).toEqual({ kcal: 150, protein: 7.5, carbs: 15, fat: 3.75 });
  expect(await call<DeleteEntryResult>(mcp, 'delete_entry', { entry_id: second.id })).toEqual({
    user_id: account.user.id, ok: true, entry_id: second.id, dissolved_group_id: group.id,
  });
  const survivor = { ...third, group: null };
  expect(await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${date}`)).toEqual([{ ...survivor, tagged: true }]);
  const one = await call<McpDayResult>(mcp, 'get_day', { date });
  expect(one.entries).toEqual([survivor]);
  expect(one.totals).toEqual(third.macros);
  expect(await call<DeleteEntryResult>(mcp, 'delete_entry', { entry_id: third.id })).toEqual({
    user_id: account.user.id, ok: true, entry_id: third.id, dissolved_group_id: null,
  });
  expect((await call<McpDayResult>(mcp, 'get_day', { date })).entries).toEqual([]);
  await reject(mcp, 'delete_entry', { entry_id: third.id }, 'not_found');
});

test('[J-208] MCP writes reject foreign and missing products and entries without mutation', async ({ page, browser, request, mcp, account }) => {
  const ownProduct = await createProduct(mcp, `MCP owner ${account.user.id}`);
  const ownEntry = await createEntry(mcp, ownProduct.id, '2024-05-01');
  const otherContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const otherPage = await otherContext.newPage();
    const other = await freshUser(otherPage, request, 'mcp-write-other');
    const foreign = await rest<Product>(request, other.token, 'post', '/products', {
      name: `MCP foreign ${other.user.id}`, brand: null, barcode: null, unit: 'g', per100: NUTRITION, is_temp: false,
    });
    const shared = await rest<Product>(request, other.token, 'post', '/products', {
      name: `MCP foreign shared ${other.user.id}`, brand: null, barcode: `mcp-foreign-${other.user.id}`,
      unit: 'g', per100: NUTRITION, is_temp: false,
    });
    const foreignEntry = await rest<EntryWithMacros>(request, other.token, 'post', '/entries', {
      product_id: foreign.id, amount: 100, local_date: ownEntry.local_date, local_time: '12:30',
    });
    await rest(request, other.token, 'post', '/settings/goal-history/initialize', {
      time_zone: await browserTimeZone(otherPage),
    });
    await otherPage.close();
    await page.close();
    // Already-dispatched app boot reads may finish their sliding auth touch
    // after page close. Keep session identity and all business/receipt rows.
    const snapshot = () => storedRecords({ ignoreSessionActivity: true });
    const before = snapshot();
    const missingId = Number.MAX_SAFE_INTEGER;
    for (const product_id of [foreign.id, shared.id, missingId]) {
      await reject(mcp, 'create_entries', { entries: [{ product_id, amount: 100 }], local_date: ownEntry.local_date, local_time: '12:30' }, 'product_not_found');
      await reject(mcp, 'update_product', { product_id, name: 'Not owned' }, 'not_found');
      await reject(mcp, 'delete_product', { product_id }, 'not_found');
    }
    for (const entry_id of [foreignEntry.id, missingId]) {
      await reject(mcp, 'update_entry', { entry_id, amount: 1 }, 'not_found');
      await reject(mcp, 'delete_entry', { entry_id }, 'not_found');
    }
    expect(snapshot()).toEqual(before);
    expect((await call<McpDayResult>(mcp, 'get_day', { date: ownEntry.local_date })).entries).toEqual([ownEntry]);
  } finally {
    await otherContext.close();
  }
});

test('[J-209] MCP write validation rejects malformed and unsupported inputs without mutation', async ({ page, mcp, account }) => {
  const product = await createProduct(mcp, `MCP validation ${account.user.id}`);
  const entry = await createEntry(mcp, product.id, '2024-02-29');
  const newEntry = { entries: [{ product_id: product.id, amount: 100 }], local_date: entry.local_date, local_time: '12:30' };
  const newProduct = { name: `MCP invalid ${account.user.id}`, unit: 'g', per100: NUTRITION };
  await page.close();
  const before = storedRecords();
  for (const [name, args] of [
    ['create_entries', {}],
    ['create_entries', { ...newEntry, entries: [{ amount: 100, product_id: 0 }] }],
    ['create_entries', { ...newEntry, entries: [{ amount: 100, product_id: 1.5 }] }],
    ['create_entries', { ...newEntry, entries: [{ product_id: product.id, amount: 0 }] }],
    ['create_entries', { ...newEntry, entries: [{ product_id: product.id, amount: -1 }] }],
    ['create_entries', { ...newEntry, entries: [{ product_id: product.id, amount: 1e308 }] }],
    ['create_entries', { ...newEntry, entries: [{ product_id: product.id, amount: 1e306 }] }],
    ['create_entries', { ...newEntry, entries: [{ product_id: product.id, amount: '100' }] }],
    ['create_entries', { ...newEntry, local_date: '2023-02-29' }],
    ['create_entries', { ...newEntry, local_date: '2024-04-31' }],
    ['create_entries', { ...newEntry, local_date: '2024-02-29T00:00:00Z' }],
    ['create_entries', { ...newEntry, local_time: '24:00' }],
    ['create_entries', { ...newEntry, local_time: '12:60' }],
    ['create_entries', { ...newEntry, local_time: '9:00' }],
    ['create_entries', { ...newEntry, local_time: '12:30:00' }],
    ['create_entries', { ...newEntry, user_id: account.user.id }],
    ['create_entries', { ...newEntry, group_id: 1 }],
    ['update_entry', { entry_id: entry.id }],
    ['update_entry', { entry_id: 0, amount: 100 }],
    ['update_entry', { entry_id: entry.id, amount: -1 }],
    ['update_entry', { entry_id: entry.id, amount: 1e308 }],
    ['update_entry', { entry_id: entry.id, amount: 1e306 }],
    ['update_entry', { entry_id: entry.id, amount: 50, tagged: 'yes' }],
    ['update_entry', { entry_id: entry.id, amount: 50, tagged: true }],
    ['update_entry', { entry_id: entry.id, tagged: true }],
    ['update_entry', { entry_id: entry.id, tagged: false }],
    ['update_entry', { entry_id: entry.id, amount: 50, local_date: '2024-03-01' }],
    ['update_entry', { entry_id: entry.id, amount: 50, user_id: account.user.id }],
    ['delete_entry', { entry_id: -1 }],
    ['delete_entry', { entry_id: entry.id, user_id: account.user.id }],
    ['create_product', {}],
    ['create_product', { ...newProduct, name: '   ' }],
    ['create_product', { ...newProduct, name: 'a'.repeat(201) }],
    ['create_product', { ...newProduct, brand: 'a'.repeat(121) }],
    ['create_product', { ...newProduct, barcode: 'a'.repeat(65) }],
    ['create_product', { ...newProduct, unit: 'kg' }],
    ['create_product', { ...newProduct, per100: { kcal: 200 } }],
    ['create_product', { ...newProduct, per100: { ...NUTRITION, kcal: 2001 } }],
    ['create_product', { ...newProduct, per100: { ...NUTRITION, protein: 201 } }],
    ['create_product', { ...newProduct, per100: { ...NUTRITION, carbs: 201 } }],
    ['create_product', { ...newProduct, per100: { ...NUTRITION, fat: 201 } }],
    ['create_product', { ...newProduct, per100: { ...NUTRITION, kcal: -1 } }],
    ['create_product', { ...newProduct, per100: { ...NUTRITION, fibre: 2 } }],
    ['create_product', { ...newProduct, is_temp: true }],
    ['create_product', { ...newProduct, high_quality_protein: 'false' }],
    ['create_product', { ...newProduct, user_id: account.user.id }],
    ['create_product', { ...newProduct, created_by: account.user.id }],
    ['update_product', { product_id: product.id }],
    ['update_product', { product_id: 0, name: 'Invalid' }],
    ['update_product', { product_id: product.id, name: null }],
    ['update_product', { product_id: product.id, name: 'Invalid', per100: { kcal: 2001 } }],
    ['update_product', { product_id: product.id, per100: {} }],
    ['update_product', { product_id: product.id, per100: { protein: -1 } }],
    ['update_product', { product_id: product.id, per100: { kcal: 300, fibre: 2 } }],
    ['update_product', { product_id: product.id, brand: 123 }],
    ['update_product', { product_id: product.id, barcode: 123 }],
    ['update_product', { product_id: product.id, high_quality_protein: null }],
    ['update_product', { product_id: product.id, name: 'Invalid', is_temp: true }],
    ['update_product', { product_id: product.id, name: 'Invalid', user_id: account.user.id }],
    ['delete_product', { product_id: 1.5 }],
    ['delete_product', { product_id: product.id, user_id: account.user.id }],
  ] as const) await reject(mcp, name, args);
  expect(storedRecords()).toEqual(before);

  // Simulate legacy nutrition whose macros overflow for an otherwise valid edit.
  // Output validation must roll back the changed amount before it is committed.
  const db = new Database(E2E_DATABASE_PATH);
  try {
    db.prepare('UPDATE products SET kcal_per100 = ? WHERE created_by = ? AND id = ?')
      .run(1e308, account.user.id, product.id);
  } finally {
    db.close();
  }
  const beforeOutputFailure = storedRecords();
  await reject(mcp, 'update_entry', { entry_id: entry.id, amount: 1000 }, 'write_failed');
  expect(storedRecords()).toEqual(beforeOutputFailure);
});

test('[J-210] MCP product deletion cleans owned history and groups while preserving adopted copies', async ({ browser, request, mcp, account }) => {
  const source = await createProduct(mcp, `MCP cascade ${account.user.id}`, { barcode: `mcp-cascade-${account.user.id}` });
  const keep = await createProduct(mcp, `MCP survivor ${account.user.id}`);
  const firstDate = '2024-05-01';
  const secondDate = '2024-05-02';
  const thirdDate = '2024-05-03';
  const a = await createEntry(mcp, source.id, firstDate);
  const b = await createEntry(mcp, keep.id, firstDate, 50);
  const c = await createEntry(mcp, keep.id, firstDate, 25);
  const d = await createEntry(mcp, source.id, secondDate);
  const e = await createEntry(mcp, keep.id, secondDate, 75);
  const f = await createEntry(mcp, source.id, thirdDate);
  const g = await createEntry(mcp, source.id, thirdDate, 50);
  const groups: EntryGroup[] = [];
  for (const entry_ids of [[a.id, b.id, c.id], [d.id, e.id], [f.id, g.id]]) {
    groups.push(await rest<EntryGroup>(request, account.token, 'post', '/entries/groups', {
      name: `MCP cascade group ${account.user.id} ${groups.length}`, entry_ids,
    }));
  }
  const otherContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const otherPage = await otherContext.newPage();
    const other = await freshUser(otherPage, request, 'mcp-adopt-survivor');
    const adopted = await rest<Product>(request, other.token, 'post', `/products/adopt/${source.id}`);
    expect(adopted.id).not.toBe(source.id);
    const otherEntry = await rest<EntryWithMacros>(request, other.token, 'post', '/entries', {
      product_id: adopted.id, amount: 100, local_date: firstDate, local_time: '08:00',
    });

    expect(await call<DeleteProductResult>(mcp, 'delete_product', { product_id: source.id })).toEqual({
      user_id: account.user.id, ok: true, product_id: source.id, deleted_entry_count: 4,
    });
    expect(await rest<Product[]>(request, account.token, 'get', '/products/all')).toEqual([keep]);
    const first = await call<McpDayResult>(mcp, 'get_day', { date: firstDate });
    const retainedGroup = { id: groups[0]!.id, name: groups[0]!.name };
    expect(first.entries).toEqual([{ ...b, group: retainedGroup }, { ...c, group: retainedGroup }]);
    expect(first.totals).toEqual({ kcal: 150, protein: 7.5, carbs: 15, fat: 3.75 });
    const second = await call<McpDayResult>(mcp, 'get_day', { date: secondDate });
    expect(second.entries).toEqual([e]);
    expect(second.totals).toEqual(e.macros);
    const third = await call<McpDayResult>(mcp, 'get_day', { date: thirdDate });
    expect(third.entries).toEqual([]);
    expect(third.totals).toEqual(ZERO);
    const db = new Database(E2E_DATABASE_PATH, { readonly: true });
    try {
      expect(db.prepare('SELECT id FROM entry_groups WHERE user_id = ? ORDER BY id').all(account.user.id))
        .toEqual([{ id: groups[0]!.id }]);
    } finally {
      db.close();
    }
    expect(await rest<Product[]>(request, other.token, 'get', '/products/all')).toEqual([adopted]);
    expect(await rest<EntryWithMacros[]>(request, other.token, 'get', `/entries?date=${firstDate}`)).toEqual([otherEntry]);
    await reject(mcp, 'delete_product', { product_id: source.id }, 'not_found');

    const unused = await createProduct(mcp, `MCP unused ${account.user.id}`);
    expect(await call<DeleteProductResult>(mcp, 'delete_product', { product_id: unused.id })).toEqual({
      user_id: account.user.id, ok: true, product_id: unused.id, deleted_entry_count: 0,
    });
  } finally {
    await otherContext.close();
  }
});

test('[J-223] MCP and REST enforce the UI amount minimum while REST preserves legacy tag edits', async ({ page, request, mcp, account }) => {
  const headers = { Authorization: `Bearer ${account.token}` };
  // REST authentication renews session timestamps even when validation rejects
  // a write. Preserve session identity and all application data in this snapshot.
  const snapshot = () => storedRecords({ ignoreSessionActivity: true });
  const date = '2024-06-03';
  const entries: McpEntry[] = [];
  const products: Product[] = [];
  for (const unit of ['g', 'ml'] as const) {
    const product = await createProduct(mcp, `MCP amount ${unit} ${account.user.id}`, { unit });
    products.push(product);
    for (const amount of [1, 1.5]) {
      const created = await createEntry(mcp, product.id, date, amount);
      expect(created).toMatchObject({ amount, product });
      entries.push(created);
      const fromRest = await rest<EntryWithMacros>(request, account.token, 'post', '/entries', {
        product_id: product.id, amount, local_date: date, local_time: '12:30',
      });
      expect(fromRest).toMatchObject({ amount, product });
      entries.push(mcpEntry(fromRest));
    }
  }
  const first = entries[0]!;
  for (const amount of [1.5, 1]) {
    expect((await call<EntryResult>(mcp, 'update_entry', { entry_id: first.id, amount })).entry.amount).toBe(amount);
    expect((await rest<EntryWithMacros>(request, account.token, 'patch', `/entries/${entries[1]!.id}`, { amount })).amount).toBe(amount);
  }

  await page.close();
  const before = snapshot();
  for (const product of products) {
    const entry = entries.find((item) => item.product.id === product.id)!;
    for (const amount of [-1, 0, 0.5, 0.999]) {
      const create = { product_id: product.id, amount, local_date: date, local_time: '12:30' };
      await reject(mcp, 'create_entries', { entries: [{ product_id: create.product_id, amount }], local_date: date, local_time: create.local_time });
      await reject(mcp, 'update_entry', { entry_id: entry.id, amount });
      const createResponse = await request.post('/entries', { headers, data: create });
      expect(createResponse.status()).toBe(400);
      expect(await createResponse.json()).toEqual({ error: 'invalid_entry' });
      const editResponse = await request.patch(`/entries/${entry.id}`, { headers, data: { amount, tagged: true } });
      expect(editResponse.status()).toBe(400);
      expect(await editResponse.json()).toEqual({ error: 'invalid_entry' });
    }
  }
  expect(snapshot()).toEqual(before);

  // Simulate an entry saved before the minimum existed. New validation must
  // apply only when an amount is supplied, never to REST tag-only edits or reads.
  const db = new Database(E2E_DATABASE_PATH);
  try {
    expect(db.prepare('UPDATE entries SET amount = ? WHERE user_id = ? AND id = ?')
      .run(0.5, account.user.id, first.id).changes).toBe(1);
  } finally {
    db.close();
  }
  const legacy = { ...first, amount: 0.5, macros: { kcal: 1, protein: 0.05, carbs: 0.1, fat: 0.025 } };
  expect((await call<McpDayResult>(mcp, 'get_day', { date })).entries.find((item) => item.id === first.id)).toEqual(legacy);
  expect((await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${date}`))
    .find((item) => item.id === first.id)).toEqual({ ...legacy, tagged: false });
  expect(await rest<EntryWithMacros>(request, account.token, 'patch', `/entries/${first.id}`, { tagged: true }))
    .toEqual({ ...legacy, tagged: true });
  expect((await call<McpDayResult>(mcp, 'get_day', { date })).entries.find((item) => item.id === first.id)).toEqual(legacy);
  expect(await rest<EntryWithMacros>(request, account.token, 'patch', `/entries/${first.id}`, { tagged: false }))
    .toEqual({ ...legacy, tagged: false });
  const beforeLegacyRejection = snapshot();
  await reject(mcp, 'update_entry', { entry_id: first.id, amount: 0.5 });
  await reject(mcp, 'update_entry', { entry_id: first.id, tagged: true });
  const legacyUpdate = await request.patch(`/entries/${first.id}`, { headers, data: { amount: 0.5, tagged: true } });
  expect(legacyUpdate.status()).toBe(400);
  expect(snapshot()).toEqual(beforeLegacyRejection);
  expect(await call<DeleteEntryResult>(mcp, 'delete_entry', { entry_id: first.id })).toEqual({
    user_id: account.user.id, ok: true, entry_id: first.id, dissolved_group_id: null,
  });
  expect((await call<McpDayResult>(mcp, 'get_day', { date })).entries.some((item) => item.id === first.id)).toBe(false);
});

test('[J-224] MCP blocks temporary-food reuse while preserving the UI flow and existing temporary log edits', async ({ page, request, mcp, account }) => {
  const name = `Mcp temp ${account.user.id}`;
  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  await page.getByPlaceholder('Search products...').fill(name);
  await page.getByRole('button', { name: 'Add Temp', exact: true }).tap();
  await expect(page.getByText('Add Temp Item', { exact: true })).toBeVisible();
  await fillNutField(page, 'Kcal', '200');
  await fillNutField(page, 'Protein', '10');
  await fillNutField(page, 'Carbs', '20');
  await fillNutField(page, 'Fat', '5');
  await page.getByRole('button', { name: 'Add to Day' }).tap();
  await expect(page.getByText('How much?', { exact: true })).toBeVisible();
  await page.locator('.sheet').getByRole('spinbutton').fill('50');
  const loggedResponse = page.waitForResponse((response) =>
    response.url().endsWith('/entries') && response.request().method() === 'POST' && response.ok());
  await page.getByRole('button', { name: /Add to day/ }).tap();
  const entry = await (await loggedResponse).json() as EntryWithMacros;
  const row = page.locator('.food-row').filter({ hasText: name });
  await expect(row.getByText('TMP', { exact: true })).toBeVisible();
  expect(entry).toMatchObject({ amount: 50, product: { name, is_temp: true } });
  expect((await call<McpDayResult>(mcp, 'get_day', { date: entry.local_date })).entries).toEqual([mcpEntry(entry)]);

  const unlogged = await rest<Product>(request, account.token, 'post', '/products', {
    name: `Mcp unused temp ${account.user.id}`, unit: 'g', brand: null, barcode: null, per100: NUTRITION, is_temp: true,
  });
  expect((await call<McpProductSearchResult>(mcp, 'search_products', { query: 'Mcp' })).products).toEqual([]);
  expect(await rest<Product[]>(request, account.token, 'get', '/products/all')).toEqual([]);
  await page.close();
  const before = storedRecords();
  for (const product of [entry.product, unlogged]) {
    await reject(mcp, 'create_entries', {
      entries: [{ product_id: product.id, amount: 50 }], local_date: entry.local_date, local_time: '12:30',
    }, 'product_not_loggable');
  }
  expect(storedRecords()).toEqual(before);

  const updatedProduct = await call<ProductResult>(mcp, 'update_product', {
    product_id: entry.product.id, name: `Mcp edited temp ${account.user.id}`, per100: { kcal: 300 },
  });
  expect(updatedProduct.product).toEqual({
    ...entry.product, name: `Mcp edited temp ${account.user.id}`, per100: { ...NUTRITION, kcal: 300 },
  });
  await rest(request, account.token, 'patch', `/entries/${entry.id}`, { tagged: true });
  const updatedEntry = await call<EntryResult>(mcp, 'update_entry', { entry_id: entry.id, amount: 1.5 });
  expect(updatedEntry).toEqual({ user_id: account.user.id, entry: {
    ...mcpEntry(entry), product: updatedProduct.product, amount: 1.5,
    macros: { kcal: 4.5, protein: 0.15, carbs: 0.3, fat: 0.075 },
  } });
  expect(await rest<EntryWithMacros[]>(request, account.token, 'get', `/entries?date=${entry.local_date}`)).toEqual([{ ...updatedEntry.entry, tagged: true }]);
  expect(await call<DeleteEntryResult>(mcp, 'delete_entry', { entry_id: entry.id })).toEqual({
    user_id: account.user.id, ok: true, entry_id: entry.id, dissolved_group_id: null,
  });
  for (const product of [entry.product, unlogged]) {
    expect(await call<DeleteProductResult>(mcp, 'delete_product', { product_id: product.id })).toEqual({
      user_id: account.user.id, ok: true, product_id: product.id, deleted_entry_count: 0,
    });
  }
  expect((await call<McpDayResult>(mcp, 'get_day', { date: entry.local_date })).entries).toEqual([]);
});
