import { expect, test, type Page } from '@playwright/test';

import { settledSheetTop, swipe, tapBackdrop } from './helpers';

// Exercise the pointer path with mouse input so the boundary tests can
// release exactly one CSS pixel above or below the dismissal threshold.
async function dragSheet(page: Page, deltaY: number) {
  const top = await settledSheetTop(page);
  const box = await page.locator('.sheet').boundingBox();
  if (box === null) throw new Error('sheet has no bounding box');
  const x = box.x + box.width / 2;
  // Start near the top of the sheet — above any inputs. Sheet's beginGesture
  // bails out if the pointer target is inside input/textarea/select.
  const startY = box.y + 20;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  // Interpolate so the first pointermove crosses SLOP_PX=6 and commits phase
  // to 'dragging'. Single-move 90px jumps also work, but stepping matches a
  // real finger and exercises updateGesture() more realistically.
  await page.mouse.move(x, startY + deltaY, { steps: 10 });
  await page.mouse.up();
  return top;
}

test('[J-037] drag down past 80px dismisses the sheet', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  await dragSheet(page, 90);

  // beginExit() slides the sheet off, then setTimeout(onClose, FADE_EXIT_MS)
  // unmounts. toHaveCount(0) waits for full unmount automatically.
  await expect(page.getByText('Daily goals')).toHaveCount(0);
  await expect(page.locator('.sheet')).toHaveCount(0);
});

test('[J-038] drag down under 80px snaps back; sheet stays open', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  const top = await dragSheet(page, 40);
  expect(await settledSheetTop(page)).toBeCloseTo(top);
  await expect(page.getByText('Daily goals')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(1);
});

test('[J-039] drag starting on an input is skipped; sheet stays open', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  // Sheet.tsx — if the gesture starts inside input/textarea/select,
  // beginGesture returns false and the drag state never activates, so native
  // focus/selection keeps working. 90px downward pull = would otherwise
  // dismiss, but here it shouldn't.
  const top = await settledSheetTop(page);
  const input = page.getByRole('spinbutton', { name: 'Protein', exact: true });
  const box = await input.boundingBox();
  if (box === null) throw new Error('input has no bounding box');
  const x = box.x + box.width / 2;
  const startY = box.y + box.height / 2;

  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x, startY + 90, { steps: 10 });
  await page.mouse.up();

  expect(await settledSheetTop(page)).toBeCloseTo(top);
  await expect(page.getByText('Daily goals')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(1);
});

test('[J-046] swipe-down on stacked sheet clears the whole modal stack', async ({ page }) => {
  // AppModals.tsx wires NewProductForm's onClose to App's onAddEntry handler,
  // which opens add-picker,
  // so without onDismiss the swipe would tear NewProductForm down only to
  // re-mount AddPicker. With onDismiss=closeModal (AppModals.tsx), gesture/
  // backdrop dismiss bypasses the back-nav and the stack lands at
  // ModalState 'none' → 0 sheets in the DOM.
  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  await expect(page.locator('.sheet')).toHaveCount(1);

  await page.getByRole('button', { name: 'Add New' }).tap();
  // Replaced AddPicker with NewProductForm — still one sheet on screen.
  await expect(page.getByPlaceholder('e.g. Peanut Butter')).toBeVisible();

  await dragSheet(page, 90);

  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
});

test('[J-142] backdrop tap dismisses the sheet (registerClose=requestDismiss)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();
  await expect(page.locator('.overlay')).toBeVisible();

  await tapBackdrop(page);

  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.getByText('Daily goals')).toHaveCount(0);
});

test('[J-143] Cancel on stacked NewProductForm back-navs to AddPicker (onClose path)', async ({ page }) => {
  // Explicit Cancel returns to the picker. J-144 and J-046 cover dismissal.
  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  await page.getByRole('button', { name: 'Add New' }).tap();
  await expect(page.getByPlaceholder('e.g. Peanut Butter')).toBeVisible();

  await page.getByRole('button', { name: 'Cancel', exact: true }).tap();

  await expect(page.getByPlaceholder('e.g. Peanut Butter')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add New' })).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(1);
  await expect(page.locator('.overlay')).toHaveCSS('pointer-events', 'auto');
  await tapBackdrop(page);
  await expect(page.locator('.sheet')).toHaveCount(0);
});

test('[J-144] backdrop tap on stacked sheet clears the whole modal stack (onDismiss path)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  await page.getByRole('button', { name: 'Add New' }).tap();
  await expect(page.getByPlaceholder('e.g. Peanut Butter')).toBeVisible();

  await tapBackdrop(page);

  await expect(page.locator('.sheet')).toHaveCount(0);
  // Negative-path: rule out the back-nav-to-AddPicker outcome.
  await expect(page.getByRole('button', { name: 'Add New' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'ADD FOOD' })).toBeVisible();
});

