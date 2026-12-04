import { expect, test } from '@playwright/test';
import { seedProductAndLog, signInFresh } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

test('[J-547] the daily protein toggle remembers its mode and uses the saved product checkbox', async ({ page, request }) => {
  await signInFresh(page, request, 'protein-display');
  const protein = page.getByRole('button', { name: 'High-quality protein', exact: true });
  const sheet = page.locator('.sheet');
  const skyrRows = page.locator('.food-row').filter({ hasText: 'Skyr' });

  await expect(protein).toHaveAttribute('aria-pressed', 'false');
  await seedProductAndLog(page, 'Skyr', { kcal: '100', protein: '10', carbs: '10', fat: '2' }, '6.25',
    undefined, { highQualityProtein: true });
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  await sheet.getByRole('button').filter({ hasText: 'Skyr' }).tap();
  await expect(sheet.getByText('How much?', { exact: true })).toBeVisible();
  await sheet.getByRole('spinbutton').fill('6.25');
  await sheet.getByRole('button', { name: 'Add to day', exact: true }).tap();
  await expect(skyrRows).toHaveCount(2);
  await expect(sheet).toHaveCount(0);

  await seedProductAndLog(page, 'Tomato beans', { kcal: '62', protein: '5', carbs: '8', fat: '1' }, '148',
    undefined, { highQualityProtein: false });
  await expect(sheet).toHaveCount(0);
  await expect(protein.getByText('P', { exact: true })).toBeVisible();
  // 0.625 g per skyr portion plus 7.4 g from beans.
  await expect(protein.getByText('9', { exact: true })).toBeVisible();
  await expect(protein.getByText('180', { exact: true })).toBeVisible();
  await expect(page.getByText('104 kcal', { exact: true })).toBeVisible();

  await protein.tap();
  await expect(protein).toHaveAttribute('aria-pressed', 'true');
  await expect(protein.getByText('HQ P', { exact: true })).toBeVisible();
  // The two skyr portions add to 1.25 g before display rounding.
  await expect(protein.getByText('1', { exact: true })).toBeVisible();
  await expect(protein.getByText('180', { exact: true })).toBeVisible();
  await expect(page.getByText('104 kcal', { exact: true })).toBeVisible();

  await page.reload();
  await expect(protein).toHaveAttribute('aria-pressed', 'true');
  await expect(protein.getByText('1', { exact: true })).toBeVisible();
  await skyrRows.first().getByRole('button').last().tap();
  await expect(sheet.getByText('Edit entry', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Edit product', exact: true }).tap();
  const checkbox = sheet.getByRole('checkbox', { name: 'High-quality protein', exact: true });
  await expect(checkbox).toBeChecked();
  await checkbox.tap();
  await sheet.getByRole('button', { name: 'Save changes', exact: true }).tap();
  await expect(sheet.getByText('Edit entry', { exact: true })).toBeVisible();
  await page.locator('.overlay').dispatchEvent('click');
  await expect(sheet).toHaveCount(0);
  await expect(protein.getByText('0', { exact: true })).toBeVisible();

  const secondTab = await page.context().newPage();
  try {
    await secondTab.goto('/');
    const secondProtein = secondTab.getByRole('button', { name: 'High-quality protein', exact: true });
    await expect(secondProtein).toHaveAttribute('aria-pressed', 'true');
    await page.bringToFront();
    await protein.press('Space');
    await expect(protein).toHaveAttribute('aria-pressed', 'false');
    await expect(secondProtein).toHaveAttribute('aria-pressed', 'false');
  } finally { await secondTab.close(); }
  await expect(protein.getByText('9', { exact: true })).toBeVisible();
  await expect(page.getByText('104 kcal', { exact: true })).toBeVisible();
});
