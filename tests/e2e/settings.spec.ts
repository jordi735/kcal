import { E2E_USER_STATE } from './test-config';
import { expect, test, type Page } from '@playwright/test';
import { tokenFrom } from './auth-helpers';

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  await expect(page.locator('.sheet').getByText('Daily goals', { exact: true })).toBeVisible();
  await expect(goalField(page, 'Kcal')).toBeEnabled();
}

function goalField(page: Page, name: string) {
  return page.locator('.sheet').getByRole('spinbutton', { name, exact: true });
}

function bumpButtons(page: Page, label: string) {
  const sheet = page.locator('.sheet');
  const step = label === 'Kcal' ? 50 : 5;
  return {
    minus: sheet.getByRole('button', { name: `Decrease ${label} by ${step}`, exact: true }),
    plus: sheet.getByRole('button', { name: `Increase ${label} by ${step}`, exact: true }),
  };
}

test('[J-018] change daily kcal goal persists and updates MacroSummary', async ({ page }) => {
  await page.goto('/');

  await openSettings(page);

  await goalField(page, 'Kcal').fill('1800');
  await page.getByRole('button', { name: 'Save', exact: true }).tap();

  await expect(page.getByText('Daily goals')).toHaveCount(0);

  await expect(page.getByText(/^\/ 1800$/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/^\/ 1800$/)).toBeVisible();
});

