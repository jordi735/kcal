import { expect, test, type Page } from '@playwright/test';
import { isApiPath } from '../../shared/apiPrefixes';
import { resume } from './app-refresh-helpers';
import { chooseInitialTheme, signedInThenOut } from './auth-helpers';
import { THEMES } from '../../src/themes';
import { fillNutField, longPress, seedProductAndLog, swipe } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

async function openDemo(page: Page, theme: 'choose' | 'saved' = 'choose') {
  const requests: string[] = [];
  page.on('request', request => {
    const { pathname } = new URL(request.url());
    if (isApiPath(pathname)) requests.push(`${request.method()} ${pathname}`);
  });
  await page.clock.setFixedTime(new Date(2031, 4, 7, 16, 0));
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Try demo', exact: true });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.tap();
  if (theme === 'choose') await chooseInitialTheme(page);
  const title = page.getByRole('heading', { name: 'KCAL demo' });
  await expect(title).toBeFocused();
  await expect(title).toHaveAccessibleDescription('Log resets on exit.');
  await expect(page.getByText('Log resets on exit.')).toBeInViewport();
  await expect(page.getByRole('textbox', { name: 'Email' })).toHaveCount(0);
  const consumed = page.getByText('Consumed', { exact: true }).locator('..');
  await expect(consumed).toContainText('1167 kcal');
  return {
    start, consumed, requests, sheet: page.locator('.sheet'),
    async expectLocalOnly() {
      expect(await page.evaluate(() => [{ ...localStorage }, { ...sessionStorage }])).toEqual([{ kcal_theme: 'carbon' }, {}]);
      expect(requests).toEqual([]);
    },
  };
}

async function expandBreakfast(page: Page) {
  await page.getByRole('button', { name: 'Expand Breakfast', exact: true }).tap();
}

test('[J-620] demo previews stay local until Continue and a confirmed theme skips setup on return', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Try demo', exact: true });
  const title = page.getByRole('heading', { name: 'Choose your theme' });
  const next = page.getByRole('button', { name: 'Continue', exact: true });
  const exit = page.getByRole('button', { name: 'Exit demo' });
  const demo = page.getByRole('heading', { name: 'KCAL demo' });
  const paper = page.getByRole('group', { name: 'Themes' }).getByText('Paper', { exact: true });
  const email = page.getByRole('textbox', { name: 'Email', exact: true });

  await expect(title).toHaveCount(0);
  await email.fill('demo-draft@test.local');
  await start.tap();
  await expect(title).toBeFocused();
  await expect(title).toHaveAccessibleDescription('You can change this anytime in Settings → Themes.');
  await expect(page.getByRole('radio')).toHaveCount(THEMES.length);
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(email).toHaveCount(0);
  await expect(next).toBeDisabled();
  await expect(demo).toHaveCount(0);
  await paper.tap();
  await expect(page.getByRole('main')).toHaveCSS('color-scheme', 'light');
  await expect(exit).toBeInViewport({ ratio: .99 });
  await exit.tap();
  await expect(start).toBeFocused();
  await expect(email).toHaveValue('demo-draft@test.local');
  expect(await page.evaluate(() => localStorage.getItem('kcal_theme'))).toBeNull();

  await start.tap();
  await expect(next).toBeDisabled();
  await paper.tap();
  await next.tap();
  await expect(demo).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ kcal_theme: 'paper' });
  await page.reload();
  await start.tap();
  await expect(demo).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
});

