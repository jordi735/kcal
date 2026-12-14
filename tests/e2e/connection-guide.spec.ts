import { expect, test } from '@playwright/test';
import { background, foreground } from './app-refresh-helpers';
import { chooseInitialTheme, requestSignInCode, submitSignInCode } from './auth-helpers';
import { beginOAuth, approveOAuth, BrowserOAuth, ORIGIN } from './oauth-helpers';

test.use({ storageState: { cookies: [], origins: [] } });

test('[J-567] the FAQ opens the selected guide and shares only public instructions', async ({ page }) => {
  await page.clock.install();
  const copied: string[] = [];
  await page.exposeFunction('recordCopy', (value: string) => { copied.push(value); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (window as Window & typeof globalThis & { recordCopy: (value: string) => void }).recordCopy },
    });
  });
  await page.goto('/?unrelated=private#fragment');
  const faq = page.getByRole('region', { name: 'FAQ' });
  await faq.getByRole('button', { name: 'How do I connect ChatGPT or Claude?' }).tap();
  await faq.getByRole('button', { name: 'Claude', exact: true }).tap();
  const guide = page.getByRole('region', { name: 'Connection guide' });
  await expect(guide).toBeFocused();
  await expect(guide.getByRole('button', { name: 'Claude', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(guide.locator('ol')).toContainText('Review both permissions and choose Allow read and write.');
  await expect(guide.getByRole('link', { name: 'Open guide in a new tab' })).toHaveAttribute('href', '/connect/claude');
  await guide.getByRole('button', { name: 'Copy guide link' }).tap();
  await expect.poll(() => copied).toEqual([`${ORIGIN}/connect/claude`]);
  await expect(guide.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(guide.getByRole('button', { name: 'Copy guide link' })).toBeVisible();
  await page.getByRole('button', { name: 'Hide connection guide' }).tap();
  await expect(guide).toBeHidden();

  await page.goto('/connect/claude');
  await expect(page.getByRole('link', { name: 'Set up in Claude' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open guide in a new tab' })).toHaveCount(0);
  await page.getByRole('button', { name: 'ChatGPT', exact: true }).tap();
  await expect(page).toHaveURL('/connect/chatgpt');
  await page.reload();
  await expect(page.locator('ol')).toContainText('Review both permissions and choose Allow read and write to connect.');
  await page.getByText('Asked for a client ID or scopes?', { exact: true }).tap();
  await expect(page.getByText('If you see a Scopes field, paste both required scopes.')).toBeVisible();
  await expect(page.locator('details[open] code')).toHaveText(['kcal:read kcal:write']);
  await page.getByRole('button', { name: 'Copy scopes' }).tap();
  await page.getByRole('button', { name: 'Copy prompt' }).tap();
  await expect.poll(() => copied).toEqual([
    `${ORIGIN}/connect/claude`, 'kcal:read kcal:write',
    'Show my KCAL totals for today. If my log is empty, ask about my first meal.',
  ]);
  await page.getByRole('link', { name: 'Open KCAL' }).tap();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Track macros.');
});

test('[J-568] signing in through OAuth in another tab keeps the chosen setup guide available', async ({ page, context, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How to connect KCAL' }).tap();
  await page.getByRole('button', { name: 'Claude', exact: true }).tap();

  // An unsuccessful local sign-in leaves the chosen guide open. A subsequent
  // OAuth login in a different tab should still keep that guide available.
  await requestSignInCode(page, `guide-retry-${Date.now()}@test.local`, 'tap');
  await page.route('**/auth/verify-code', route => route.fulfill({
    status: 400, json: { error: 'invalid_or_expired_code' },
  }));
  await page.getByLabel('6-digit sign-in code').fill('123456');
  await expect(page.getByText('Invalid or expired code.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Set up in Claude' })).toBeVisible();

  const authPage = await context.newPage();
  const email = `guide-oauth-${Date.now()}@test.local`;
  const client = await beginOAuth(authPage, new BrowserOAuth('none', 'kcal:read kcal:write'));
  await requestSignInCode(authPage, email, 'tap');
  await submitSignInCode(authPage, request, email);
  await approveOAuth(authPage, client);
  await authPage.close();

  await expect(page.getByRole('link', { name: 'Set up in Claude' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open KCAL' })).toBeVisible();
  await expect(page).toHaveURL('/connect/claude');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Set up in Claude' })).toBeVisible();
  await page.getByRole('link', { name: 'Open KCAL' }).tap();
  await chooseInitialTheme(page);
  await expect(page.getByRole('button', { name: 'ADD FOOD', exact: true })).toBeVisible();
});

test('[J-569] setup demos respect reduced motion, allow manual steps and reset between providers', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/connect/chatgpt');
  for (const app of ['ChatGPT', 'Claude']) {
    await page.getByRole('button', { name: app, exact: true }).tap();
    await expect(page.getByRole('figure')).toHaveCount(0);
    await page.setViewportSize({ width: 568, height: 320 });
    await page.getByRole('button', { name: 'Watch setup demo' }).tap();
    const demo = page.getByRole('figure', { name: `${app} setup demo` });
    await expect(demo).toBeInViewport({ ratio: .5 });
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(demo.getByRole('button', { name: 'Play setup demo', exact: true })).toBeVisible();
    await expect(demo.getByRole('button', { name: 'Previous setup step' })).toBeDisabled();
    for (let step = 1; step <= 4; step++) {
      await expect(demo.getByText(`${step} / 4`)).toBeVisible();
      expect(await demo.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      if (step === 3) {
        await expect(demo.getByText('Allow read and write', { exact: true })).toBeVisible();
        await expect(demo.getByText('Sign in, review both permissions and choose Allow read and write.')).toBeVisible();
      }
      if (step < 4) await demo.getByRole('button', { name: 'Next setup step' }).tap();
    }
    await demo.getByRole('button', { name: 'Replay setup demo' }).tap();
    await demo.getByRole('button', { name: 'Pause setup demo' }).tap();
    await expect(demo.getByText('1 / 4')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Hide setup demo' }).tap();
  await expect(page.getByRole('figure')).toHaveCount(0);
});

test('[J-569] a playing setup demo advances and pauses when motion preferences change', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/connect/claude');
  await page.getByRole('button', { name: 'Watch setup demo' }).tap();
  const demo = page.getByRole('figure', { name: 'Claude setup demo' });
  await expect(demo).toBeInViewport({ ratio: .5 });
  await expect(demo.getByRole('button', { name: 'Pause setup demo' })).toBeVisible();
  // Let the intersection observer start playback before advancing its clock.
  await page.clock.runFor(4500);
  await expect(demo.getByText('2 / 4')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(demo.getByRole('button', { name: 'Play setup demo', exact: true })).toBeVisible();
  await page.clock.runFor(5000);
  await expect(demo.getByText('2 / 4')).toBeVisible();
  await demo.getByRole('button', { name: 'Play setup demo', exact: true }).tap();
  await page.clock.runFor(4500);
  await expect(demo.getByText('3 / 4')).toBeVisible();
});

test('[J-604] a setup walkthrough holds its step while the tab is hidden', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/connect/chatgpt');
  await page.getByRole('button', { name: 'Watch setup demo' }).tap();
  const demo = page.getByRole('figure', { name: 'ChatGPT setup demo' });
  await expect(demo).toBeInViewport({ ratio: .5 });
  await page.clock.runFor(4500);
  await expect(demo.getByText('2 / 4')).toBeVisible();
  await background(page);
  await page.clock.runFor(9_000);
  await expect(demo.getByText('2 / 4')).toBeVisible();
  await foreground(page);
  await page.clock.runFor(4500);
  await expect(demo.getByText('3 / 4')).toBeVisible();
  await demo.getByRole('button', { name: 'Pause setup demo' }).tap();
  await background(page);
  await foreground(page);
  await page.clock.runFor(4500);
  await expect(demo.getByText('3 / 4')).toBeVisible();
});

test('[J-604] pausing just before a setup step ends cancels that step immediately', async ({ page }) => {
  await page.clock.install({ time: new Date('2030-01-07T12:00:00Z') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/connect/chatgpt');
  await page.getByRole('button', { name: 'Watch setup demo' }).tap();
  const demo = page.getByRole('figure', { name: 'ChatGPT setup demo' });
  await expect(demo).toBeInViewport({ ratio: .5 });
  await page.clock.pauseAt(new Date('2030-01-07T12:01:00Z'));
  // Capture the active step's deadline independently of rendering time.
  await page.evaluate(() => {
    const timers: Window = window;
    const schedule = timers.setTimeout.bind(timers);
    timers.setTimeout = (handler, delay, ...args) => {
      if (delay === 4000) document.body.dataset.deadline = String(Date.now() + delay);
      return schedule(handler, delay, ...args);
    };
  });
  await demo.getByRole('button', { name: 'Play setup demo' }).dispatchEvent('click');
  // IntersectionObserver can report visibility after the first clock tick.
  // Wait for playback to schedule the step before moving to its final millisecond.
  await expect.poll(async () => {
    await page.clock.runFor(100);
    return page.evaluate(() => document.body.dataset.deadline);
  }).toBeDefined();
  const remaining = await page.evaluate(() => Number(document.body.dataset.deadline) - Date.now());
  expect(remaining).toBeGreaterThan(1);
  await page.clock.runFor(remaining - 1);
  await demo.getByRole('button', { name: 'Pause setup demo' }).dispatchEvent('click');
  await expect(demo.getByRole('button', { name: 'Play setup demo' })).toBeVisible();
  await page.clock.runFor(100);
  await expect(demo.getByText('1 / 4')).toBeVisible();
});
