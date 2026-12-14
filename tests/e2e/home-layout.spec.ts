import { expect, test } from '@playwright/test';
import { readCycle, resume } from './app-refresh-helpers';
import { bootFood, finishFood, food, ORIGINAL, OTHER, TODAY } from './food-cache-helpers';
import { MAX_ENTRY_AMOUNT } from '../../shared/constraints';
import { longPress } from './helpers';
import { computeMacros } from '../../src/macros';

test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC' });

test('[J-607] a short landscape phone can reach the log and rotate with an unsaved amount', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  const state = await bootFood(page);
  try {
    const row = page.locator('.food-row').getByRole('button', { name: /Cache food/ });
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport({ ratio: .95 });
    await row.tap();
    const sheet = page.getByRole('dialog', { name: 'Edit entry' });
    const amount = sheet.getByRole('spinbutton', { name: 'Amount' });
    await amount.fill('123.5');
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(amount).toHaveValue('123.5');
    await page.setViewportSize({ width: 568, height: 320 });
    await expect(amount).toHaveValue('123.5');
    await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(row).toContainText('123.5g');
    await expect(page.getByText('124 kcal', { exact: true })).toBeVisible();
    const add = page.getByRole('button', { name: 'ADD FOOD' });
    await add.scrollIntoViewIfNeeded();
    await expect(add).toBeInViewport({ ratio: .95 });
  } finally { await finishFood(state); }
});

test('[J-608] large portions keep time, nutrition and all daily goals readable on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const state = await bootFood(page);
  try {
    const product = {
      ...ORIGINAL, name: 'A very long food name '.repeat(8).trim(), brand: 'A Long Brand '.repeat(8).trim(),
      per100: { kcal: 770, protein: 100, carbs: 125, fat: 99 },
    };
    const amount = 12345.6;
    state.rows.set(TODAY, [{ ...food(TODAY, product), amount, macros: computeMacros(product, amount) }]);
    await readCycle(page, () => resume(page));
    const row = page.locator('.food-row');
    await expect(row).toContainText('12345.6g');
    const time = await row.getByText('· 12:34', { exact: true }).boundingBox();
    const protein = await row.getByText('P12346', { exact: true }).boundingBox();
    if (!time || !protein) throw new Error('Missing time or protein value');
    expect.soft(time.x + time.width <= protein.x || time.y + time.height <= protein.y).toBe(true);
    await expect(page.getByText('12222', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect.soft(page.getByText('50', { exact: true })).toBeInViewport({ ratio: 1 });
    expect(await page.locator('#root').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally { await finishFood(state); }
});

for (const large of [false, true]) {
  const scenario = large ? 'maximum portions' : 'a connection reminder';
  test(`[J-608] the log and selection actions stay reachable with ${scenario}`, async ({ page }) => {
    const state = await bootFood(page, large ? null : 5);
    try {
      const first = food(TODAY);
      if (large) {
        first.product.per100 = { kcal: 2000, protein: 200, carbs: 200, fat: 200 };
        first.amount = MAX_ENTRY_AMOUNT;
        first.macros = computeMacros(first.product, first.amount);
      }
      const second = food(TODAY, OTHER, 2);
      state.rows.set(TODAY, [first, second, food(TODAY, ORIGINAL, 3)]);
      await readCycle(page, () => resume(page));
      const rows = page.locator('.food-row');
      await longPress(rows.first().getByRole('button', { name: /Cache food/ }));
      await rows.nth(1).getByRole('button', { name: /Other food/ }).tap();
      const bar = page.getByRole('group', { name: 'Selected entries' });
      const group = bar.getByRole('button', { name: 'Group 2 selected' });
      await expect(group).toBeVisible();
      await page.setViewportSize({ width: 320, height: large ? 568 : 501 });
      await bar.evaluate(async element => {
        await Promise.all(element.getAnimations().map(animation => animation.finished));
      });
      const kcal = String(Math.round(first.macros.kcal + second.macros.kcal));
      const total = await bar.getByText(kcal, { exact: true }).boundingBox();
      const action = await group.boundingBox();
      if (!total || !action) throw new Error('Expected selection totals and action');
      expect(total.x + total.width <= action.x || total.y + total.height <= action.y).toBe(true);
      await rows.last().scrollIntoViewIfNeeded();
      await expect(rows.last()).toBeInViewport({ ratio: .95 });
      await rows.last().getByRole('button', { name: /Cache food/ }).tap();
      await expect(bar.getByRole('button', { name: 'Group 3 selected' })).toBeVisible();
      const add = page.getByRole('button', { name: 'ADD FOOD' });
      await add.scrollIntoViewIfNeeded();
      await expect(add).toBeInViewport({ ratio: .95 });
    } finally { await finishFood(state); }
  });
}
