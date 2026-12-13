import { expect, test, type Page, type Request } from '@playwright/test';
import { lastSignInCode, startSignIn } from './auth-helpers';
import { signInFresh } from './helpers';

// Each test starts signed out. Revoking the shared session would break later tests.
test.use({ storageState: { cookies: [], origins: [] } });

test('[J-002] sign out clears the server session and returns to the landing page', async ({ page, request }) => {
  await signInFresh(page, request, 'signout');

  // Probe with the original bearer after logout to verify server revocation.
  const tokenBefore = await page.evaluate(() =>
    localStorage.getItem('kcal_session_token'),
  );
  expect(tokenBefore).toBeTruthy();

  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  await page.getByRole('button', { name: 'Sign out', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeInViewport();
  await expect(page.getByPlaceholder('you@example.com')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toHaveCount(0);

  const probe = await request.get('/entries?date=2024-01-01', {
    headers: { Authorization: `Bearer ${tokenBefore}` },
  });
  expect(probe.status()).toBe(401);
  expect(await probe.json()).toEqual({ error: 'unauthorized' });
});

// Change the last digit so the submitted code is always wrong.
function wrongFor(code: string): string {
  const last = code.slice(-1);
  const flipped = last === '9' ? '8' : String(Number(last) + 1);
  return code.slice(0, -1) + flipped;
}

test('[J-003] wrong code shows error and keeps user on the code step', async ({ page, request }) => {
  const email = 'wrongcode@test.local';
  await startSignIn(page, email, 'tap');

  const code = await lastSignInCode(request, email);
  const codeInput = page.getByLabel('6-digit sign-in code');
  await codeInput.fill(wrongFor(code));

  await expect(page.getByText('Invalid or expired code.')).toBeVisible();
  await expect(codeInput).toHaveValue('');
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toHaveCount(0);
});

test('[J-004] five wrong codes lock the input and reset to the email step', async ({ page, request }) => {
  const email = 'lock5@test.local';
  await startSignIn(page, email, 'tap');

  const code = await lastSignInCode(request, email);
  const wrong = wrongFor(code);
  const codeInput = page.getByLabel('6-digit sign-in code');

  // Wait for the first four retries to clear the field. The fifth removes it.
  for (let i = 0; i < 5; i++) {
    await codeInput.fill(wrong);
    if (i < 4) {
      await expect(codeInput).toHaveValue('');
    }
  }

  await expect(page.getByText('Too many attempts — request a new code.')).toBeVisible();
  await expect(page.getByPlaceholder('you@example.com')).toBeVisible();
  await expect(codeInput).toHaveCount(0);
});

test('[J-005] requesting a new code invalidates the previous one', async ({ page, request }) => {
  const email = `recode-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  const original = await lastSignInCode(request, email);

  // Independent draws can repeat the same digits. Use the API during the
  // resend cooldown and bound retries so a stuck issuer still fails the test.
  let replacement = original;
  for (let attempt = 0; attempt < 3 && replacement === original; attempt++) {
    const issued = await request.post('/auth/request-code', { data: { email } });
    expect(issued.status()).toBe(200);
    replacement = await lastSignInCode(request, email);
  }
  expect(replacement).not.toBe(original);

  const input = page.getByLabel('6-digit sign-in code');
  await input.fill(original);
  await expect(page.getByText('Invalid or expired code.')).toBeVisible();
  await expect(input).toHaveValue('');
  await input.fill(replacement);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
});

test('[J-006] unknown email reaches the code screen (no enumeration leak)', async ({ page, request }) => {
  const email = `unknown-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');

  await expect(page.getByText(/not found|no such account|unknown email/i)).toHaveCount(0);

  // The request-code status and body must match for both account states.
  const known = await request.post('/auth/request-code', { data: { email: 'e2e@test.local' } });
  const unknown = await request.post('/auth/request-code', {
    data: { email: `unknown-api-${Date.now()}@test.local` },
  });
  expect(known.status()).toBe(200);
  expect(unknown.status()).toBe(200);
  expect(await known.json()).toEqual({ ok: true });
  expect(await unknown.json()).toEqual({ ok: true });
});

test('[J-007] malformed email keeps the Send sign-in code button disabled', async ({ page }) => {
  await page.goto('/');
  const sendBtn = page.getByRole('button', { name: 'Send sign-in code', exact: true });
  await expect(sendBtn).toBeDisabled();

  const emailInput = page.getByPlaceholder('you@example.com');
  for (const malformed of ['notanemail', 'no-at-sign.com', '@nope.com', 'a@b']) {
    await emailInput.fill(malformed);
    await expect(sendBtn).toBeDisabled();
  }

  await emailInput.fill('valid@test.local');
  await expect(sendBtn).toBeEnabled();
});

// Detect even a brief verification attempt that resets the input before an assertion.
function trackVerificationRequests(page: Page) {
  const requests: Request[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/auth/verify-code') {
      requests.push(request);
    }
  });
  return requests;
}

test('[J-052] code auto-submits at exactly 6 digits, never at 5', async ({ page, request }) => {
  const email = `auto-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  const code = await lastSignInCode(request, email);

  const verifications = trackVerificationRequests(page);
  const codeInput = page.getByLabel('6-digit sign-in code');

  await codeInput.fill(code.slice(0, 5));
  await expect(codeInput).toHaveValue(code.slice(0, 5));
  expect(verifications).toHaveLength(0);

  // Now complete the 6th digit. fill() replaces, so refill the full code.
  await codeInput.fill(code);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
  expect(verifications).toHaveLength(1);
});

test('[J-053] code input strips non-digits before counting to 6', async ({ page, request }) => {
  const email = `strip-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  const code = await lastSignInCode(request, email);

  const verifications = trackVerificationRequests(page);
  const codeInput = page.getByLabel('6-digit sign-in code');
  // 5 digits + 1 letter — 6 chars total, 5 digits after the strip.
  const noisy = code.slice(0, 5) + 'a';
  await codeInput.fill(noisy);
  // Controlled re-render leaves only the stripped digits in the input.
  await expect(codeInput).toHaveValue(code.slice(0, 5));
  expect(verifications).toHaveLength(0);
});

test('[J-054] /auth/request-code normalizes email to lowercase', async ({ request }) => {
  const upper = `MixedCase-${Date.now()}@Test.LOCAL`;
  const lower = upper.toLowerCase();

  const issued = await request.post('/auth/request-code', { data: { email: upper } });
  expect(issued.ok()).toBeTruthy();

  const mixedCaseCode = await lastSignInCode(request, upper);
  expect(await lastSignInCode(request, lower)).toBe(mixedCaseCode);
});

test('[J-055] /auth/verify-code rejects malformed code body with 400 invalid_or_expired_code', async ({ request }) => {
  // server/routes/auth.ts's body validator requires LOGIN_CODE_RE
  // (/^\d{6}$/) on the code field AND bounded isEmail on the email field. Each
  // case below trips a different branch and must surface the same opaque
  // error code — never leak which field was malformed.
  const email = `verify-${Date.now()}@test.local`;
  const cases: Array<Record<string, unknown>> = [
    { email, code: '12345' },                   // 5 digits
    { email, code: '1234567' },                 // 7 digits
    { email, code: '12345a' },                  // contains letter
    { email },                                  // missing code field
    { email, code: '' },                        // empty string
    { email: 'not-an-email', code: '123456' },  // bad email shape
  ];
  for (const data of cases) {
    const r = await request.post('/auth/verify-code', { data });
    expect(r.status()).toBe(400);
    expect(await r.json()).toEqual({ error: 'invalid_or_expired_code' });
  }
});

test('[J-056] authMiddleware rejects missing/invalid bearer with 401 unauthorized', async ({ request }) => {
  // server/auth.ts has four rejection branches. All four MUST
  // surface as the same opaque 401 — `{ error: 'unauthorized' }` — never
  // leak the internal reason ('missing_bearer' / 'empty_token' /
  // 'invalid_session') to the client.
  const cases: Array<{ label: string; opts: Parameters<typeof request.get>[1] }> = [
    { label: 'no Authorization header', opts: undefined },
    { label: 'Bearer with empty token', opts: { headers: { Authorization: 'Bearer ' } } },
    { label: 'Bearer with bogus token', opts: { headers: { Authorization: 'Bearer not-a-real-token' } } },
    { label: 'wrong scheme (Basic)', opts: { headers: { Authorization: 'Basic some-base64' } } },
  ];
  for (const { label, opts } of cases) {
    const r = await request.get('/entries?date=2024-01-01', opts);
    expect(r.status(), label).toBe(401);
    expect(await r.json(), label).toEqual({ error: 'unauthorized' });
  }
});
