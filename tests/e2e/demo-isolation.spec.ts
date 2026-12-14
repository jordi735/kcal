import { expect, test } from '@playwright/test';
import { chooseInitialTheme, signInViaApi, startSignIn, submitSignInCode } from './auth-helpers';
import { signInFresh } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

test('[J-618] explicitly choosing the default Carbon in the demo completes theme setup before sign-in', async ({ page, request }) => {
  const email = `demo-carbon-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  await page.getByRole('button', { name: 'Try demo', exact: true }).tap();
  await expect(page.getByRole('radio', { name: 'Carbon', exact: true })).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('kcal_theme'))).toBeNull();
  await chooseInitialTheme(page);
  await expect(page.getByRole('heading', { name: 'KCAL demo' })).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('kcal_theme'))).toBe('carbon');
  await page.getByRole('button', { name: 'Create account', exact: true }).tap();
  await submitSignInCode(page, request, email);
  await expect(page.getByText('No food logged')).toBeVisible();
});

test('[J-572] Create account resumes an unfinished sign-in without importing demo foods', async ({ page, request }) => {
  const email = `demo-resume-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  const code = page.getByLabel('6-digit sign-in code');
  await code.fill('12');

  await page.getByRole('button', { name: 'Try demo', exact: true }).tap();
  await chooseInitialTheme(page);
  await page.getByRole('button', { name: 'Expand Breakfast' }).tap();
  const oats = page.locator('.food-row').getByRole('button', { name: /Overnight oats/ });
  await oats.tap();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('spinbutton', { name: 'Amount' }).fill('175');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(oats).toContainText('175g');

  await page.getByRole('button', { name: 'Create account', exact: true }).tap();
  await expect(code).toBeFocused();
  await expect(code).toBeInViewport();
  await expect(code).toHaveValue('12');
  expect(await page.evaluate(() => [localStorage.getItem('kcal_session_token'), localStorage.getItem('kcal_user')]))
    .toEqual([null, null]);
  await submitSignInCode(page, request, email);
  await expect(page.getByText('No food logged')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exit demo' })).toHaveCount(0);
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  await expect(sheet.getByText(/Your library is empty/)).toBeVisible();
});

test('[J-622] another tab signing in replaces an unconfirmed demo preview with a fresh account picker', async ({ page, context, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo', exact: true }).tap();
  await page.getByRole('main').getByText('Paper', { exact: true }).tap();
  const next = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(next).toBeEnabled();

  const other = await context.newPage();
  try {
    const email = `demo-preview-${Date.now()}@test.local`;
    await startSignIn(other, email, 'tap');
    await submitSignInCode(other, request, email);
    await expect(page.getByRole('button', { name: 'Exit demo' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Choose your theme' })).toBeFocused();
    await expect(next).toBeDisabled();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('kcal_theme'))).toBeNull();

    await chooseInitialTheme(other);
    await expect(page.getByRole('main', { name: 'Home' })).toBeFocused();
    await expect(page.getByText('No food logged')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'KCAL demo' })).toHaveCount(0);
  } finally { await other.close(); }
});

test('[J-573] signing in from another tab discards the demo and its open editor across logout', async ({ page, context, request }) => {
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Try demo', exact: true });
  await start.tap();
  await chooseInitialTheme(page);
  await page.getByRole('button', { name: 'Expand Breakfast' }).tap();
  await page.locator('.food-row').getByRole('button', { name: /Overnight oats/ }).tap();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('spinbutton', { name: 'Amount' }).fill('325');

  const other = await context.newPage();
  await signInFresh(other, request, 'demo-tab', 'saved');
  await expect(page.getByText('No food logged')).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Exit demo' })).toHaveCount(0);
  await expect(other.getByText('No food logged')).toBeVisible();

  await other.getByRole('button', { name: 'Settings', exact: true }).tap();
  await other.locator('.sheet').getByRole('button', { name: 'Sign out', exact: true }).tap();
  await expect(start).toBeVisible();
  await expect(page.locator('.food-row')).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
});

test('[J-581] a guide opened in the demo survives sign-in in another tab', async ({ page, context, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo', exact: true }).tap();
  await chooseInitialTheme(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Connect ChatGPT or Claude' }).tap();
  await sheet.getByRole('button', { name: 'Claude', exact: true }).tap();
  await expect(sheet.getByRole('link', { name: 'Set up in Claude' })).toBeVisible();
  const other = await context.newPage();
  await signInFresh(other, request, 'demo-guide', 'saved');
  await expect(page).toHaveURL('/connect/claude');
  await expect(page.getByRole('link', { name: 'Set up in Claude' })).toBeVisible();
  await page.getByRole('link', { name: 'Open KCAL' }).tap();
  await expect(page.getByText('No food logged')).toBeVisible();
});

test('[J-581] sign-in during dismissal leaves the demo guide closed', async ({ page, context, request }) => {
  await page.clock.install({ time: new Date('2030-01-05T10:00:00Z') });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo', exact: true }).tap();
  await chooseInitialTheme(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Connect ChatGPT or Claude' }).tap();
  await sheet.getByRole('button', { name: 'Claude', exact: true }).tap();
  const other = await context.newPage();
  await other.goto('/');
  const session = await signInViaApi(request, `demo-guide-closed-${Date.now()}@test.local`);
  // Keep the dismissed Sheet mounted until the other tab completes sign-in.
  await page.clock.pauseAt(new Date('2030-01-05T10:01:00Z'));
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveJSProperty('inert', true);
  await other.evaluate(({ session_token, user }) => {
    localStorage.setItem('kcal_session_token', session_token);
    localStorage.setItem('kcal_user', JSON.stringify(user));
  }, session);
  await expect(page.getByRole('main', { name: 'Home' })).toBeVisible();
  await expect(page).toHaveURL('/');
});
