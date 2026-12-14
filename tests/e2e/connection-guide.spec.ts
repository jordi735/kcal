import { expect, test, type Page } from '@playwright/test';
import { deferred, frame } from './app-refresh-helpers';
import { signInFresh } from './helpers';
import { chooseInitialTheme, requestSignInCode, submitSignInCode } from './auth-helpers';
import { beginOAuth, approveOAuth, BrowserOAuth, ORIGIN } from './oauth-helpers';

test.use({ storageState: { cookies: [], origins: [] } });

async function installClipboard(page: Page, write: (value: string) => void | Promise<void>) {
  await page.exposeFunction('recordCopy', write);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (window as Window & typeof globalThis & { recordCopy: (value: string) => Promise<void> }).recordCopy },
    });
  });
}

test('[J-567] the FAQ opens the selected guide and shares only public instructions', async ({ page }) => {
  await page.clock.install();
  const copied: string[] = [];
  await installClipboard(page, value => { copied.push(value); });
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
  await expect(page.locator('ol')).toContainText('Review both permissions and choose Allow read and write.');
  await page.getByText('Asked for a client ID or scopes?', { exact: true }).tap();
  await expect(page.getByText('If you see a Scopes field, paste both required scopes.')).toBeVisible();
  await expect(page.locator('details[open] code')).toHaveText(['kcal:read kcal:write']);
  await page.getByRole('button', { name: 'Copy scopes' }).tap();
  // At this width a shorter success label could move the button up a line.
  await page.setViewportSize({ width: 480, height: 820 });
  const prompt = page.getByRole('listitem').last();
  const copy = prompt.getByRole('button', { name: 'Copy prompt' });
  await copy.scrollIntoViewIfNeeded();
  const before = await copy.boundingBox();
  await copy.tap();
  const copiedPrompt = prompt.getByRole('button', { name: 'Copied', exact: true });
  await expect(copiedPrompt).toBeVisible();
  expect(await copiedPrompt.boundingBox()).toEqual(before);
  await expect.poll(() => copied).toEqual([
    `${ORIGIN}/connect/claude`, 'kcal:read kcal:write',
    'Show my KCAL totals for today. If my log is empty, ask about my first meal.',
  ]);
  await page.getByRole('link', { name: 'Open KCAL' }).tap();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Track macros.');
});

