import { expect, test, type Page } from '@playwright/test';
import { chooseInitialTheme, startSignIn, submitSignInCode } from './auth-helpers';
import { signInFresh } from './helpers';

// Never revoke the shared setup session.
test.use({ storageState: { cookies: [], origins: [] } });

async function storedSession(page: Page) {
  return page.evaluate(() => ({
    token: localStorage.getItem('kcal_session_token'),
    user: localStorage.getItem('kcal_user'),
  }));
}

async function triggerUnauthorized(page: Page) {
  await expect(page.getByText('No food logged')).toBeVisible();
  // A boot read may still complete after storage changes. Arm the listener
  // first and notify the app in the same turn as the replacement.
  const rejected = page.waitForResponse(response => response.status() === 401 &&
    response.request().headers().authorization === 'Bearer corrupt');
  await page.evaluate(() => {
    const key = 'kcal_session_token';
    localStorage.setItem(key, 'corrupt');
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage, newValue: 'corrupt' }));
  });
  await rejected;
  await expect(page.getByPlaceholder('you@example.com')).toBeVisible();
}

test('[J-097] 401 auto-logout returns a corrupt session to the landing page', async ({ page, request }) => {
  await signInFresh(page, request, 'logout');
  await triggerUnauthorized(page);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toHaveCount(0);
});

test('[J-098] 401 auto-logout clears both kcal_session_token and kcal_user', async ({ page, request }) => {
  await signInFresh(page, request, 'logout');
  const before = await storedSession(page);
  expect(before.token).toBeTruthy();
  expect(before.user).toBeTruthy();

  await triggerUnauthorized(page);
  expect(await storedSession(page)).toEqual({ token: null, user: null });
});

test('[J-099] Resend button shows "Resend in {n}s" and stays disabled during cooldown', async ({ page }) => {
  await startSignIn(page, `resend-cd-${Date.now()}@test.local`, 'tap');
  const resend = page.getByRole('button', { name: /^Resend in \d+s$/ });
  await expect(resend).toBeVisible();
  await expect(resend).toBeDisabled();
});

test('[J-100] Resend during cooldown does not POST /auth/request-code', async ({ page, request }) => {
  let requestCount = 0;
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/auth/request-code')) requestCount++;
  });
  const email = `resend-noop-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  expect(requestCount).toBe(1);

  // The browser suppresses physical clicks on a disabled button. Dispatch
  // directly to exercise the handler as well as the disabled state in J-099.
  const resend = page.getByRole('button', { name: /^Resend in \d+s$/ });
  await resend.dispatchEvent('click');
  await expect(resend).toBeDisabled();
  await submitSignInCode(page, request, email);
  await chooseInitialTheme(page);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
  expect(requestCount).toBe(1);
});

test('[J-101] "Use a different email" returns to email step and preserves the email value', async ({ page }) => {
  const email = `different-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  await page.getByRole('button', { name: 'Use a different email', exact: true }).tap();
  await expect(page.getByLabel('6-digit sign-in code')).toHaveCount(0);
  await expect(page.getByText(/CODE SENT/)).toHaveCount(0);
  const emailInput = page.getByPlaceholder('you@example.com');
  await expect(emailInput).toBeVisible();
  await expect(emailInput).toHaveValue(email);
  await expect(page.getByRole('button', { name: 'Send sign-in code' })).toBeEnabled();
});

test('[J-102] POST /auth/logout without bearer returns 401 unauthorized', async ({ request }) => {
  const response = await request.post('/auth/logout');
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: 'unauthorized' });
});

test('[J-103] Manual sign-out also clears kcal_user from localStorage', async ({ page, request }) => {
  await signInFresh(page, request, 'logout');
  const before = await storedSession(page);
  expect(before.token).toBeTruthy();
  expect(before.user).toBeTruthy();

  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  await page.getByRole('button', { name: 'Sign out', exact: true }).tap();
  await expect(page.getByPlaceholder('you@example.com')).toBeVisible();
  expect(await storedSession(page)).toEqual({ token: null, user: null });
});