test('[J-617] keyboard focus reveals the entire theme option and Exit demo discards the preview', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Try demo', exact: true });
  await start.press('Enter');
  await expect(page.getByRole('heading', { name: 'Choose your theme' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  for (let i = 1; i < THEMES.length; i++) {
    await page.keyboard.press('ArrowDown');
    const option = page.getByRole('radio').nth(i);
    await expect(option).toBeFocused();
    await expect(option.locator('..')).toBeInViewport({ ratio: .95 });
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Exit demo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(start).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('kcal_theme'))).toBeNull();
});

test('[J-570] a visitor can try the recorded yogurt example on a small phone and start over', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { start, sheet, consumed, expectLocalOnly } = await openDemo(page);
  const add = page.getByRole('button', { name: 'ADD FOOD', exact: true });
  await expect(add).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Create account' })).toBeInViewport({ ratio: 1 });
  await add.tap();
  await expect(sheet.getByRole('button', { name: /Scan barcode|Global/ })).toHaveCount(0);
  await expect(sheet.getByText('Salmon bowl')).toHaveCount(0);
  await sheet.getByLabel('Search products').fill('YOG gre');
  await sheet.getByRole('button', { name: /Greek yogurt/ }).tap();

  const amount = sheet.getByLabel('Amount', { exact: true });
  const totals = sheet.getByRole('group', { name: 'Daily totals' });
  await expect(amount).toHaveValue('100');
  await expect(totals).toContainText('1240/ 2100');
  const shortcut = sheet.getByRole('button', { name: '200', exact: true });
  await expect(shortcut).toBeInViewport({ ratio: .99 });
  await shortcut.tap();
  await expect(totals).toContainText('1313/ 2100');
  await expect(totals).toContainText('78.7/ 130g');
  await expect(totals).toContainText('160.4/ 242g');
  await expect(totals).toContainText('40.3/ 68g');
  await expect(sheet.getByRole('region', { name: 'This portion' }).locator('dd'))
    .toHaveText(['146', '20.0 g', '7.6 g', '4.0 g']);
  await expect(consumed).toContainText('1167 kcal');
  await sheet.getByRole('button', { name: 'Add to day' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(consumed).toContainText('1313 kcal');

  const yogurt = page.locator('.food-row').filter({ hasText: 'Greek yogurt' });
  await expect(yogurt).toContainText('200g');
  await expect(yogurt).toBeInViewport({ ratio: .99 });
  await yogurt.getByRole('button', { name: /Greek yogurt/ }).tap();
  await amount.fill('150');
  await expect(totals).toContainText('1277/ 2100');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(consumed).toContainText('1277 kcal');
  await page.getByRole('button', { name: /^T\s*6$/ }).tap();
  const breakfast = page.locator('.food-row').filter({ hasText: 'Overnight oats' });
  await expect(breakfast).toContainText('230g');
  await expect(breakfast).toBeInViewport({ ratio: .99 });
  await page.getByRole('button', { name: /^W\s*7$/ }).tap();
  await expect(consumed).toContainText('1277 kcal');
  await page.getByRole('button', { name: 'Exit demo' }).tap();
  await expect(start).toBeFocused();
  await start.press('Enter');
  await expect(consumed).toContainText('1167 kcal');
  await expect(yogurt).toHaveCount(0);
  await expectLocalOnly();
});

test('[J-627] demo searches keep the most recently logged food first without contacting the account API', async ({ page }) => {
  const { sheet, expectLocalOnly } = await openDemo(page);
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  await sheet.getByLabel('Search products').fill('chicken');
  await expect(sheet.getByText('2 results', { exact: true })).toBeVisible();
  await expect(sheet.getByText(/^Chicken /)).toHaveText(['Chicken wrap', 'Chicken curry & rice']);
  await expectLocalOnly();
});

test('[J-571] goals, weigh-ins and display choices stay in the demo and disappear on reload', async ({ page }) => {
  const { sheet, start, expectLocalOnly } = await openDemo(page);
  const toggle = page.getByRole('button', { name: 'High-quality protein', exact: true });
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(sheet.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Increase Kcal by 50' }).tap();
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('/ 2150', { exact: true })).toBeVisible();

  const weights = page.getByRole('button', { name: 'Weights', exact: true });
  await weights.tap();
  await expect(sheet.locator('.weight-row')).toHaveCount(8);
  await sheet.getByRole('button', { name: 'Add weight' }).tap();
  await sheet.getByLabel('Weight', { exact: true }).fill('74.3');
  await sheet.getByRole('button', { name: 'Add weigh-in' }).tap();
  const added = sheet.getByRole('button', { name: 'Edit weigh-in for 2031-05-07' });
  await expect(added).toContainText('74.3 kg');
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await expect(sheet).toHaveCount(0);
  await weights.tap();
  await expect(added).toContainText('74.3 kg');

  await page.reload();
  await expect(start).toBeVisible();
  await start.tap();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('/ 2100', { exact: true })).toBeVisible();
  await weights.tap();
  await expect(sheet.locator('.weight-row')).toHaveCount(8);
  await expect(added).toHaveCount(0);
  await expectLocalOnly();
});

test('[J-571] choosing a theme in the demo saves only the device theme', async ({ page }) => {
  const { sheet, start, requests } = await openDemo(page);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await sheet.getByRole('button', { name: 'Increase Kcal by 50' }).tap();
  await sheet.getByRole('button', { name: 'Themes', exact: true }).tap();
  const paper = sheet.getByRole('radio', { name: 'Paper', exact: true });
  await paper.locator('..').tap();
  await expect(paper).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
  await sheet.getByRole('button', { name: 'Back' }).tap();
  await expect(sheet.getByLabel('Kcal', { exact: true })).toHaveValue('2150');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Exit demo' }).tap();
  await page.reload();
  await start.tap();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
  await expect(page.getByText('/ 2100', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ kcal_theme: 'paper' });
  expect(requests).toEqual([]);
});

test('[J-574] visitors can expand breakfast, group lunch, explore another day and add a local food', async ({ page }) => {
  const { sheet, consumed, expectLocalOnly } = await openDemo(page);
  const rows = page.locator('.food-row');
  const todayDot = page.getByRole('button', { name: /^W\s*7$/ }).locator('div');
  const progress = await todayDot.evaluate(dot => dot.style.getPropertyValue('--dot-opacity'));
  expect(Number(progress)).toBeCloseTo(1167 / 2100);
  const breakfast = page.locator('.entry-group').filter({ hasText: 'Breakfast' });
  await expect(breakfast).toBeInViewport({ ratio: .99 });
  await expect(breakfast).toContainText('2 items');
  await expect(breakfast).toContainText('490');
  await expandBreakfast(page);
  await expect(rows.filter({ hasText: 'Overnight oats' })).toContainText('250g');
  await expect(rows.filter({ hasText: 'Oat latte' })).toContainText('250ml');
  await breakfast.getByRole('button', { name: 'Collapse Breakfast' }).tap();
  await longPress(rows.getByRole('button', { name: /Salmon bowl/ }));
  await rows.getByRole('button', { name: /Blueberries/ }).tap();
  await page.getByRole('button', { name: 'Group 2 selected' }).tap();
  await sheet.getByLabel('Group name').fill('Lunch');
  await sheet.getByRole('button', { name: 'Group items' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear selection' })).toHaveCount(0);
  const lunch = page.locator('.entry-group').filter({ hasText: 'Lunch' });
  await expect(lunch).toContainText('677');
  await breakfast.getByRole('button', { name: 'Mark Breakfast as eaten' }).tap();
  await expect(lunch.getByRole('button', { name: 'Mark Lunch as eaten' })).toBeVisible();
  await expandBreakfast(page);
  await expect(rows.getByRole('button', { name: 'Mark as not eaten' })).toHaveCount(2);
  await expect(consumed).toContainText('1167 kcal');
  expect(await todayDot.evaluate(dot => dot.style.getPropertyValue('--dot-opacity'))).toBe(progress);

  await page.getByRole('button', { name: /^T\s*6$/ }).tap();
  await expect(rows.filter({ hasText: 'Chicken curry & rice' })).toContainText('405g');
  await seedProductAndLog(page, 'Demo bread', { kcal: '250', protein: '9', carbs: '45', fat: '4' }, '80');
  await page.getByRole('button', { name: /^W\s*7$/ }).tap();
  await expect(breakfast).toContainText('490');
  await expect(lunch).toContainText('677');
  await expect(consumed).toContainText('1167 kcal');
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  await sheet.getByRole('button', { name: /Demo bread/ }).tap();
  await expect(sheet.getByLabel('Amount', { exact: true })).toHaveValue('80');
  await expectLocalOnly();
});

test('[J-575] rotating a phone leaves the sample log, Add Food and the return to sign-in reachable', async ({ page }) => {
  const { start, sheet, expectLocalOnly } = await openDemo(page);
  await expandBreakfast(page);
  await page.setViewportSize({ width: 568, height: 320 });
  const oats = page.locator('.food-row').getByRole('button', { name: /Overnight oats/ });
  await expect(oats).toBeInViewport({ ratio: .9 });
  await oats.tap();
  const amount = sheet.getByLabel('Amount', { exact: true });
  await expect(amount).toHaveValue('250');
  await expect(amount).toBeInViewport({ ratio: .99 });
  await expect(sheet.getByRole('group', { name: 'Daily totals' })).toBeInViewport({ ratio: .99 });
  // When the keyboard reduces the available height, allow scrolling
  // without stacking the recent buttons on top of the nutrition figures.
  await page.setViewportSize({ width: 568, height: 260 });
  const portion = await sheet.getByRole('region', { name: 'This portion' }).boundingBox();
  const quick = await sheet.getByRole('button', { name: '230', exact: true }).boundingBox();
  expect(portion && quick && quick.y >= portion.y + portion.height).toBe(true);
  await page.setViewportSize({ width: 568, height: 320 });
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Collapse Breakfast' }).tap();
  const add = page.getByRole('button', { name: 'ADD FOOD', exact: true });
  // Two strokes within the viewport cover the log without relying on inertia.
  const body = page.locator('body');
  await swipe(page, body, -220);
  await swipe(page, body, -220);
  await expect(add).toBeInViewport({ ratio: .99 });
  const exit = page.getByRole('button', { name: 'Exit demo' });
  await swipe(page, body, 220);
  await swipe(page, body, 220);
  await expect(exit).toBeInViewport({ ratio: .99 });
  await exit.tap();
  await expect(start).toBeFocused();
  await expect(start).toBeInViewport();
  await start.tap();
  await page.getByRole('button', { name: 'Create account' }).tap();
  await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Email', { exact: true })).toBeInViewport({ ratio: .99 });
  await expectLocalOnly();
});

test('[J-576] editing a demo food changes linked meals while replacing a food changes one entry', async ({ page }) => {
  const { sheet, consumed, expectLocalOnly } = await openDemo(page);
  await expandBreakfast(page);
  const oats = page.locator('.food-row').getByRole('button', { name: /Overnight oats/ });
  await oats.tap();
  await sheet.getByRole('button', { name: 'Edit product' }).tap();
  await expect(sheet.getByRole('button', { name: 'Scan barcode' })).toHaveCount(0);
  await fillNutField(page, 'Kcal', '160');
  await sheet.getByRole('button', { name: 'Save changes' }).tap();
  await expect(sheet.getByRole('group', { name: 'Daily totals' })).toContainText('1217/ 2100');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(consumed).toContainText('1217 kcal');

  await page.getByRole('button', { name: /^T\s*6$/ }).tap();
  await expect(oats).toContainText('230g');
  await expect(oats).toContainText('368');
  await oats.tap();
  const recent = sheet.getByRole('button', { name: '230', exact: true });
  const change = sheet.getByRole('button', { name: 'Change food' });
  await expect(recent).toBeVisible();
  await change.tap();
  await sheet.getByRole('button', { name: /Overnight oats/ }).tap();
  await expect(recent).toBeVisible();
  await change.tap();
  await sheet.getByRole('button', { name: /Milk/ }).tap();
  const amount = sheet.getByLabel('Amount', { exact: true });
  await expect(amount).toHaveValue('');
  await expect(sheet.getByRole('alert')).toHaveText('Enter at least 1 ml.');
  await amount.fill('250');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(page.locator('.food-row').filter({ hasText: 'Milk' })).toContainText('250ml');
  await expect(oats).toHaveCount(0);
  await page.getByRole('button', { name: /^W\s*7$/ }).tap();
  await expect(page.locator('.entry-group')).toContainText('540');
  await expandBreakfast(page);
  await expect(oats).toContainText('400');
  await expect(consumed).toContainText('1217 kcal');
  await expectLocalOnly();
});

test('[J-577] a phone that blocks site storage can still open and edit the demo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage blocked', 'SecurityError'); },
    });
  });
  const { sheet, consumed, start, requests } = await openDemo(page);
  await expandBreakfast(page);
  await page.locator('.food-row').getByRole('button', { name: /Overnight oats/ }).tap();
  await sheet.getByLabel('Amount', { exact: true }).fill('100');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(consumed).toContainText('957 kcal');
  await page.getByRole('button', { name: 'Exit demo' }).tap();
  await expect(start).toBeFocused();
  await start.tap();
  await page.getByRole('button', { name: 'Create account' }).tap();
  const email = page.getByLabel('Email', { exact: true });
  await email.fill('guest@example.invalid');
  await email.press('Enter');
  await expect(page.getByText('Allow site storage to sign in.')).toBeVisible();
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});

