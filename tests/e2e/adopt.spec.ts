import { expect, test, type APIRequestContext } from '@playwright/test';
import type { NewProductBody, Product } from '../../shared/types';
import { runServerFixture } from './server-fixture';
import { tokenFrom } from './auth-helpers';
import { E2E_USER2_STATE, E2E_USER_STATE } from './test-config';

// A seeds saved products. B can find and adopt only those with a barcode.
test.use({ storageState: E2E_USER2_STATE });

type SeedInput = Pick<NewProductBody, 'name' | 'barcode' | 'per100' | 'high_quality_protein'>;

async function seedAsUserA(request: APIRequestContext, product: SeedInput): Promise<Product> {
  const res = await request.post('/products', {
    headers: { Authorization: `Bearer ${tokenFrom(E2E_USER_STATE)}` },
    data: { ...product, brand: null, unit: 'g', is_temp: false },
  });
  expect(res.status(), await res.text()).toBe(201);
  return res.json();
}

test('[J-034] barcoded product adopts silently on tap from global search', async ({
  page,
  request,
}) => {
  // Unique barcode per run — adopt is idempotent on (created_by, barcode),
  // and the test DB persists across specs within a run.
  const barcode = `590${Date.now()}`;
  const name = `E2E PB Shared ${Date.now()}`;
  // kcal=237 is distinctive enough that 100g of it shows up as a clean "237"
  // text node — proves the adopted COPY carries the right per100, not just
  // that an arbitrary product was logged. A bug that adopted a stale row or
  // dropped per100 fields on the way across would make this fail.
  await seedAsUserA(request, {
    name,
    barcode,
    per100: { kcal: 237, protein: 10, carbs: 10, fat: 2 },
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();

  const picker = page.locator('.sheet');
  await picker.getByRole('button', { name: 'Global', exact: true }).tap();
  await picker.getByPlaceholder('Search products...').fill(name);
  await picker.getByRole('button').filter({ hasText: name }).tap();

  await page.getByText('How much?').waitFor({ state: 'visible' });
  await page.getByRole('spinbutton').fill('100');
  await page.getByRole('button', { name: /Add to day/ }).tap();

  const row = page.locator('.food-row').filter({ hasText: name });
  await expect(row).toBeVisible();
  // 100g × 237 kcal/100 = 237 kcal. Scoped exact-match avoids any false
  // positive from "237" appearing inside the timestamp portion of `name`.
  await expect(row.getByText('237', { exact: true })).toBeVisible();
});

test('[J-035] adopt is idempotent on (created_by, barcode)', async ({ request }) => {
  // Server-side test: call POST /products/adopt/:id as user B TWICE. The
  // first inserts a row (201, products.ts); the second hits the existing
  // fast path (products.ts) and returns 200 with the same row.
  const barcode = `591${Date.now()}`;
  const name = `E2E Idem Shared ${Date.now()}`;
  const sourceA = await seedAsUserA(request, {
    name,
    barcode,
    high_quality_protein: true,
    per100: { kcal: 200, protein: 20, carbs: 20, fat: 4 },
  });

  const tokenB = tokenFrom(E2E_USER2_STATE);

  const adopt = async () => {
    const res = await request.post(`/products/adopt/${sourceA.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    return { status: res.status(), body: (await res.json()) as Product };
  };

  const first = await adopt();
  expect(first.status).toBe(201);
  expect(first.body.high_quality_protein).toBe(true);
  const { id, brand, unit, per100 } = first.body;
  const updated = await request.put(`/products/${id}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
    data: { name, brand, unit, barcode, per100, high_quality_protein: false },
  });
  expect(updated.ok(), await updated.text()).toBe(true);
  const second = await adopt();
  // 201 then 200 distinguishes "fresh insert" from "fast path returned the
  // existing row". Mutation: if the existing branch were dropped, the
  // second call would also be 201 with a NEW id — both assertions catch it.
  expect(second.status).toBe(200);
  expect(second.body.id).toBe(first.body.id);
  expect(second.body.high_quality_protein).toBe(false);
  // Sanity: the adopted copy is a NEW row (not user A's), so its id differs
  // from the source.
  expect(first.body.id).not.toBe(sourceA.id);
  const ownerLookup = await request.get(`/products/barcode/${barcode}`, {
    headers: { Authorization: `Bearer ${tokenFrom(E2E_USER_STATE)}` },
  });
  expect(ownerLookup.ok(), await ownerLookup.text()).toBe(true);
  expect(await ownerLookup.json()).toMatchObject({
    kind: 'own', product: { id: sourceA.id, high_quality_protein: true },
  });
});

test('[J-036] non-barcoded products never cross users (privacy invariant, UI search)', async ({
  page,
  request,
}) => {
  // Seed a product OWNED BY USER A with barcode=null. The search statement
  // (statements.ts) only surfaces cross-user rows where barcode IS NOT
  // NULL — user B searching for this name should get zero matches regardless
  // of scope.
  const name = `E2E Private Only ${Date.now()}`;
  await seedAsUserA(request, {
    name,
    barcode: null,
    high_quality_protein: true,
    per100: { kcal: 100, protein: 10, carbs: 10, fat: 2 },
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'ADD FOOD' }).tap();
  await page.getByRole('button', { name: 'Global', exact: true }).tap();
  await page.getByPlaceholder('Search products...').fill(name);

  // AddPicker.tsx renders the empty-results block when the server
  // returns zero matches — the proof of the privacy invariant.
  await expect(page.getByText('not in your library yet.')).toBeVisible();
  // Negative-path: no result-row button exists for the seeded name. Scope
  // to button-role to skip the empty-state echo (`AddPicker.tsx`
  // re-renders the query string in a div, which would false-positive a
  // raw text search). A bug flipping the SQL filter to surface non-barcoded
  // cross-user rows would render a clickable result button here.
  const picker = page
    .locator('.sheet')
    .filter({ has: page.getByPlaceholder('Search products...') });
  await expect(picker.getByRole('button').filter({ hasText: name })).toHaveCount(0);
});

test('[J-048] adopt rejects non-barcoded source with 400 not_adoptable', async ({ request }) => {
  // Privacy guard at products.ts. Even if a malicious user knew the
  // numeric id of another user's private product, the server must refuse to
  // clone it. Seed a barcode=null row as user A, then attempt adopt as user
  // B — must return 400 not_adoptable, NOT a copy.
  const name = `E2E Not Adoptable ${Date.now()}`;
  const sourceA = await seedAsUserA(request, {
    name,
    barcode: null,
    per100: { kcal: 100, protein: 10, carbs: 10, fat: 2 },
  });

  const tokenB = tokenFrom(E2E_USER2_STATE);

  const res = await request.post(`/products/adopt/${sourceA.id}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  expect(res.status()).toBe(400);
  expect(await res.json()).toEqual({ error: 'not_adoptable' });

  // Compare the stored name. The API normalizes the original mixed-case input.
  const myProducts = await request.get('/products/all', {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  expect(myProducts.ok()).toBeTruthy();
  const list = await myProducts.json() as Product[];
  expect(list.map((product) => product.name)).not.toContain(sourceA.name);
});

test('[J-049] adopt rejects unknown id with 404 not_found', async ({ request }) => {
  // products.ts: byIdAnyUser returns undefined for an id that does
  // not exist in the products table; the route returns 404. Use a very
  // large id that no test seeding could ever reach.
  const tokenB = tokenFrom(E2E_USER2_STATE);

  const res = await request.post('/products/adopt/9999999', {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  expect(res.status()).toBe(404);
  expect(await res.json()).toEqual({ error: 'not_found' });
});

test('[J-050] adopt rejects malformed id with 400 invalid_id', async ({ request }) => {
  // products.ts → parsePositiveInt returns null for zero, negatives,
  // and non-numerics; the route returns 400 invalid_id. Cover three flavors
  // in one test — they all funnel through the same guard.
  const tokenB = tokenFrom(E2E_USER2_STATE);

  const cases = ['0', '-1', 'abc'];
  for (const bad of cases) {
    const res = await request.post(`/products/adopt/${bad}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(res.status(), `id="${bad}"`).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_id' });
  }
});

test('[J-051] self-adopt fast path returns the same row, no duplicate insert', async ({ request }) => {
  // products.ts: when source.created_by === req.userId, the route
  // skips the insert and returns the source row as-is with status 200.
  // Without this guard, a user could duplicate their own row arbitrarily.
  const barcode = `592${Date.now()}`;
  const name = `E2E Self Adopt ${Date.now()}`;
  const sourceA = await seedAsUserA(request, {
    name,
    barcode,
    per100: { kcal: 150, protein: 5, carbs: 20, fat: 5 },
  });

  const tokenA = tokenFrom(E2E_USER_STATE);

  const res = await request.post(`/products/adopt/${sourceA.id}`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { id: number };
  // Same id => no insert ran; if the guard were missing, lastInsertRowid
  // would have produced a fresh row id distinct from sourceA.id.
  expect(body.id).toBe(sourceA.id);
});

test('[J-593] a failed adoption readback rolls back the copy and permits a retry', () => {
  const result = runServerFixture(new URL('./fixtures/adoption-rollback.ts', import.meta.url), ':memory:');
  expect(result.status, result.stdout + result.stderr).toBe(0);
});
