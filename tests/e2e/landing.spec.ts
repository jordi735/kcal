import { expect, test } from '@playwright/test';
import { background, deferred, foreground, frame } from './app-refresh-helpers';
import { chooseInitialTheme, requestSignInCode, submitSignInCode } from './auth-helpers';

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
  await page.getByRole('button', { name: 'How to connect KCAL' }).tap();
  await expect(page.getByRole('region', { name: 'Connection guide' })).toBeFocused();
  // In landscape the code field sits below the top of the sign-in section.
  await page.setViewportSize({ width: 568, height: 320 });
  await page.getByRole('button', { name: 'Back to top' }).tap();
  await expect(heading).toBeInViewport();
  await page.getByRole('button', { name: 'Sign in', exact: true }).tap();
  await expect(code).toBeFocused();
  await expect(code).toBeInViewport({ ratio: .99 });
  await expect(code).toHaveValue('12');
  await submitSignInCode(page, request, email);
  await chooseInitialTheme(page);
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
  const guide = examples.getByRole('region', { name: 'Connection guide' });
  await expect(guide).toBeFocused();
  await expect(guide.getByText('On a computer, open', { exact: true })).toBeVisible();
  await expect(guide.getByRole('link', { name: 'chatgpt.com/plugins' })).toHaveAttribute('href', 'https://chatgpt.com/plugins');
  const server = page.getByRole('textbox', { name: 'Server URL' });
  await expect(server).toBeInViewport();
  await expect(server).toHaveValue('https://usekcal.com/mcp');
  expect(await page.locator('#root > div').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(posts).toEqual([]);
});

test('[J-562] FAQ answers expand and collapse smoothly and skip hidden controls on Tab', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const faq = page.getByRole('region', { name: 'FAQ' });
  const setup = faq.getByRole('button', { name: 'How do I connect ChatGPT or Claude?' });
  await setup.scrollIntoViewIfNeeded();

  // Sample the layout on the transition's own clock, independent of frame rate.
  for (const opening of [true, false]) {
    const { before, middle, after } = await setup.evaluate(async (trigger: HTMLElement) => {
      const section = trigger.closest('section')!;
      const height = () => section.getBoundingClientRect().height;
      const before = height();
      trigger.click();
      await new Promise(requestAnimationFrame);
      const slide = section.getAnimations({ subtree: true }).find(
        motion => motion instanceof CSSTransition && motion.transitionProperty === 'grid-template-rows',
      );
      if (!slide?.effect) throw new Error('Expected the answer to change height gradually');
      slide.pause();
      slide.currentTime = Number(slide.effect.getComputedTiming().duration) / 2;
      const middle = height();
      slide.finish();
      return { before, middle, after: height() };
    });
    expect(middle).toBeGreaterThan(opening ? before : after);
    expect(middle).toBeLessThan(opening ? after : before);
  }

  await setup.press('Enter');
  await expect(setup).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  await expect(faq.getByRole('button', { name: 'ChatGPT', exact: true })).toBeFocused();
  await setup.press('Space');
  await page.keyboard.press('Tab');
  const permissions = faq.getByRole('button', { name: 'What can my chat app change?' });
  await expect(permissions).toBeFocused();
  await expect(faq.getByRole('button', { name: 'Claude', exact: true })).toHaveCount(0);
  await permissions.press('Enter');
  await expect(permissions).toHaveAttribute('aria-expanded', 'true');
  const answer = faq.getByText('When you connect, your chat app can view your food log, saved foods, goals and weigh-ins.');
  await expect(answer).toBeVisible();
  await expect(answer).toContainText('It can add, edit and delete food entries, groups and saved or temporary foods.');
  await expect(answer).toContainText('You can change goals and weigh-ins only in KCAL.');
});

test('[J-563] reduced motion shows the complete chat and FAQ without a delayed reveal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Daily shake' }).tap();
  const chat = page.getByRole('region', { name: 'What can I ask?' }).locator('[aria-live]');
  await expect(chat).toContainText('400 calories left');
  expect(await chat.evaluate(region => region.getAnimations({ subtree: true }).length)).toBe(0);
  await page.getByRole('button', { name: 'How to connect KCAL' }).tap();
  const faq = page.getByRole('region', { name: 'FAQ' });
  await expect(page.getByRole('textbox', { name: 'Server URL' })).toBeInViewport();
  await faq.getByRole('button', { name: 'How do I connect ChatGPT or Claude?' }).tap();
  await expect(faq.getByRole('button', { name: 'Claude', exact: true })).toBeVisible();
  expect(await faq.evaluate(region => region.getAnimations({ subtree: true }).length)).toBe(0);

  // Hold a transition open to verify a live preference change cancels it.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const first = faq.getByRole('button', { name: 'Is KCAL really free?' });
  const count = await first.evaluate(async (button: HTMLElement) => {
    button.click();
    await new Promise(requestAnimationFrame);
    const panel = document.getElementById(button.getAttribute('aria-controls')!)!;
    const running = panel.getAnimations();
    running.forEach(animation => animation.pause());
    return running.length;
  });
  expect(count).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => faq.evaluate(region => region.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(first).toHaveAttribute('aria-expanded', 'true');
});

test('[J-564] going straight to the FAQ skips the recording on the way', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const clips: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'media') clips.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'FAQ', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Where do the nutrition numbers come from?' })).toBeInViewport();
  expect(clips).toEqual([]);
});