test('[J-578] keyboard visitors stay in the demo editor and can dismiss an unsaved portion', async ({ page }) => {
  const { sheet, consumed, expectLocalOnly } = await openDemo(page);
  await page.getByRole('button', { name: 'Expand Breakfast' }).press('Enter');
  const oats = page.locator('.food-row').getByRole('button', { name: /Overnight oats/ });
  await oats.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Edit entry' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(sheet.locator(':focus')).toHaveCount(1);
  const amount = sheet.getByLabel('Amount', { exact: true });
  await amount.fill('0.5');
  await amount.press('Enter');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(amount).toHaveAccessibleDescription('Enter at least 1 g.');
  await expect(amount).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('100');
  await expect(amount).toHaveValue('100');
  await expect(amount).toHaveAttribute('aria-invalid', 'false');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(oats).toBeFocused();
  await expect(oats).toContainText('250g');
  await expect(consumed).toContainText('1167 kcal');
  await expectLocalOnly();
});

test('[J-579] tabbing through the demo calendar only visits the displayed week', async ({ page }) => {
  await openDemo(page);
  const create = page.getByRole('button', { name: 'Create account' });
  await create.focus();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Previous week');
  for (const date of ['M 5', 'T 6', 'W 7', 'T 8', 'F 9', 'S 10', 'S 11', 'Next week']) {
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveAccessibleName(date);
    await expect(page.locator(':focus')).toBeInViewport({ ratio: .99 });
  }
});