test.describe('advanced', () => {
  test('[J-554] rounding the macro split keeps a zero fat goal at zero percent', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);
    const sheet = page.locator('.sheet');
    await sheet.getByRole('spinbutton', { name: 'Protein', exact: true }).fill('1');
    await sheet.getByRole('spinbutton', { name: 'Carbs', exact: true }).fill('7');
    await sheet.getByRole('spinbutton', { name: 'Fat', exact: true }).fill('0');
    // Both energy shares end in .5. Rounding them independently gives 101%.
    await expect(sheet.getByText('F 0%', { exact: true })).toBeVisible();
    await expect(sheet.getByText('P 13%', { exact: true })).toBeVisible();
    await expect(sheet.getByText('C 87%', { exact: true })).toBeVisible();
    await sheet.getByRole('spinbutton', { name: 'Protein', exact: true }).fill('0');
    await sheet.getByRole('spinbutton', { name: 'Carbs', exact: true }).fill('0');
    for (const macro of ['P', 'C', 'F']) {
      await expect(sheet.getByText(`${macro} 0%`, { exact: true })).toBeVisible();
    }
  });

  for (const [id, label] of [['019', 'Protein'], ['134', 'Carbs'], ['135', 'Fat']] as const) {
    test(`[J-${id}] + button increments ${label.toLowerCase()} without touching kcal`, async ({ page }) => {
      await page.goto('/');
      await openSettings(page);
      const macro = goalField(page, label);
      const kcal = goalField(page, 'Kcal');
      await macro.fill('100');
      await kcal.fill('2000');

      await bumpButtons(page, label).plus.tap();
      await expect(macro).toHaveValue('105');
      await expect(kcal).toHaveValue('2000');
    });
  }

  test('[J-138] kcal +/- buttons step by 50 (macros step by 5)', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);

    const kcalIn = goalField(page, 'Kcal');
    await kcalIn.fill('2000');

    await bumpButtons(page, 'Kcal').plus.tap();
    await expect(kcalIn).toHaveValue('2050');

    await bumpButtons(page, 'Kcal').minus.tap();
    await expect(kcalIn).toHaveValue('2000');
  });

  test('[J-020] - button clamps protein at 0', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);

    const proteinIn = goalField(page, 'Protein');
    await proteinIn.fill('3');

    for (let i = 0; i < 5; i++) {
      await bumpButtons(page, 'Protein').minus.tap();
    }

    await expect(proteinIn).toHaveValue('0');
  });

  test('[J-021] mismatch banner shows when kcal disagrees with macros by >50; quotes both sides', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);

    // Macro fills no longer touch kcal (Settings.tsx). Derived total
    // = 4*50 + 4*50 + 9*10 = 490; kcal pinned at 3000 → gap = 2510 > 50.
    await goalField(page, 'Protein').fill('50');
    await goalField(page, 'Carbs').fill('50');
    await goalField(page, 'Fat').fill('10');
    await goalField(page, 'Kcal').fill('3000');

    // Banner exists AND quotes BOTH sides of the mismatch (Settings.tsx).
    // Independent assertions — a mutation that swapped derivedKcal/kcal in
    // the message would survive a label-only check.
    const banner = page.getByText(/^Heads up — /);
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('490 kcal'); // derivedKcal
    await expect(banner).toContainText('not 3000'); // user-typed kcal

    // The macro-card header surfaces the derived total independently
    // (Settings.tsx). Pins the 4P+4C+9F formula — flipping a coefficient
    // (e.g. F*4 instead of F*9) would produce a different number here.
    await expect(page.getByText('490 kcal from macros', { exact: true })).toBeVisible();
  });

  test('[J-137] mismatch banner boundary: gap of 50 stays clean, gap of 51 fires', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);

    // Pin a small derived total: P=0, C=0, F=100 → derivedKcal = 0+0+900 = 900.
    await goalField(page, 'Protein').fill('0');
    await goalField(page, 'Carbs').fill('0');
    await goalField(page, 'Fat').fill('100');
    // Sanity-check the formula evaluation before exercising the comparator.
    await expect(page.getByText('900 kcal from macros', { exact: true })).toBeVisible();

    // Gap exactly 50 → comparator FALSE → no banner.
    await goalField(page, 'Kcal').fill('950');
    await expect(page.getByText(/^Heads up — /)).toHaveCount(0);

    // Gap of 51 → comparator TRUE → banner fires.
    await goalField(page, 'Kcal').fill('951');
    await expect(page.getByText(/^Heads up — /)).toBeVisible();
  });

  test('[J-136] mismatch banner persists across a macro change; clears only when kcal is realigned', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);

    // Arrange a big mismatch — kcal=3000, derivedKcal=490.
    await goalField(page, 'Protein').fill('50');
    await goalField(page, 'Carbs').fill('50');
    await goalField(page, 'Fat').fill('10');
    await goalField(page, 'Kcal').fill('3000');
    await expect(page.getByText(/^Heads up — /)).toBeVisible();

    // Macro changes no longer auto-derive kcal. Bumping fat to 20 changes
    // derivedKcal to 580, but the user-typed kcal stays at 3000 — mismatch
    // remains > 50, banner stays. Verifying the new derived total ALONGSIDE
    // banner persistence pins both the 9*F coefficient AND the comparator.
    await goalField(page, 'Fat').fill('20');
    await expect(page.getByText('580 kcal from macros', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Heads up — /)).toBeVisible();

    // Manually realign kcal to the new derived total (gap=0) → banner gone.
    await goalField(page, 'Kcal').fill('580');
    await expect(page.getByText(/^Heads up — /)).toHaveCount(0);
  });

  test("[J-141] Settings Account section displays the user's signed-in email", async ({ page }) => {
    await page.goto('/');
    await openSettings(page);

    await expect(page.getByText('Signed in as')).toBeVisible();
    await expect(page.getByText('e2e@test.local', { exact: true })).toBeVisible();
    await expect(page.getByText('you@example.com', { exact: true })).toHaveCount(0);
  });

  test('[J-022] Cancel does not persist changes (kcal nor macros)', async ({ page }) => {
    await page.goto('/');

    // Establish a known baseline (kcal=2000, protein=180) so the assertion is
    // decoupled from prior test state.
    await openSettings(page);
    await goalField(page, 'Protein').fill('180');
    await goalField(page, 'Kcal').fill('2000');
    await page.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(page.getByText(/^\/ 2000$/)).toBeVisible();
    await expect(page.getByText('Daily goals')).toHaveCount(0);

    // Open Settings again, change kcal AND protein, tap Cancel.
    await openSettings(page);
    await goalField(page, 'Protein').fill('999');
    await goalField(page, 'Kcal').fill('1234');
    await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
    await expect(page.locator('.sheet')).toHaveCount(0);

    // Goal kcal still 2000 — never persisted.
    await expect(page.getByText(/^\/ 2000$/)).toBeVisible();

    await page.reload();
    await expect(page.getByText(/^\/ 2000$/)).toBeVisible();
    await openSettings(page);
    await expect(goalField(page, 'Protein')).toHaveValue('180');
  });

  test('[J-140] Save persists all four goals across reload', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);

    // Distinctive values that don't collide with defaults / prior-test residue.
    // Mutation guard: a save handler that wrote kcal but dropped any of the
    // three macros would fail this on reload.
    await goalField(page, 'Protein').fill('111'); // protein
    await goalField(page, 'Carbs').fill('222'); // carbs
    await goalField(page, 'Fat').fill('33'); // fat
    await goalField(page, 'Kcal').fill('1888'); // kcal

    await page.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(page.getByText('Daily goals')).toHaveCount(0);
    await expect(page.getByText(/^\/ 1888$/)).toBeVisible();

    // A later GET could repair a stale cache, so check the saved user first.
    const cached = await page.evaluate(() => JSON.parse(localStorage.getItem('kcal_user') ?? 'null') as unknown);
    expect(cached).toMatchObject({ goal_kcal: 1888, goal_protein: 111, goal_carbs: 222, goal_fat: 33 });
    await page.reload();
    await expect(page.getByText(/^\/ 1888$/)).toBeVisible();
    await openSettings(page);
    await expect(goalField(page, 'Protein')).toHaveValue('111');
    await expect(goalField(page, 'Carbs')).toHaveValue('222');
    await expect(goalField(page, 'Fat')).toHaveValue('33');
    await expect(goalField(page, 'Kcal')).toHaveValue('1888');
  });

  test('[J-139] PUT /settings rejects invalid_goals across every isGoalsBody branch', async ({ request }) => {
    const token = tokenFrom(E2E_USER_STATE);
    const headers = { Authorization: `Bearer ${token}` };

    const before = await request.get('/settings', { headers });
    expect(before.status()).toBe(200);
    const cases: Array<[string, Record<string, unknown>]> = [
      ['empty body', {}],
      ['missing kcal', { protein: 100, carbs: 100, fat: 100 }],
      ['kcal not number (string)', { kcal: 'x', protein: 100, carbs: 100, fat: 100 }],
      ['kcal not integer (3.14)', { kcal: 3.14, protein: 100, carbs: 100, fat: 100 }],
      ['kcal negative', { kcal: -1, protein: 100, carbs: 100, fat: 100 }],
      ['kcal over MAX_KCAL', { kcal: 20001, protein: 100, carbs: 100, fat: 100 }],
      ['protein over MAX_MACRO_GRAMS', { kcal: 2000, protein: 2001, carbs: 100, fat: 100 }],
      ['carbs negative', { kcal: 2000, protein: 100, carbs: -1, fat: 100 }],
      ['fat as string', { kcal: 2000, protein: 100, carbs: 100, fat: '50' }],
      ['fat not integer (10.5)', { kcal: 2000, protein: 100, carbs: 100, fat: 10.5 }],
    ];

    for (const [label, body] of cases) {
      const res = await request.put('/settings', {
        headers,
        data: { ...body, time_zone: 'UTC' },
      });
      expect(res.status(), `${label}: status`).toBe(400);
      expect(await res.json(), label).toEqual({ error: 'invalid_goals' });
    }
    const after = await request.get('/settings', { headers });
    expect(after.status()).toBe(200);
    expect(await after.json()).toEqual(await before.json());
  });
});
