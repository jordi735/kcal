import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { Product } from '../../shared/types';
import { deferred, frame } from './app-refresh-helpers';
import { tokenFrom } from './auth-helpers';
import { fillNutField } from './helpers';
import { E2E_USER2_STATE, E2E_USER_STATE } from './test-config';

// Hold the POST until the test has either dismissed the sheet or confirmed
// it is still open. Successful requests continue to the real server.
async function postFromSheet(
  page: Page,
  trigger: Locator,
  path: string,
  { dismiss, error }: { dismiss: boolean; error?: string },
) {
  const started = deferred();
  const release = deferred();
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    started.resolve();
    await release.promise;
    if (error === undefined) return route.continue();
    await route.fulfill({ status: 500, json: { error } });
  });

  try {
    await trigger.tap();
    await started.promise;
    const sheet = page.locator('.sheet');
    await expect(sheet).toBeVisible();
    if (dismiss) {
      // The sheet covers the center of the backdrop on the mobile viewport.
      await page.locator('.overlay').dispatchEvent('click');
      await expect(sheet).toHaveCount(0);
    }

    const completed = page.waitForResponse((response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === path,
    );
    release.resolve();
    const response = await completed;
    expect(response.status()).toBe(error === undefined ? 201 : 500);
    await response.finished();
    // Give the client time to process the body and render any late navigation or toast.
    await frame(page);
  } finally {
    release.resolve();
  }
}

async function prepareProduct(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Add New', exact: true }).tap();
  await sheet.getByPlaceholder('e.g. Peanut Butter').fill(name);
  await fillNutField(page, 'Kcal', '100');
  await fillNutField(page, 'Protein', '10');
  await fillNutField(page, 'Carbs', '10');
  await fillNutField(page, 'Fat', '2');
  return sheet.getByRole('button', { name: 'Save & Continue', exact: true });
}

test('[J-047] dismiss mid-save: post-resolution setModal is suppressed', async ({ page }) => {
  const save = await prepareProduct(page, `E2E Race Save ${Date.now()}`);
  await postFromSheet(page, save, '/products', { dismiss: true });

  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.getByText('How much?')).toHaveCount(0);
});

test('[J-113] no dismissal: slow product save still opens AmountPicker (positive control)', async ({ page }) => {
  const save = await prepareProduct(page, `E2E Race Happy ${Date.now()}`);
  await postFromSheet(page, save, '/products', { dismiss: false });

  await expect(page.locator('.sheet').getByText('How much?', { exact: true })).toBeVisible();
});

test('[J-114] dismiss mid-save + server 500: error toast is suppressed', async ({ page }) => {
  const save = await prepareProduct(page, `E2E Race Err ${Date.now()}`);
  const error = 'race-toast-suppressed';
  await postFromSheet(page, save, '/products', { dismiss: true, error });

  await expect(page.getByText(error)).toHaveCount(0);
  await expect(page.locator('.sheet')).toHaveCount(0);
});

test('[J-117] no dismissal: server 500 DOES surface the error toast (positive control)', async ({ page }) => {
  const name = `E2E Race ErrShow ${Date.now()}`;
  const save = await prepareProduct(page, name);
  const error = 'race-toast-surfaced';
  await postFromSheet(page, save, '/products', { dismiss: false, error });

  await expect(page.getByText(error)).toBeVisible();
  const draft = page.locator('.sheet').getByPlaceholder('e.g. Peanut Butter');
  await expect(draft).toBeVisible();
  await expect(draft).toHaveValue(name);
  await expect(save).toBeEnabled();
});

async function findSharedProduct(page: Page, request: APIRequestContext, name: string, barcode: string) {
  const created = await request.post('/products', {
    headers: { Authorization: `Bearer ${tokenFrom(E2E_USER_STATE)}` },
    data: {
      name, brand: null, barcode, unit: 'g', is_temp: false,
      per100: { kcal: 200, protein: 10, carbs: 10, fat: 2 },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const product = await created.json() as Product;

  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD', exact: true }).tap();
  const picker = page.locator('.sheet');
  await picker.getByRole('button', { name: 'Global', exact: true }).tap();
  await picker.getByPlaceholder('Search products...').fill(name);
  const row = picker.getByRole('button').filter({ hasText: product.name });
  return { row, path: `/products/adopt/${product.id}` };
}

test.describe('cross-user adopt race', () => {
  test.use({ storageState: E2E_USER2_STATE });

  test('[J-115] dismiss mid-adopt: post-resolution setModal is suppressed', async ({ page, request }) => {
    const { row, path } = await findSharedProduct(page, request, `E2E Race Adopt ${Date.now()}`, `760${Date.now()}`);
    await postFromSheet(page, row, path, { dismiss: true });

    await expect(page.locator('.sheet')).toHaveCount(0);
    await expect(page.getByText('How much?')).toHaveCount(0);
  });

  test('[J-116] dismiss mid-adopt + server 500: error toast is suppressed', async ({ page, request }) => {
    const { row, path } = await findSharedProduct(page, request, `E2E Race Adopt Err ${Date.now()}`, `761${Date.now()}`);
    const error = 'race-adopt-toast-suppressed';
    await postFromSheet(page, row, path, { dismiss: true, error });

    await expect(page.getByText(error)).toHaveCount(0);
    await expect(page.locator('.sheet')).toHaveCount(0);
  });
});