test('[J-580] deleting a selected demo food clears selection and leaves the next row editable', async ({ page }) => {
  const { sheet, consumed, expectLocalOnly } = await openDemo(page);
  await expandBreakfast(page);
  const rows = page.locator('.food-row');
  await longPress(rows.getByRole('button', { name: /Overnight oats/ }));
  const selection = page.getByRole('group', { name: 'Selected entries' });
  await expect(selection).toContainText('1 selected');
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  await sheet.getByRole('button', { name: /Overnight oats/ }).tap();
  await sheet.getByRole('button', { name: 'Edit product' }).tap();
  await sheet.getByRole('button', { name: 'Delete product' }).tap();
  await sheet.getByRole('button', { name: 'Confirm delete' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(consumed).toContainText('817 kcal');
  await expect(page.locator('.entry-group')).toHaveCount(0);
  await expect(selection).toHaveCount(0);
  await rows.getByRole('button', { name: /Oat latte/ }).tap();
  await expect(sheet.getByLabel('Amount', { exact: true })).toHaveValue('250');
  await expectLocalOnly();
});

test('[J-582] recent portions and stepper buttons preserve decimals on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { sheet, expectLocalOnly } = await openDemo(page);
  const pickYogurt = async () => {
    await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
    await sheet.getByRole('button', { name: /Greek yogurt/ }).tap();
  };
  await pickYogurt();
  const amount = sheet.getByLabel('Amount', { exact: true });
  await amount.fill('100.2');
  await sheet.getByRole('button', { name: 'Add to day' }).tap();
  await expect(sheet).toHaveCount(0);
  await pickYogurt();
  await expect(amount).toHaveValue('100.2');
  const decimal = sheet.getByRole('button', { name: '100.2', exact: true });
  await expect(decimal).toBeVisible();
  await sheet.getByRole('button', { name: '100', exact: true }).tap();
  await expect(amount).toHaveValue('100');
  await decimal.tap();
  await expect(amount).toHaveValue('100.2');

  await amount.fill('123.45');
  await sheet.getByRole('button', { name: 'Increase amount by 10 g', exact: true }).tap();
  await expect(amount).toHaveValue('133.45');
  await sheet.getByRole('button', { name: 'Decrease amount by 10 g', exact: true }).tap();
  await expect(amount).toHaveValue('123.45');
  await expectLocalOnly();
});

test('[J-583] resuming a demo preserves edits without changing existing browser preferences', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kcal_theme', 'paper');
    localStorage.setItem('kcal_protein_display', 'high_quality');
  });
  await page.clock.install();
  const { sheet, consumed, requests } = await openDemo(page, 'saved');
  const display = page.getByRole('button', { name: 'High-quality protein', exact: true });
  await expect(display).toHaveAttribute('aria-pressed', 'false');
  await display.tap();
  await display.tap();
  await expandBreakfast(page);
  await page.locator('.food-row').getByRole('button', { name: /Overnight oats/ }).tap();
  await sheet.getByLabel('Amount', { exact: true }).fill('100');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(consumed).toContainText('957 kcal');
  await resume(page);
  await page.clock.runFor(250);
  await expect(consumed).toContainText('957 kcal');
  await expect(display).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Exit demo' }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({
    kcal_theme: 'paper', kcal_protein_display: 'high_quality',
  });
  expect(requests).toEqual([]);
});

