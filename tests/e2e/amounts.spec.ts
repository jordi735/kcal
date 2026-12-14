import { expect, test, type Page } from '@playwright/test';
import { fillNutField, seedProductAndLog, signInFresh } from './helpers';

// Fresh users keep daily totals deterministic, including the journeys that
// deliberately seed existing entries to distinguish the portion from the day.
test.use({ storageState: { cookies: [], origins: [] } });

// AmountPicker amount controls, daily projections, and selected-portion values.
// General edit flows live in edit.spec.ts; Enter handlers in keyboard.spec.ts.

const MACROS = { kcal: '100', protein: '10', carbs: '10', fat: '2' };

function addSheet(page: Page) {
  return page.getByRole('dialog', { name: 'Add portion', exact: true });
}

function bumpButtons(page: Page) {
  const sheet = page.locator('.sheet');
  return {
    minus: sheet.getByRole('button', { name: 'Decrease amount by 10' }),
    plus: sheet.getByRole('button', { name: 'Increase amount by 10' }),
  };
}

// Fresh products have no recent portions, so the default quick amounts apply.
async function openAddAmountForNewProduct(
  page: Page,
  name: string,
  macros: typeof MACROS,
  unit: 'g' | 'ml' = 'g',
) {
  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  await page.getByRole('button', { name: 'Add New' }).tap();
  await page.getByPlaceholder('e.g. Peanut Butter').fill(name);
  if (unit === 'ml') await page.getByRole('button', { name: 'Millilitres', exact: true }).tap();
  await fillNutField(page, 'Kcal', macros.kcal);
  await fillNutField(page, 'Protein', macros.protein);
  await fillNutField(page, 'Carbs', macros.carbs);
  await fillNutField(page, 'Fat', macros.fat);
  const history = page.waitForResponse('**/entries/recent-amounts?*');
  await page.getByRole('button', { name: /Save & Continue/ }).tap();
  await expect(addSheet(page)).toBeVisible();
  expect(await (await history).json()).toEqual({ amounts: [] });
}

async function expectMacroRow(
  page: Page,
  label: 'Kcal' | 'Protein' | 'Carbs' | 'Fat',
  current: string,
  goal: number,
  unit: '' | 'g',
) {
  const row = page.getByRole('group', { name: 'Daily totals', exact: true })
    .getByText(label, { exact: true }).locator('..');
  const escaped = current.replace('.', '\\.');
  await expect(row).toHaveText(new RegExp(`${label}\\s*${escaped}\\s*/\\s*${goal}${unit}`));
}

async function expectPortion(page: Page, values: [string, string, string, string]) {
  const summary = page.getByRole('region', { name: 'This portion', exact: true });
  const labels = ['Kcal', 'Protein', 'Carbs', 'Fat'];
  await expect(summary).toBeVisible();
  for (const [index, label] of labels.entries()) {
    const definition = summary.getByText(label, { exact: true }).locator('..').locator('dd');
    await expect(definition).toHaveText(values[index]!);
  }
}

test('[J-087] default amount in add mode is 100 for a brand-new product', async ({ page, request }) => {
  await signInFresh(page, request, 'amount');

  await openAddAmountForNewProduct(page, 'E2E Default 100', MACROS);

  await expect(page.getByRole('spinbutton')).toHaveValue('100');
  await expectMacroRow(page, 'Kcal', '100', 2400, '');
  await expectPortion(page, ['100', '10.0 g', '10.0 g', '2.0 g']);
});

test('[J-088] plus button bumps amount +10 and the live kcal projection scales linearly', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'amount');

  await openAddAmountForNewProduct(page, 'E2E Plus Bump', MACROS);
  await expect(page.getByRole('spinbutton')).toHaveValue('100');

  await bumpButtons(page).plus.tap();

  await expect(page.getByRole('spinbutton')).toHaveValue('110');
  await expectMacroRow(page, 'Kcal', '110', 2400, '');
  await expectPortion(page, ['110', '11.0 g', '11.0 g', '2.2 g']);
});

test('[J-089] minus button decreases amount by 10 and the projection scales', async ({ page, request }) => {
  await signInFresh(page, request, 'amount');

  await openAddAmountForNewProduct(page, 'E2E Minus Bump', MACROS);
  await expect(page.getByRole('spinbutton')).toHaveValue('100');

  await bumpButtons(page).minus.tap();

  await expect(page.getByRole('spinbutton')).toHaveValue('90');
  await expectMacroRow(page, 'Kcal', '90', 2400, '');
  await expectPortion(page, ['90', '9.0 g', '9.0 g', '1.8 g']);
});

test('[J-090] minus button clamps amount at 1', async ({ page, request }) => {
  await signInFresh(page, request, 'amount');

  await openAddAmountForNewProduct(page, 'E2E Min Clamp', MACROS);

  await page.getByRole('spinbutton').fill('5');

  await bumpButtons(page).minus.tap();

  await expect(page.getByRole('spinbutton')).toHaveValue('1');
  await expectMacroRow(page, 'Kcal', '1', 2400, '');
  await expect(page.getByRole('group', { name: 'Daily totals', exact: true })
    .getByText('Kcal', { exact: true }).locator('..')).not.toHaveText(
    /Kcal\s*0\s*\//,
  );
});