test('[J-567] a slow clipboard keeps keyboard focus in the guide and ignores repeated activation', async ({ page }) => {
  const pending = deferred();
  const copied: string[] = [];
  await installClipboard(page, value => {
    copied.push(value);
    return pending.promise;
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo', exact: true }).tap();
  await chooseInitialTheme(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Connect ChatGPT or Claude' }).tap();
  const copy = sheet.getByRole('button', { name: 'Copy URL' });
  await copy.focus();
  await page.keyboard.press('Enter');
  await expect(copy).toBeDisabled();
  await frame(page);
  await page.keyboard.press('Enter');
  pending.resolve();
  await expect(sheet.getByRole('button', { name: 'Copied', exact: true })).toBeFocused();
  expect(copied).toEqual(['https://usekcal.com/mcp']);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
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

test('[J-569] the desktop guide expands and collapses with its toggle in view and hidden controls out of reach', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: /^(How to connect KCAL|Hide connection guide)$/ });
  await toggle.scrollIntoViewIfNeeded();
  const guide = page.getByRole('region', { name: 'Connection guide' });

  // Sample the disclosure itself so the page's smooth scroll cannot mask a jump.
  for (const opening of [true, false]) {
    const sizes = await toggle.evaluate(async (button: HTMLButtonElement) => {
      const panel = document.getElementById(button.getAttribute('aria-controls')!)!;
      const height = () => panel.getBoundingClientRect().height;
      const start = height();
      button.click();
      await new Promise(requestAnimationFrame);
      const slide = panel.getAnimations().find(
        motion => motion instanceof CSSTransition && motion.transitionProperty === 'grid-template-rows',
      );
      if (!slide?.effect) throw new Error('Expected the guide to change height gradually');
      slide.pause();
      slide.currentTime = Number(slide.effect.getComputedTiming().duration) / 2;
      const middle = height();
      const inert = panel.inert;
      slide.finish();
      return { start, middle, end: height(), inert };
    });
    expect(sizes.middle).toBeGreaterThan(opening ? sizes.start : sizes.end);
    expect(sizes.middle).toBeLessThan(opening ? sizes.end : sizes.start);
    expect(sizes.inert).toBe(!opening);
    if (opening) {
      await expect(guide).toBeFocused();
      await expect(guide.getByRole('textbox', { name: 'Server URL' })).toBeInViewport();
      await expect(toggle).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Tab');
      await expect(guide.getByRole('button', { name: 'ChatGPT', exact: true })).toBeFocused();
    }
  }
  await expect(guide).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('[J-569] switching providers resizes the guide smoothly and stops immediately for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/connect/chatgpt');
  await page.evaluate(() => document.fonts.ready);
  const main = page.getByRole('main');
  const claude = main.getByRole('button', { name: 'Claude', exact: true });
  const sizes = await claude.evaluate(async (button: HTMLButtonElement) => {
    const main = button.closest('main')!;
    const start = main.getBoundingClientRect().height;
    button.click();
    await new Promise(requestAnimationFrame);
    const resize = main.getAnimations({ subtree: true }).find(animation =>
      animation.effect instanceof KeyframeEffect && animation.effect.getKeyframes().some(frame => 'height' in frame),
    );
    if (!resize?.effect) throw new Error('Expected the instructions to resize on switch');
    resize.pause();
    resize.currentTime = Number(resize.effect.getComputedTiming().duration) / 2;
    return { start, middle: main.getBoundingClientRect().height };
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => main.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  expect(sizes.middle).toBeLessThan(sizes.start);
  expect(sizes.middle).toBeGreaterThan(await main.evaluate(el => el.getBoundingClientRect().height));
  await expect(claude).toHaveAttribute('aria-pressed', 'true');
});

test('[J-569] both guides show the complete numbered setup and first message on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'How to connect KCAL' }).tap();
  const guide = page.getByRole('region', { name: 'Connection guide' });
  await expect(page.getByRole('button', { name: 'Hide connection guide' })).toBeInViewport({ ratio: 1 });
  await expect(guide.getByRole('textbox', { name: 'Server URL' })).toBeInViewport({ ratio: 1 });
  for (const app of ['ChatGPT', 'Claude']) {
    await guide.getByRole('button', { name: app, exact: true }).tap();
    const steps = guide.getByRole('listitem');
    await expect(steps.getByRole('heading', { level: 3 })).toHaveText([
      ...(app === 'ChatGPT' ? ['Add the KCAL server', 'Install the plugin'] : ['Add the connector']),
      'Connect your KCAL account', 'Try your first message',
    ]);
    await expect(steps.last().getByRole('button', { name: 'Copy prompt' })).toBeVisible();
    await expect(guide.getByRole('button', { name: /setup demo/i })).toHaveCount(0);
    expect(await guide.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    expect(await guide.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Hide connection guide' }).tap();
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'How to connect KCAL' }).tap();
  await expect(guide.getByRole('button', { name: 'Claude', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('[J-568] sign-in in another tab cannot reopen a guide that is closing', async ({ page, context, request }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'How to connect KCAL' }).tap();
  await page.getByRole('button', { name: 'Claude', exact: true }).tap();
  await page.getByRole('button', { name: 'Hide connection guide' }).evaluate(async (button: HTMLButtonElement) => {
    const guide = document.getElementById(button.getAttribute('aria-controls')!)!;
    button.click();
    await new Promise(requestAnimationFrame);
    const animations = guide.getAnimations();
    if (!animations.length) throw new Error('Expected a closing transition');
    animations.forEach(animation => animation.pause());
  });
  const other = await context.newPage();
  await signInFresh(other, request, 'guide-closed');
  await expect(page.getByRole('main', { name: 'Home' })).toBeVisible();
  await expect(page).toHaveURL('/');
});
