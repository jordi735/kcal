import { expect, test } from '@playwright/test';
import { browserTimeZone, signInFresh } from './helpers';

// Only the server changes before reload. The cached user should follow
// the authoritative snapshot when this browser reopens the app.
test.use({ storageState: { cookies: [], origins: [] } });

test('[J-167] goals updated on another device appear after page reload (boot revalidation)', async ({
  page,
  request,
}) => {
  await signInFresh(page, request, 'cross-device');

  // Pull this user's bearer token to drive the side-channel PUT below.
  const token = await page.evaluate(() => localStorage.getItem('kcal_session_token'));
  expect(token).not.toBeNull();

  // Default goals from statements.ts — kcal=2400. MacroSummary.tsx renders
  // the kcal target as "/ {goals.kcal}", so anchor on that exact pattern.
  await expect(page.getByText(/^\/ 2400$/)).toBeVisible();

  const fresh = { kcal: 1234, protein: 56, carbs: 78, fat: 90 };
  const putRes = await request.put('/settings', {
    headers: { Authorization: `Bearer ${token}` },
    data: { ...fresh, time_zone: await browserTimeZone(page) },
  });
  expect(putRes.ok(), await putRes.text()).toBeTruthy();

  // Sanity: localStorage on this "device" still holds the OLD (default) goals.
  // Anything else here would mean the PUT side-channel leaked into local
  // state — which would invalidate the rest of the test.
  const cachedBefore = await page.evaluate(
    () => JSON.parse(localStorage.getItem('kcal_user') ?? '{}') as { goal_kcal?: number },
  );
  expect(cachedBefore.goal_kcal).toBe(2400);

  await page.reload();

  // The kcal target re-renders with the fresh server value. `toBeVisible` polls,
  // so it tolerates the brief "stale-then-fresh" swap inherent to the
  // stale-while-revalidate pattern.
  await expect(page.getByText(/^\/ 1234$/)).toBeVisible();

  // The cached user blob in localStorage was synchronised alongside `goals`
  // state (useGoalRevalidation's setUser success branch). Pinning every
  // field guards against a regression that updated `goals` but forgot to
  // mirror it back into the cache — the next boot would then revert to stale.
  const cachedAfter = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('kcal_user') ?? '{}') as {
        goal_kcal?: number;
        goal_protein?: number;
        goal_carbs?: number;
        goal_fat?: number;
      },
  );
  expect(cachedAfter.goal_kcal).toBe(1234);
  expect(cachedAfter.goal_protein).toBe(56);
  expect(cachedAfter.goal_carbs).toBe(78);
  expect(cachedAfter.goal_fat).toBe(90);
});
