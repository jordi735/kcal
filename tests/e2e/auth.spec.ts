import { expect, test, type Page, type Request } from '@playwright/test';
import { chooseInitialTheme, lastSignInCode, signedInThenOut, signInViaApi, startSignIn } from './auth-helpers';
import { deferred, frame } from './app-refresh-helpers';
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
  const revoked = page.waitForResponse(response => new URL(response.url()).pathname === '/auth/logout'
    && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Sign out', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeInViewport();
  await expect(page.getByPlaceholder('you@example.com')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toHaveCount(0);

  expect((await revoked).status()).toBe(200);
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
  await expect(codeInput).toBeFocused();
  await codeInput.fill(wrongFor(code));

  await expect(page.getByText('Invalid or expired code.')).toBeVisible();
  await expect(codeInput).toHaveValue('');
  await expect(codeInput).toBeFocused();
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
  await chooseInitialTheme(page);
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
  await chooseInitialTheme(page);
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
  // A second non-digit does not change the stored value. It still has to
  // leave the last slot available for the final digit.
  await expect(codeInput).toHaveValue(code.slice(0, 5));
  await codeInput.press('a');
  expect(await codeInput.inputValue()).toBe(code.slice(0, 5));
  expect(verifications).toHaveLength(0);
  await codeInput.press(code.slice(-1));
  await chooseInitialTheme(page);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
  expect(verifications).toHaveLength(1);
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

test('[J-588] sending a code locks its address until delivery succeeds or fails', async ({ page, request }) => {
  const email = `pending-code-${Date.now()}@test.local`;
  const release = deferred();
  await page.route('**/auth/request-code', async route => {
    await release.promise;
    await route.fulfill({ status: 500, json: { error: 'internal_error' } });
  }, { times: 1 });
  await page.goto('/');
  const field = page.getByRole('textbox', { name: 'Email', exact: true });
  await field.fill(email);
  const sent = page.waitForRequest('**/auth/request-code');
  await field.press('Enter');
  try {
    expect((await sent).postDataJSON()).toEqual({ email });
    await expect(field).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeDisabled();
  } finally {
    release.resolve();
  }
  await expect(page.getByRole('alert')).toHaveText('Could not send code');
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue(email);
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeEnabled();
  await field.press('Enter');
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  const code = await lastSignInCode(request, email);
  await page.getByLabel('6-digit sign-in code').fill(code);
  await chooseInitialTheme(page);
  await expect(page.getByText('No food logged')).toBeVisible();
});

test('[J-588] resending cannot race verification or change the address in flight', async ({ page, request }) => {
  await page.clock.install();
  const email = `pending-resend-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  await page.clock.runFor(31_000);
  const code = page.getByLabel('6-digit sign-in code');
  await code.fill('12');
  const release = deferred();
  await page.route('**/auth/request-code', async route => {
    await release.promise;
    await route.continue();
  });
  const sent = page.waitForRequest('**/auth/request-code');
  await page.getByRole('button', { name: 'Resend code', exact: true }).tap();
  try {
    expect((await sent).postDataJSON()).toEqual({ email });
    await expect(code).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Use a different email' })).toBeDisabled();
  } finally {
    release.resolve();
  }
  await expect(page.getByText('A new code was sent.')).toBeVisible();
  await expect(code).toHaveValue('');
  await expect(code).toBeFocused();
  await code.fill(await lastSignInCode(request, email));
  await chooseInitialTheme(page);
  await expect(page.getByText('No food logged')).toBeVisible();
});

test('[J-589] delayed timers count elapsed time for resend and verification limits', async ({ page }) => {
  await page.clock.install();
  await startSignIn(page, `elapsed-${Date.now()}@test.local`, 'tap');
  const input = page.getByLabel('6-digit sign-in code');
  await expect(input).toBeFocused();
  // Only one callback runs on wake, as in a suspended mobile browser.
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('button', { name: 'Resend code', exact: true })).toBeEnabled();
  await page.route('**/auth/verify-code', route => route.fulfill({
    status: 429, headers: { 'Retry-After': '60' }, json: { error: 'too_many_requests' },
  }));
  await input.fill('123456');
  await expect(page.getByText(/Too many attempts. Try again in/)).toBeVisible();
  await page.clock.fastForward(40_000);
  await expect(input).toBeDisabled();
  await page.clock.fastForward(21_000);
  await expect(input).toBeEnabled();
  await expect(page.getByText('You can try again now.')).toBeVisible();
});

test('[J-595] a storage quota failure at sign-in leaves no partial session', async ({ page, request }) => {
  const email = `storage-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'kcal_user') throw new DOMException('Storage full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  });
  const input = page.getByLabel('6-digit sign-in code');
  await input.fill(await lastSignInCode(request, email));
  await expect(input).toHaveValue('');
  expect(await page.evaluate(() => ['kcal_session_token', 'kcal_user'].map(key => localStorage.getItem(key) === null)))
    .toEqual([true, true]);
  await expect(page.getByRole('alert')).toContainText('storage');
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toHaveCount(0);
});

for (const step of ['request-code', 'verify-code'] as const) {
  test(`[J-592] a stale sign-in form cannot send ${step} after another tab signs in`, async ({ page, request }) => {
    const email = `first-${Date.now()}@test.local`;
    const next = await signInViaApi(request, `replacement-${Date.now()}@test.local`);
    let code = '';
    if (step === 'verify-code') {
      await startSignIn(page, email, 'tap');
      code = await lastSignInCode(request, email);
    } else {
      await page.goto('/');
      await page.getByLabel('Email', { exact: true }).fill(email);
    }
    const sent: string[] = [];
    page.on('request', req => {
      if (new URL(req.url()).pathname === `/auth/${step}`) sent.push(step);
    });
    // Another tab has updated storage but its event is still queued.
    await page.evaluate(({ session_token, user }) => {
      localStorage.setItem('kcal_session_token', session_token);
      localStorage.setItem('kcal_user', JSON.stringify(user));
    }, next);
    if (step === 'verify-code') await page.getByLabel('6-digit sign-in code').fill(code);
    else await page.getByRole('button', { name: 'Send sign-in code' }).tap();

    await chooseInitialTheme(page);
    await expect(page.getByText('No food logged')).toBeVisible();
    expect(sent).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('kcal_session_token'))).toBe(next.session_token);
    await page.getByRole('button', { name: 'Settings', exact: true }).tap();
    await expect(page.locator('.sheet')).toContainText(next.user.email);
  });
}

test('[J-592] queued sign-in and logout events invalidate an older pending verification', async ({ page, request }) => {
  const email = `pending-verify-${Date.now()}@test.local`;
  await startSignIn(page, email, 'tap');
  const verified = deferred();
  const release = deferred();
  await page.route('**/auth/verify-code', async route => {
    const response = await route.fetch();
    verified.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  const response = page.waitForResponse('**/auth/verify-code');
  try {
    await page.getByLabel('6-digit sign-in code').fill(await lastSignInCode(request, email));
    await verified.promise;
    // The suspended page sees both changes when storage is already empty.
    await signedInThenOut(page);
  } finally { release.resolve(); }
  await (await response).finished();
  await frame(page);
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('kcal_session_token'))).toBeNull();
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toHaveCount(0);
});
