import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { EntryGroup, EntryWithMacros, Product } from '../../shared/types';
import { CORE_READS, deferred, frame, readCycle, resume } from './app-refresh-helpers';
import { seedProductAndLog, signInFresh } from './helpers';
import { rest } from './mcp-helpers';

test.use({ storageState: { cookies: [], origins: [] } });

const DATE = '2030-01-07';
const DAY_URL = `**/entries?date=${DATE}`;
const WEEK_URL = `**/entries/week?start=${DATE}`;

function dayDot(page: Page) {
  return page.getByRole('button', { name: 'M 7', exact: true })
    .locator('[style*="--dot-opacity"]');
}

async function seedEntry(page: Page, request: APIRequestContext, prefix: string) {
  await page.clock.setFixedTime(new Date(2030, 0, 7, 12));
  await readCycle(page, () => signInFresh(page, request, prefix));
  await seedProductAndLog(page, `Refresh writes ${Date.now()}`, {
    kcal: '400', protein: '10', carbs: '20', fat: '5',
  }, '300');
  await expect(page.getByText('1200 kcal', { exact: true })).toBeVisible();
  await expect(dayDot(page)).toHaveCSS('opacity', '0.5');
}

async function holdTwoReads(page: Page, url: string) {
  const held = () => ({ ready: deferred(), release: deferred(), delivered: deferred() });
  const first = held();
  const second = held();
  let reads = 0;
  await page.route(url, async (route) => {
    reads++;
    if (reads > 2) return route.continue();
    const current = reads === 1 ? first : second;
    // Fetch now, then delay delivery: this is an actual stale server snapshot,
    // rather than a delayed request that would fetch the already-edited data.
    const response = await route.fetch();
    current.ready.resolve();
    await current.release.promise;
    const finished = page.waitForEvent('requestfinished', (request) => request === route.request());
    await route.fulfill({ response });
    await finished;
    current.delivered.resolve();
  });
  return { first, second, count: () => reads };
}