test('[J-145] drag exactly 80px dismisses (>= boundary)', async ({ page }) => {
  // Sheet.tsx reads `if (deltaY >= DISMISS_THRESHOLD_PX) requestDismiss()`.
  // Mutation `>=` → `>` would let exactly 80px snap back instead. Pinning the
  // boundary at 80 catches that. J-146 pins the symmetric direction (79=snap).
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  await dragSheet(page, 80);

  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.getByText('Daily goals')).toHaveCount(0);
});

test('[J-146] drag exactly 79px snaps back (just under boundary)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  const top = await dragSheet(page, 79);
  expect(await settledSheetTop(page)).toBeCloseTo(top);

  await expect(page.getByText('Daily goals')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(1);
});

test('[J-147] upward drag is a no-op; sheet stays open and downward drag still dismisses', async ({ page }) => {
  // Pulling up commits phase to 'scrolling' (Sheet.tsx, deltaY < -SLOP_PX),
  // so endGesture returns early when `drag.phase !== 'dragging'`.
  // The sheet must NOT dismiss, must stay mounted at translateY(0), and must
  // accept a fresh downward gesture afterwards. The follow-up downward drag
  // is the load-bearing assertion: a regression that strands `drag.active`
  // or `exitingRef` would prevent the second gesture from working.
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  await dragSheet(page, -40);

  await expect(page.getByText('Daily goals')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(1);

  // Re-engage with a downward dismiss-grade drag — proves gesture state
  // wasn't stranded by the upward attempt.
  await dragSheet(page, 90);

  await expect(page.locator('.sheet')).toHaveCount(0);
});

test('[J-148] re-opening a sheet after a dismiss-drag works (no stale exitingRef)', async ({ page }) => {
  // Sheet.tsx sets `exitingRef.current = true` on beginExit and only the
  // unmount cleanup clears the timer; `exitingRef` itself is
  // local to the component instance, so a fresh mount starts clean. This
  // test fails if a regression hoisted `exitingRef` into a singleton
  // (e.g. via module scope or a shared context), which would make the
  // second open dead on arrival.
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();

  await dragSheet(page, 90);
  // Wait for full teardown before reopening — opening mid-exit is a separate
  // concern (race.spec.ts territory) and not what this test pins.
  await expect(page.locator('.sheet')).toHaveCount(0);

  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.getByText('Daily goals')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(1);

  // Confirm the freshly-mounted sheet is fully interactive: drag again to
  // dismiss. If the gesture hooks didn't rebind, the drag is a no-op and
  // the assertion fails.
  await dragSheet(page, 90);
  await expect(page.locator('.sheet')).toHaveCount(0);
});

test('[J-600] cancelling a touch drag beyond the threshold restores the sheet and its draft', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  const top = await settledSheetTop(page);
  const input = page.getByRole('spinbutton', { name: 'Protein', exact: true });
  await input.fill('132');
  await input.blur();
  const sheet = page.locator('.sheet');
  await swipe(page, sheet.locator('.sheet-handle'), 110, 'touchCancel');
  await expect(sheet).toHaveCount(1);
  expect(await settledSheetTop(page)).toBeCloseTo(top);
  await expect(input).toHaveValue('132');
  await swipe(page, sheet.locator('.sheet-handle'), 110);
  await expect(sheet).toHaveCount(0);
});

test('[J-600] a cancelled pointer without a release coordinate cannot strand a dragged sheet', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  const top = await settledSheetTop(page);
  const sheet = page.locator('.sheet');
  await page.mouse.move(150, top + 12);
  await page.mouse.down();
  await page.mouse.move(150, top + 112, { steps: 5 });
  expect((await sheet.boundingBox())?.y).toBeCloseTo(top + 100);
  await sheet.dispatchEvent('pointercancel', { pointerType: 'mouse', pointerId: 1 });
  await page.mouse.up();
  expect(await settledSheetTop(page)).toBeCloseTo(top);
  await dragSheet(page, 90);
  await expect(sheet).toHaveCount(0);
});

test('[J-600] returning after a mouse release outside the Sheet cannot drag it on hover', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  const top = await settledSheetTop(page);
  const sheet = page.locator('.sheet');
  await page.mouse.move(150, top + 12);
  await page.mouse.down();
  await page.mouse.move(150, top - 12);
  await page.mouse.up();
  await page.mouse.move(150, top + 112);
  expect((await sheet.boundingBox())?.y).toBeCloseTo(top);
  await dragSheet(page, 90);
  await expect(sheet).toHaveCount(0);
});
