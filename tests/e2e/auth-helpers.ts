import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { VerifyCodeResponse } from '../../shared/types';

type StorageState = {
  origins: Array<{ localStorage: Array<{ name: string; value: string }> }>;
};

// Setup persists both shared users for API-only and cross-user fixtures.
export function tokenFrom(path: string): string {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as StorageState;
  const entry = parsed.origins[0]?.localStorage.find(
    (item) => item.name === 'kcal_session_token',
  );
  if (entry === undefined) throw new Error(`no session token in ${path}`);
  return entry.value;
}

export async function startSignIn(
  page: Page,
  email: string,
  interaction: 'click' | 'tap',
): Promise<void> {
  await page.goto('/');
  await requestSignInCode(page, email, interaction);
}

// OAuth login starts on the consent URL and must preserve its request ID.
export async function requestSignInCode(
  page: Page,
  email: string,
  interaction: 'click' | 'tap',
): Promise<void> {
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await page.getByRole('button', { name: 'Send sign-in code', exact: true })[interaction]();
  // The code lookup uses a separate HTTP client and could otherwise beat issuance.
  await expect(page.getByLabel('6-digit sign-in code')).toBeVisible();
}

export async function lastSignInCode(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.get(`/auth/test/last-code/${encodeURIComponent(email)}`);
  expect(res.status()).toBe(200);
  const { code } = await res.json() as { code: string };
  expect(code).toMatch(/^\d{6}$/);
  return code;
}

export async function submitSignInCode(
  page: Page,
  request: APIRequestContext,
  email: string,
): Promise<void> {
  const code = await lastSignInCode(request, email);
  // Login automatically submits when the sixth digit is filled.
  await page.getByLabel('6-digit sign-in code').fill(code);
}

// Only the tracker asks for a theme. OAuth sign-in goes straight to consent.
export async function chooseInitialTheme(page: Page, interaction: 'click' | 'tap' = 'tap'): Promise<void> {
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Choose your theme', exact: true })).toBeVisible();
  const themes = main.getByRole('group', { name: 'Themes', exact: true });
  await themes.getByRole('radio', { name: 'Carbon', exact: true }).locator('..')[interaction]();
  await main.getByRole('button', { name: 'Continue', exact: true })[interaction]();
}

export async function signInViaApi(request: APIRequestContext, email: string): Promise<VerifyCodeResponse> {
  const issued = await request.post('/auth/request-code', { data: { email } });
  expect(issued.status()).toBe(200);
  const code = await lastSignInCode(request, email);
  const verified = await request.post('/auth/verify-code', { data: { email, code } });
  expect(verified.status()).toBe(200);
  return verified.json();
}

// A suspended tab can receive both events after the other tab has signed
// out again. The final value alone would look like no session change.
export async function signedInThenOut(page: Page) {
  await page.evaluate(() => {
    const key = 'kcal_session_token';
    window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage, key, newValue: 'another-tab' }));
    window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage, key, oldValue: 'another-tab' }));
  });
}