test('[J-584] a first edit as recent portions arrive controls the preview and the next step', async ({ page }) => {
  const { sheet, consumed, expectLocalOnly } = await openDemo(page);
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  // Enter a portion in the same frame the default shortcuts are replaced.
  // A deferred prefill used to overwrite the calculation but leave the typed text.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const input = document.querySelector<HTMLInputElement>('.sheet input[aria-label="Amount"]');
      if (!input || !Array.from(document.querySelectorAll('.sheet button')).some(b => b.textContent === '230')) return;
      observer.disconnect();
      input.focus();
      input.value = '123.45';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await sheet.getByRole('button', { name: /Overnight oats/ }).tap();
  const amount = sheet.getByLabel('Amount', { exact: true });
  await expect(amount).toHaveValue('123.45');
  await expect(sheet.getByRole('region', { name: 'This portion' }).locator('dd').first()).toHaveText('173');
  await sheet.getByRole('button', { name: 'Increase amount by 10 g', exact: true }).tap();
  await expect(amount).toHaveValue('133.45');
  await sheet.getByRole('button', { name: 'Add to day' }).tap();
  await expect(consumed).toContainText('1354 kcal');
  await expectLocalOnly();
});

test('[J-585] keyboard focus stays in food and weight subviews until Escape dismisses the sheet', async ({ page }) => {
  const { sheet, expectLocalOnly } = await openDemo(page);
  await page.getByRole('button', { name: 'Expand Breakfast' }).press('Enter');
  const oats = page.locator('.food-row').getByRole('button', { name: /Overnight oats/ });
  await oats.press('Enter');
  await sheet.getByRole('button', { name: 'Change food', exact: true }).press('Enter');
  await expect(sheet.getByRole('heading', { name: 'Change food' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(oats).toBeFocused();

  const weights = page.getByRole('button', { name: 'Weights', exact: true });
  await weights.press('Enter');
  const add = sheet.getByRole('button', { name: 'Add weight' });
  await expect(add).toBeEnabled();
  await add.press('Enter');
  await expect(sheet.getByLabel('Weight', { exact: true })).toBeFocused();
  await sheet.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(sheet.getByRole('heading', { name: 'Weight history' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(weights).toBeFocused();
  await expectLocalOnly();
});

test('[J-586] a touch hold selects once and a vertical swipe scrolls without selecting', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  const { sheet, consumed, expectLocalOnly } = await openDemo(page);
  await expandBreakfast(page);
  const rows = page.locator('.food-row');
  const oats = rows.getByRole('button', { name: /Overnight oats/ });
  const selection = page.getByRole('group', { name: 'Selected entries' });
  const box = await oats.boundingBox();
  if (!box) throw new Error('The first demo food must be visible');
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: box.x + 24, y: box.y + 24 }],
    });
    await expect(selection).toContainText('1 selected');
    // Some mobile browsers also fire contextmenu during the same hold.
    await longPress(oats);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach();
  }
  await expect(sheet).toHaveCount(0);
  await expect(selection).toContainText('1 selected');
  await rows.getByRole('button', { name: /Oat latte/ }).tap();
  await expect(selection).toContainText('2 selected');
  await selection.getByRole('button', { name: 'Clear selection' }).tap();
  await expect(selection).toHaveCount(0);
  await swipe(page, oats, -170);
  await expect(rows.filter({ hasText: 'Blueberries' })).toBeInViewport({ ratio: .9 });
  await expect(selection).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  await expect(consumed).toContainText('1167 kcal');
  await expectLocalOnly();
});

