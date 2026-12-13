import { expect, test } from '@playwright/test';
import { requestSignInCode, submitSignInCode } from './auth-helpers';

test.use({ storageState: { cookies: [], origins: [] } });

test('[J-558] Get started and Sign in return visitors to the same email-code form', async ({ page, request }) => {
  const email = `landing-${Date.now()}@test.local`;
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeInViewport();
  await expect(heading).toContainText('Track macros.');
  await expect(page.getByText('KCAL is free forever.', { exact: true })).toBeInViewport();
  const lunches = page.getByRole('figure', { name: 'Three weighed lunches logged from one saved food' });
  await expect(lunches).toContainText('3 lunches logged');
  await expect(lunches.locator('dd')).toHaveText(['420 g', '385 g', '405 g']);
  const field = page.getByRole('textbox', { name: 'Email', exact: true });
  await expect(field).not.toBeInViewport();
  await page.getByRole('button', { name: 'Get started' }).first().tap();
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport();
  await requestSignInCode(page, email, 'tap');
  const code = page.getByLabel('6-digit sign-in code');
  await code.fill('12');
  // In landscape the code field sits below the top of the sign-in section.
  await page.setViewportSize({ width: 568, height: 320 });
  await page.getByRole('button', { name: 'Back to top' }).tap();
  await expect(heading).toBeInViewport();
  await page.getByRole('button', { name: 'Sign in', exact: true }).tap();
  await expect(code).toBeFocused();
  await expect(code).toBeInViewport({ ratio: .99 });
  await expect(code).toHaveValue('12');
  await submitSignInCode(page, request, email);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get started' })).toHaveCount(0);
});

test('[J-559] chat examples and connector details are usable before sign-in on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const posts: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST') posts.push(request.url());
  });
  await page.goto('/');
  const choices = page.getByRole('group', { name: 'Example conversations' });
  await expect(choices.getByRole('button', { name: 'Meal prep' })).toHaveAttribute('aria-pressed', 'true');
  const examples = page.getByRole('region', { name: 'What can I ask?' });
  await expect(examples.locator('dt')).toHaveText(['Mon · 12:30', 'Tue · 12:30', 'Wed · 12:30']);
  await expect(examples.locator('dd')).toHaveText(['420 g', '588 kcal', '385 g', '539 kcal', '405 g', '567 kcal']);
  await choices.getByRole('button', { name: 'Daily shake' }).tap();
  await expect(page.getByText(/400 calories left/)).toBeVisible();
  await expect(page.getByText('130 / 130 g', { exact: true })).toBeVisible();
  await expect(page.getByText('242 / 242 g', { exact: true })).toBeVisible();
  await expect(page.getByText('68 / 68 g', { exact: true })).toBeVisible();
  await choices.getByRole('button', { name: 'Weight trends' }).tap();
  await expect(examples.getByRole('img', { name: /Weight \(kg\) by week/ })).toBeVisible();
  await expect(examples.getByRole('img', { name: /Daily intake \(kcal\) by week/ })).toBeVisible();
  await expect(examples.getByText(/120 fewer calories per day/)).toBeVisible();
  await choices.getByRole('button', { name: 'Pizza night' }).tap();
  await expect(examples).toContainText(/Left for dinner\s*900 kcal/);
  await expect(examples.getByRole('img')).toHaveCount(0);
  await choices.getByRole('button', { name: 'Look up food' }).tap();
  const bottle = page.getByRole('img', { name: /Front of a 500 g bottle/ });
  await expect(bottle).toBeVisible();
  await bottle.scrollIntoViewIfNeeded();
  await expect.poll(() => bottle.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByText('Saved the sauce to your library and logged 120 g for today. That’s 78 kcal.')).toBeVisible();
  await page.getByRole('button', { name: 'How to connect KCAL' }).tap();
  const server = page.getByRole('textbox', { name: 'Server URL' });
  await expect(server).toBeInViewport();
  await expect(server).toHaveValue('https://usekcal.com/mcp');
  expect(await page.locator('#root > div').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(posts).toEqual([]);
});

test('[J-560] reduced motion keeps the demo paused until Watch app demo brings the whole recording into view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const video = page.locator('video');
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty('paused', true);
  await page.getByRole('button', { name: 'Watch app demo' }).tap();
  await expect(video).toBeInViewport({ ratio: .99 });
  await expect(video).toHaveJSProperty('paused', false);
  await page.getByRole('button', { name: 'Pause demo' }).tap();
  await expect(video).toHaveJSProperty('paused', true);
});

test('[J-560] desktop navigation starts the silent demo only in view and keeps a manual pause', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const video = page.locator('video');
  const app = page.getByRole('button', { name: 'The app', exact: true });
  const faq = page.getByRole('button', { name: 'FAQ', exact: true });
  await expect(video).toHaveJSProperty('paused', true);
  await app.press('Enter');
  await expect(video).toHaveJSProperty('muted', true);
  await expect(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await faq.press('Enter');
  await expect(video).toHaveJSProperty('paused', true);
  await app.press('Enter');
  await page.getByRole('button', { name: 'Pause demo' }).press('Enter');
  await expect(video).toHaveJSProperty('paused', true);
  await faq.press('Enter');
  await app.press('Enter');
  await expect(video).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Play demo' })).toBeVisible();
});

test('[J-561] visitors can watch the same foods selected for a subtotal and grouped into Breakfast', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Watch app demo' }).tap();
  const choices = page.getByRole('group', { name: 'App demos' });
  const video = page.locator('video');
  await expect(choices).toBeInViewport({ ratio: .99 });
  await expect(choices.getByRole('button', { name: 'Log food' })).toHaveAttribute('aria-pressed', 'true');
  const logClip = await video.getAttribute('src');

  const select = choices.getByRole('button', { name: 'Combined macros' });
  await select.tap();
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Press and hold one food/)).toBeInViewport();
  await expect(video).toHaveAccessibleName(/490 kcal, 20 g of protein, 66 g of carbs and 16 g of fat/);
  await expect(video).toBeInViewport({ ratio: .99 });
  await expect(video).toHaveJSProperty('videoWidth', 720);
  await expect(page.getByRole('button', { name: 'Pause demo' })).toBeInViewport();
  const subtotalClip = await video.getAttribute('src');
  const subtotalPoster = await video.getAttribute('poster');
  expect(subtotalClip).not.toBe(logClip);

  await page.getByRole('button', { name: 'Pause demo' }).tap();
  const group = choices.getByRole('button', { name: 'Group foods' });
  await group.tap();
  await expect(group).toHaveAttribute('aria-pressed', 'true');
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText(/group them as Breakfast/)).toBeInViewport();
  await expect(video).toHaveAccessibleName(/490 kcal Breakfast row/);
  expect(await video.getAttribute('poster')).not.toBe(subtotalPoster);
  expect([logClip, subtotalClip]).not.toContain(await video.getAttribute('src'));
  await expect(video).toHaveJSProperty('paused', true);
  await page.getByRole('button', { name: 'Play demo' }).tap();
  await expect(video).toHaveJSProperty('videoWidth', 720);
  await expect(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
});