test('[J-248] a local amount edit survives older day and week reads until fresh retries settle', async ({ page, request }) => {
  await seedEntry(page, request, 'refresh-write-overlap');
  const day = await holdTwoReads(page, DAY_URL);
  const week = await holdTwoReads(page, WEEK_URL);
  try {
    await resume(page);
    await Promise.all([day.first.ready.promise, week.first.ready.promise]);

    await page.locator('.food-row').getByRole('button').filter({ hasText: 'Refresh writes' }).tap();
    const sheet = page.locator('.sheet');
    await expect(sheet.getByText('Edit entry', { exact: true })).toBeVisible();
    await sheet.getByRole('spinbutton').fill('450');
    await sheet.getByRole('button', { name: /Save/ }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.food-row')).toContainText('450g');
    await expect(page.getByText('1800 kcal', { exact: true })).toBeVisible();
    await expect(dayDot(page)).toHaveCSS('opacity', '0.75');

    day.first.release.resolve();
    week.first.release.resolve();
    await Promise.all([day.second.ready.promise, week.second.ready.promise]);
    // Even while the corrective requests remain pending, the stale snapshots
    // must not roll the successful write back in either visible consumer.
    await frame(page);
    await expect(page.locator('.food-row')).toContainText('450g');
    await expect(page.getByText('1800 kcal', { exact: true })).toBeVisible();
    await expect(dayDot(page)).toHaveCSS('opacity', '0.75');

    day.second.release.resolve();
    week.second.release.resolve();
    await Promise.all([day.second.delivered.promise, week.second.delivered.promise]);
    await frame(page);
    await expect(page.locator('.food-row')).toContainText('450g');
    await expect(page.getByText('1800 kcal', { exact: true })).toBeVisible();
    await expect(dayDot(page)).toHaveCSS('opacity', '0.75');
    expect({ days: day.count(), weeks: week.count() }).toEqual({ days: 2, weeks: 2 });
  } finally {
    day.first.release.resolve();
    day.second.release.resolve();
    week.first.release.resolve();
    week.second.release.resolve();
  }
});

test('[J-249] deleting an entry during refresh cannot resurrect its row or week progress', async ({ page, request }) => {
  await seedEntry(page, request, 'refresh-delete-overlap');
  const day = await holdTwoReads(page, DAY_URL);
  const week = await holdTwoReads(page, WEEK_URL);
  try {
    await resume(page);
    await Promise.all([day.first.ready.promise, week.first.ready.promise]);

    await page.locator('.food-row').getByRole('button').filter({ hasText: 'Refresh writes' }).tap();
    const sheet = page.locator('.sheet');
    await expect(sheet.getByText('Edit entry', { exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'Delete entry', exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.food-row')).toHaveCount(0);
    await expect(page.getByText('0 kcal', { exact: true })).toBeVisible();
    await expect(dayDot(page)).toHaveCSS('opacity', '0');

    day.first.release.resolve();
    week.first.release.resolve();
    await Promise.all([day.second.ready.promise, week.second.ready.promise]);
    await frame(page);
    await expect(page.locator('.food-row')).toHaveCount(0);
    await expect(page.getByText('0 kcal', { exact: true })).toBeVisible();
    await expect(dayDot(page)).toHaveCSS('opacity', '0');

    day.second.release.resolve();
    week.second.release.resolve();
    await Promise.all([day.second.delivered.promise, week.second.delivered.promise]);
    await frame(page);
    await expect(page.locator('.food-row')).toHaveCount(0);
    await expect(page.getByText('0 kcal', { exact: true })).toBeVisible();
    await expect(dayDot(page)).toHaveCSS('opacity', '0');
    expect({ days: day.count(), weeks: week.count() }).toEqual({ days: 2, weeks: 2 });
  } finally {
    day.first.release.resolve();
    day.second.release.resolve();
    week.first.release.resolve();
    week.second.release.resolve();
  }
});

async function seedGroup(page: Page, request: APIRequestContext) {
  // Wednesday is today. Visit Tuesday before opening Monday so both a cached
  // historical day and today would be caught by an over-broad reconciliation.
  await page.clock.setFixedTime(new Date(2030, 0, 9, 12));
  await readCycle(page, () => signInFresh(page, request, 'refresh-group'));
  const token = await page.evaluate(() => localStorage.getItem('kcal_session_token')!);
  const product = await rest<Product>(request, token, 'post', '/products', {
    name: `Refresh food ${Date.now()}`, brand: null, barcode: null, unit: 'g', is_temp: false,
    per100: { kcal: 400, protein: 10, carbs: 20, fat: 5 },
  });
  const entries: EntryWithMacros[] = [];
  for (const amount of [100, 200]) {
    entries.push(await rest<EntryWithMacros>(request, token, 'post', '/entries', {
      product_id: product.id, amount, local_date: DATE, local_time: '12:30',
    }));
  }
  const group = await rest<EntryGroup>(request, token, 'post', '/entries/groups', {
    name: `Refresh group ${product.id}`, entry_ids: entries.map(entry => entry.id),
  });
  for (const name of ['T 8', 'M 7']) {
    await readCycle(page, () => page.getByRole('button', { name, exact: true }).tap(), 2);
  }
  const parent = page.locator('.entry-group').filter({ hasText: group.name });
  await expect(parent).toContainText('2 items');
  await expect(page.getByText('1200 kcal', { exact: true })).toBeVisible();
  return { group, parent, entries };
}

async function writeGroupDuringRefresh(page: Page, trigger: Locator, path: string) {
  // Hold the real mutation before it reaches Express. The foreground cycle
  // must apply the old group state before the write commits.
  const started = deferred();
  const release = deferred();
  await page.route(`**${path}`, async route => {
    started.resolve();
    await release.promise;
    await route.continue();
  });
  try {
    await trigger.tap();
    await started.promise;
    await readCycle(page, () => resume(page), 6);
    await expect(dayDot(page)).toHaveCSS('opacity', '0.5');

    const reads: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (request.method() === 'GET' && CORE_READS.has(url.pathname)) reads.push(url.pathname + url.search);
    });
    const write = page.waitForResponse(`**${path}`);
    const day = page.waitForResponse(DAY_URL);
    release.resolve();
    expect((await write).ok()).toBe(true);
    const rows = await (await day).json() as EntryWithMacros[];
    await frame(page);
    expect(reads).toEqual([`/entries?date=${DATE}`]);
    await expect(page.getByText('1200 kcal', { exact: true })).toBeVisible();
    await expect(dayDot(page)).toHaveCSS('opacity', '0.5');
    return rows;
  } finally {
    release.resolve();
  }
}

test('[J-552] tagging a group during refresh reconciles only its day and preserves totals', async ({ page, request }) => {
  const { group, parent, entries } = await seedGroup(page, request);
  const tag = parent.getByRole('button', { name: `Mark ${group.name} as eaten`, exact: true });
  const rows = await writeGroupDuringRefresh(page, tag, `/entries/groups/${group.id}/tagged`);
  expect(rows).toEqual(entries.map(entry => ({ ...entry, tagged: true, group: { id: group.id, name: group.name } })));
  await expect(parent.getByRole('button', { name: `Mark ${group.name} as not eaten`, exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('[J-553] ungrouping during refresh reconciles only its day and preserves both entries', async ({ page, request }) => {
  const { group, parent, entries } = await seedGroup(page, request);
  await parent.getByRole('button', { name: `Edit group ${group.name}`, exact: true }).tap();
  const sheet = page.locator('.sheet');
  const ungroup = sheet.getByRole('button', { name: 'Ungroup', exact: true });
  const rows = await writeGroupDuringRefresh(page, ungroup, `/entries/groups/${group.id}`);
  expect(rows).toEqual(entries);
  await expect(sheet).toHaveCount(0);
  await expect(parent).toHaveCount(0);
  await expect(page.locator('.food-row')).toHaveCount(2);
});