test('[J-565] switching chats mid-transition continues from the visible card height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const examples = page.getByRole('region', { name: 'What can I ask?' });
  await examples.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const sizes = await examples.evaluate(async region => {
    const card = region.querySelector('[aria-live]')!;
    const height = () => card.getBoundingClientRect().height;
    const choose = async (label: string) => {
      const choice = [...region.querySelectorAll('button')].find(button => button.textContent === label);
      if (!choice) throw new Error(`Missing example ${label}`);
      choice.click();
      await new Promise(requestAnimationFrame);
      const [resize] = card.getAnimations();
      if (!resize?.effect) throw new Error(`Expected the card to resize for ${label}`);
      resize.pause();
      return resize;
    };
    const start = height();
    const first = await choose('Look up food');
    first.currentTime = Number(first.effect!.getComputedTiming().duration) / 2;
    const middle = height();
    const second = await choose('Meal prep');
    second.currentTime = 0;
    const restart = height();
    second.finish();
    return { start, middle, restart, end: height() };
  });
  expect(sizes.middle).toBeGreaterThan(sizes.start);
  expect(sizes.restart).toBeCloseTo(sizes.middle, 0);
  expect(sizes.end).toBeCloseTo(sizes.start, 0);
  await expect(examples.getByRole('button', { name: 'Meal prep' })).toHaveAttribute('aria-pressed', 'true');
});

test('[J-560] reduced motion keeps the demo paused until Watch app demo brings the whole recording into view', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const clips: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'media') clips.push(request.url());
  });
  await page.goto('/');
  const video = page.locator('video');
  await video.scrollIntoViewIfNeeded();
  await expect(video).toBeInViewport({ ratio: .5 });
  await page.clock.runFor(250);
  await expect(video).toHaveJSProperty('paused', true);
  expect(clips).toEqual([]);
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
  await expect(video).not.toBeInViewport();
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

test('[J-604] backgrounding pauses the recording, and only automatic playback resumes', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const video = page.locator('video');
  await video.scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await background(page);
  await page.clock.runFor(250);
  expect(await video.evaluate((clip: HTMLVideoElement) => clip.paused)).toBe(true);
  await foreground(page);
  const pause = page.getByRole('button', { name: 'Pause demo' });
  await expect(pause).toBeVisible();
  await pause.tap();
  await expect(video).toHaveJSProperty('paused', true);
  await background(page);
  await foreground(page);
  await page.clock.runFor(250);
  await expect(video).toHaveJSProperty('paused', true);
  await expect(page.getByRole('button', { name: 'Play demo' })).toBeVisible();
});

test('[J-605] an off-screen recording downloads neither its poster nor its video until visited', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/log-food-')) requests.push(path);
  });
  await page.goto('/');
  const video = page.locator('video');
  await expect(video).not.toBeInViewport();
  await frame(page);
  expect(requests).toEqual([]);
  await video.scrollIntoViewIfNeeded();
  await expect(video).toBeInViewport({ ratio: .5 });
  await expect.poll(() => requests).toEqual([expect.stringMatching(/\.webp$/)]);
});

test('[J-605] a failed clip offers a direct link and another recording can still play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/log-food-*.mp4', route => route.abort());
  await page.goto('/');
  const video = page.locator('video');
  const source = await video.evaluate((clip: HTMLVideoElement) => clip.src);
  await page.getByRole('button', { name: 'Watch app demo' }).tap();
  const fallback = page.getByRole('link', { name: 'Open demo video' });
  await expect(fallback).toHaveJSProperty('href', source);
  await page.getByRole('button', { name: 'Combined macros' }).tap();
  await expect(fallback).toHaveCount(0);
  await page.getByRole('button', { name: 'Play demo', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await expect(video).toHaveJSProperty('videoWidth', 720);
});

test('[J-606] opening the guide does not steal focus from a later sign-in action', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const guide = page.getByRole('button', { name: 'How to connect KCAL' });
  await guide.evaluate(async (button: HTMLButtonElement) => {
    button.click();
    // Start the next interaction after the guide mounts but before the next paint.
    await Promise.resolve();
    const signIn = [...document.querySelectorAll('button')].find(item => item.textContent?.trim() === 'Sign in');
    if (!signIn) throw new Error('Missing Sign in action');
    signIn.click();
  });
  await frame(page);
  const email = page.getByRole('textbox', { name: 'Email', exact: true });
  await expect(email).toBeFocused();
  await expect(email).toBeInViewport();
});

test('[J-613] a stalled font stylesheet cannot block sign-in or the interactive demo', async ({ page }) => {
  const fonts = deferred();
  let requests = 0;
  await page.route('https://fonts.googleapis.com/**', async route => {
    requests++;
    await fonts.promise;
    await route.abort();
  });
  try {
    await page.goto('/', { waitUntil: 'commit' });
    await expect.poll(() => requests).toBe(1);
    const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
    await expect(signIn).toBeVisible();
    await signIn.tap();
    await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Try demo' }).tap();
    await chooseInitialTheme(page);
    await expect(page.getByRole('heading', { name: 'KCAL demo' })).toBeVisible();
  } finally {
    fonts.resolve();
  }
  await page.waitForLoadState('load');
  await page.getByRole('button', { name: 'Exit demo' }).tap();
  await expect(page.getByRole('button', { name: 'Try demo' })).toBeFocused();
  expect(requests).toBe(1);
});