test('[J-091] quick-value pill tap sets amount and updates the live projection', async ({ page, request }) => {
  await signInFresh(page, request, 'amount');

  await openAddAmountForNewProduct(page, 'E2E Quick Tap', MACROS);
  await expect(page.getByRole('spinbutton')).toHaveValue('100');

  await page.getByRole('button', { name: '150', exact: true }).tap();

  await expect(page.getByRole('spinbutton')).toHaveValue('150');
  await expectMacroRow(page, 'Kcal', '150', 2400, '');
  await expectPortion(page, ['150', '15.0 g', '15.0 g', '3.0 g']);
});

test('[J-092] recent-amounts replaces the DEFAULT [50,100,150,200,250] quick row', async ({ page, request }) => {
  await signInFresh(page, request, 'amount');

  // 175 is deliberately outside the default list.
  const name = 'E2E Quick History';
  await page.goto('/');
  await seedProductAndLog(page, name, MACROS, '175');

  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  const picker = page
    .locator('.sheet')
    .filter({ has: page.getByPlaceholder('Search products...') });
  await picker.getByText(name).first().tap();
  await page.getByText('How much?').waitFor({ state: 'visible' });

  await expect(page.getByRole('spinbutton')).toHaveValue('175');
  await expectPortion(page, ['175', '17.5 g', '17.5 g', '3.5 g']);
  await expectMacroRow(page, 'Kcal', '350', 2400, '');

  await expect(addSheet(page).getByRole('button', { name: /^\d+$/ })).toHaveText(['175']);
});

test('[J-093] add-mode AmountPicker shows the pencil but hides the trash (delete-entry is edit-only)', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'amount');

  await openAddAmountForNewProduct(page, 'E2E Add No Trash', MACROS);

  await expect(
    addSheet(page).getByRole('button', { name: 'Edit product', exact: true }),
  ).toHaveCount(1);
  await expect(
    addSheet(page).getByRole('button', { name: 'Delete entry', exact: true }),
  ).toHaveCount(0);
  await expect(addSheet(page).getByRole('button', { name: /Add to day/ })).toBeVisible();
  await expect(addSheet(page).getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
});

test('[J-094] protein/carbs/fat projections render with one-decimal formatting', async ({ page, request }) => {
  await signInFresh(page, request, 'amount');

  await openAddAmountForNewProduct(page, 'E2E Decimals', MACROS);
  await expect(page.getByRole('spinbutton')).toHaveValue('100');

  await expectMacroRow(page, 'Protein', '10.0', 180, 'g');
  await expectMacroRow(page, 'Carbs', '10.0', 240, 'g');
  await expectMacroRow(page, 'Fat', '2.0', 80, 'g');
});

test('[J-270] portion values stay separate from daily totals for fractional ml and blank input', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'portion-add');
  await seedProductAndLog(page, 'E2E Portion Existing', MACROS, '50');
  await openAddAmountForNewProduct(page, 'E2E Portion Drink', {
    kcal: '387', protein: '22.4', carbs: '13.3', fat: '0',
  }, 'ml');

  await expectPortion(page, ['387', '22.4 g', '13.3 g', '0.0 g']);
  await expectMacroRow(page, 'Kcal', '437', 2400, '');
  await expectMacroRow(page, 'Protein', '27.4', 180, 'g');

  const amount = addSheet(page).getByRole('spinbutton');
  await expect(amount.locator('..').getByText('ml', { exact: true })).toBeVisible();
  await amount.fill('33.3');
  await expectPortion(page, ['129', '7.5 g', '4.4 g', '0.0 g']);
  await expectMacroRow(page, 'Kcal', '179', 2400, '');
  await expectMacroRow(page, 'Protein', '12.5', 180, 'g');
  await expectMacroRow(page, 'Carbs', '9.4', 240, 'g');
  await expectMacroRow(page, 'Fat', '1.0', 80, 'g');

  // Blanking the field to retype keeps the last valid preview.
  await amount.fill('');
  await expect(amount).toHaveValue('');
  await expectPortion(page, ['129', '7.5 g', '4.4 g', '0.0 g']);
  await expectMacroRow(page, 'Protein', '12.5', 180, 'g');
  await amount.press('Tab');
  await expect(amount).toHaveValue('33.3');
});

test('[J-271] editing shows full portion nutrition and replaces the original in daily totals', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'portion-edit');
  await seedProductAndLog(page, 'E2E Portion Other Entry', MACROS, '50');
  const name = 'E2E Portion Edited Entry';
  await seedProductAndLog(page, name, MACROS, '100');

  const row = page.locator('.food-row').filter({ hasText: name });
  await row.getByRole('button', { name }).tap();
  const sheet = page.locator('.sheet').filter({ has: page.getByText('Edit entry', { exact: true }) });
  await expect(sheet).toBeVisible();
  await expectPortion(page, ['100', '10.0 g', '10.0 g', '2.0 g']);
  await expectMacroRow(page, 'Kcal', '150', 2400, '');
  await expectMacroRow(page, 'Protein', '15.0', 180, 'g');

  await sheet.getByRole('spinbutton').fill('200');
  await expectPortion(page, ['200', '20.0 g', '20.0 g', '4.0 g']);
  await expectMacroRow(page, 'Kcal', '250', 2400, '');
  await expectMacroRow(page, 'Protein', '25.0', 180, 'g');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('200g');
});
