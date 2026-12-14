import { expect, test } from '@playwright/test';
import { fillNutField, seedProductAndLog, signInFresh } from './helpers';

// These flows depend on an empty library and a new account's default goals.
test.use({ storageState: { cookies: [], origins: [] } });

test('[J-104] full first-time onboarding: signup → theme → empty → first product → first log → updated home', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'onb');

  // Sanity: brand-new user lands on the empty home with default kcal goal.
  await expect(page.getByText('No food logged')).toBeVisible();
  await expect(page.getByText('Kcal remaining')).toBeVisible();
  await expect(page.getByText('/ 2400')).toBeVisible();

  // Open AddPicker via the empty pill (Home.tsx — full-pill button) — this
  // also exercises J-076's path implicitly. AddPicker should show idleEmpty.
  await page.getByRole('button').filter({ hasText: 'No food logged' }).tap();
  await expect(
    page.getByText('Your library is empty. Tap + Add New to create your first product.'),
  ).toBeVisible();

  // First product. Pick deterministic per-100 macros so the row's kcal is
  // exact: 100g × 400 kcal/100g = 400 kcal. A divisor-mutation (/100 → /1000)
  // produces 40, easy to distinguish.
  await page.getByRole('button', { name: 'Add New', exact: true }).tap();
  await page.getByPlaceholder('e.g. Peanut Butter').fill('E2E Onb First');
  await fillNutField(page, 'Kcal', '400');
  await fillNutField(page, 'Protein', '10');
  await fillNutField(page, 'Carbs', '70');
  await fillNutField(page, 'Fat', '5');
  await page.getByRole('button', { name: /Save & Continue/ }).tap();

  // Saving the first product takes the user directly to its portion.
  await expect(page.getByText('How much?')).toBeVisible();
  await expect(page.getByPlaceholder('Search products...')).toHaveCount(0);
  await page.getByRole('spinbutton').fill('100');
  await page.getByRole('button', { name: /Add to day/ }).tap();

  // Row appears on Home — the empty pill is gone (entries.length > 0 branch).
  const row = page.locator('.food-row').filter({ hasText: 'E2E Onb First' });
  await expect(row).toHaveCount(1);
  await expect(page.getByText('No food logged')).toHaveCount(0);

  // Computed kcal: 100g × 400/100 = 400. Exact match scoped inside the row
  // catches a mutation that flipped the divisor and produced 40.
  await expect(row.getByText('400', { exact: true })).toBeVisible();
  await expect(row).toContainText('100g');

  await expect(page.getByText('Kcal remaining')).toBeVisible();
  await expect(page.getByText('Over budget')).toHaveCount(0);
  await expect(page.getByText('2000', { exact: true })).toBeVisible();
  await expect(page.getByText('400 kcal')).toBeVisible();
  await expect(page.getByText('/ 2400')).toBeVisible();
});

test('[J-105] first log replaces idleEmpty with Recent section in AddPicker', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'onb');
  await seedProductAndLog(
    page,
    'E2E Onb Recent',
    { kcal: '120', protein: '10', carbs: '15', fat: '3' },
    '100',
  );

  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  const picker = page
    .locator('.sheet')
    .filter({ has: page.getByPlaceholder('Search products...') });

  // Recent header now visible — exact:true so it doesn't substring-match
  // "Recent..." in any tooltip text or future copy.
  await expect(picker.getByText('Recent', { exact: true })).toBeVisible();
  // idleEmpty message is GONE — proves the post-log branch was taken, not
  // both branches accidentally co-firing.
  await expect(page.getByText('Your library is empty')).toHaveCount(0);
  // Product appears under Recent (scoped to the picker sheet to avoid
  // matching the food-row beneath the open sheet).
  await expect(picker.getByText('E2E Onb Recent')).toBeVisible();
});

test('[J-106] addedProductIds check icon appears next to today logged products in AddPicker', async ({
  page,
  request,
}) => {
  // Give the same user one logged food and one saved but unlogged food.
  await signInFresh(page, request, 'onb');

  // Fresh user's bearer token — read after sign-in completes so we can seed
  // a sibling product via the API without an extra log.
  const token = await page.evaluate(() => localStorage.getItem('kcal_session_token'));
  if (token === null || token === '') throw new Error('no session token after sign-in');

  await seedProductAndLog(
    page,
    'E2E Onb Logged',
    { kcal: '100', protein: '5', carbs: '10', fat: '2' },
    '100',
  );

  const seed = await request.post('/products', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      name: 'E2E Onb Unlogged',
      brand: null,
      unit: 'g',
      barcode: null,
      per100: { kcal: 200, protein: 10, carbs: 20, fat: 5 },
      is_temp: false,
    },
  });
  expect(seed.ok(), await seed.text()).toBeTruthy();

  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  const picker = page
    .locator('.sheet')
    .filter({ has: page.getByPlaceholder('Search products...') });

  const loggedRow = picker.getByRole('button').filter({ hasText: 'E2E Onb Logged' });
  const unloggedRow = picker.getByRole('button').filter({ hasText: 'E2E Onb Unlogged' });
  await expect(loggedRow).toHaveCount(1);
  await expect(unloggedRow).toHaveCount(1);

  // CheckIcon is the only SVG inside an AddPicker product row — MacroBreakdown
  // (per-100 macros) is plain text spans, no icons. So an SVG count of 1 vs 0
  // is a faithful proxy for "added today" without depending on hashed CSS
  // module class names.
  await expect(loggedRow.locator('svg')).toHaveCount(1);
  await expect(unloggedRow.locator('svg')).toHaveCount(0);
});

test('[J-107] brand-new user has migration default goals visible in Settings', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'onb');

  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  const sheet = page.locator('.sheet');
  const defaults = { Protein: '180', Carbs: '240', Fat: '80', Kcal: '2400' };
  for (const [name, value] of Object.entries(defaults)) {
    const field = sheet.getByRole('spinbutton', { name, exact: true });
    await expect(field).toBeEnabled();
    await expect(field).toHaveValue(value);
  }
  await expect(sheet.getByText('2400 kcal from macros', { exact: true })).toBeVisible();
  await expect(page.getByText(/Heads up — your macros add up to/)).toHaveCount(0);
});

test('[J-108] first log persists across page reload (server actually received POST)', async ({
  page,
  request,
}) => {
  // A successful write updates the live cache. Reload also verifies durable
  // persistence: useFoodData starts empty and reads the saved row from the API.
  await signInFresh(page, request, 'onb');
  await seedProductAndLog(
    page,
    'E2E Onb Persist',
    { kcal: '300', protein: '20', carbs: '40', fat: '5' },
    '150',
  );

  // Capture the kcal value pre-reload for the post-reload comparison.
  // 150g × 300/100 = 450 kcal.
  const row = page.locator('.food-row').filter({ hasText: 'E2E Onb Persist' });
  await expect(row.getByText('450', { exact: true })).toBeVisible();

  await page.reload();

  // Home shell must come back signed-in (session token persisted) — sanity.
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();

  await expect(row).toHaveCount(1);
  await expect(row.getByText('450', { exact: true })).toBeVisible();
  await expect(row).toContainText('150g');
  await expect(page.getByText('No food logged')).toHaveCount(0);

  await expect(page.getByText('1950', { exact: true })).toBeVisible();
  await expect(page.getByText('450 kcal')).toBeVisible();
});
