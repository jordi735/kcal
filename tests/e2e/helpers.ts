import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { chooseInitialTheme, startSignIn, submitSignInCode } from './auth-helpers';

// A side-channel goal save must use the same local day as the browser's
// authenticated history initialization, even on hosts far ahead of UTC.
export function browserTimeZone(page: Page) {
  return page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export async function localDate(page: Page, dayOffset = 0): Promise<string> {
  return page.evaluate((offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, dayOffset);
}

// Use with blank storageState. A unique account keeps absolute day totals
// and history isolated from fixtures shared by the rest of the suite.
export async function signInFresh(
  page: Page,
  request: APIRequestContext,
  emailPrefix: string,
  theme: 'choose' | 'saved' = 'choose',
): Promise<void> {
  const email = `${emailPrefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;
  await startSignIn(page, email, 'tap');
  await submitSignInCode(page, request, email);
  if (theme === 'choose') await chooseInitialTheme(page);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
}

export async function fillNutField(page: Page, label: string, value: string) {
  await page.locator('.sheet').getByRole('spinbutton', { name: label, exact: true }).fill(value);
}

// Wait for CSS animations before using sheet coordinates for gestures.
export async function settledSheetTop(page: Page): Promise<number> {
  const sheet = page.locator('.sheet');
  await expect(sheet).toBeVisible();
  return sheet.evaluate(async element => {
    await Promise.all(element.getAnimations().map(animation => animation.finished));
    return element.getBoundingClientRect().top;
  });
}

// The center of the backdrop is covered by the sheet. Use the exposed strip.
export async function tapBackdrop(page: Page) {
  await page.locator('.overlay').tap({ position: { x: 8, y: 8 } });
}

export async function swipe(
  page: Page, target: Locator, deltaY: number, end: 'touchEnd' | 'touchCancel' = 'touchEnd',
) {
  // Use real touch input so the browser handles native overflow scrolling.
  const box = await target.boundingBox();
  if (box === null) throw new Error('Swipe target has no bounding box');
  // Stay in the content gutter so an input cannot take over the gesture.
  const x = box.x + 10;
  const startY = box.y + box.height * (deltaY < 0 ? 0.75 : 0.3);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: startY }] });
    for (let step = 1; step <= 10; step++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x, y: startY + deltaY * step / 10 }],
      });
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    }
    await session.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] });
  } finally {
    await session.detach();
  }
}

// Most selection tests use the context-menu path directly. The demo also
// covers a stationary touch hold and the browser's subsequent click.
export async function longPress(locator: Locator) {
  await locator.dispatchEvent('contextmenu');
}

// Full AddPicker → NewProductForm → AmountPicker UI flow, stopping after the
// entry is logged. Used as per-test seeding in selection/tagging specs.
// `barcode` is optional — pass it to exercise the shared-catalog / adopt flow.
export async function seedProductAndLog(
  page: Page,
  name: string,
  macros: { kcal: string; protein: string; carbs: string; fat: string },
  amount: string,
  barcode?: string,
  options: { highQualityProtein?: boolean } = {},
) {
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  await page.getByRole('button', { name: 'Add New' }).tap();
  await page.getByPlaceholder('e.g. Peanut Butter').fill(name);
  if (barcode !== undefined) {
    await page.locator('.sheet').getByRole('textbox', { name: 'Barcode', exact: true }).fill(barcode);
  }
  await fillNutField(page, 'Kcal', macros.kcal);
  await fillNutField(page, 'Protein', macros.protein);
  await fillNutField(page, 'Carbs', macros.carbs);
  await fillNutField(page, 'Fat', macros.fat);
  if (options.highQualityProtein !== undefined) {
    const checkbox = page.locator('.sheet').getByRole('checkbox', { name: 'High-quality protein', exact: true });
    await expect(checkbox).not.toBeChecked();
    if (options.highQualityProtein) await checkbox.tap();
  }
  await page.getByRole('button', { name: /Save & Continue/ }).tap();
  // AmountPicker's sheet transitions in — sync on its heading before touching
  // the spinbutton, otherwise fill() fires against NewProductForm's inputs
  // that are briefly still mounted.
  await page.getByText('How much?').waitFor({ state: 'visible' });
  await page.getByRole('spinbutton').fill(amount);
  await page.getByRole('button', { name: /Add to day/ }).tap();
  // Wait for the new row to appear on the home list — confirms all sheets
  // have closed before the caller proceeds (e.g. to a second seed).
  await page.locator('.food-row').filter({ hasText: name }).waitFor({ state: 'visible' });
}