test('[J-587] the first food prompt fits a short phone and logs only on the chosen day', async ({ page }) => {
  const { sheet, consumed, expectLocalOnly } = await openDemo(page);
  await page.setViewportSize({ width: 320, height: 501 });
  const tomorrow = page.getByRole('button', { name: /^T\s*8$/ });
  await tomorrow.tap();
  await expect(consumed).toContainText('0 kcal');
  const prompt = page.getByRole('button', { name: /^No food logged/ });
  await expect(prompt.getByText('Tap here to log your first item of the day.')).toBeInViewport({ ratio: .99 });
  await prompt.tap();
  await sheet.getByRole('button', { name: /Greek yogurt/ }).tap();
  await sheet.getByLabel('Amount', { exact: true }).fill('101.55');
  await sheet.getByRole('button', { name: 'Add to day' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(consumed).toContainText('74 kcal');
  await page.getByRole('button', { name: /^W\s*7$/ }).tap();
  await expect(consumed).toContainText('1167 kcal');
  await tomorrow.tap();
  await expect(page.locator('.food-row')).toContainText('101.55g');
  await expectLocalOnly();
});

test('[J-573] a suspended tab discards its demo even if the other tab already signed out', async ({ page }) => {
  const { start, sheet, expectLocalOnly } = await openDemo(page);
  await page.locator('.food-row').getByRole('button', { name: /Salmon bowl/ }).tap();
  await sheet.getByLabel('Amount', { exact: true }).fill('333');
  await signedInThenOut(page);
  await expect(start).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('');
  await expectLocalOnly();
});
