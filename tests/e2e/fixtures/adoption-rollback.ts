import { env } from '../../../server/env.js';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

assert.equal(env.DATABASE_PATH, ':memory:');
const { db } = await import('../../../server/db.js');
const { statements } = await import('../../../server/statements.js');
const { adoptProduct } = await import('../../../server/products.js');

try {
  function account(email: string) {
    statements.users.upsert.run(email, 0);
    const user = statements.users.selectByEmail.get(email);
    assert.ok(user);
    return user.id;
  }
  const owner = account('source@test.local');
  const adopter = account('adopter@test.local');
  const barcode = '0123456789';
  const source = statements.products.insert.run(
    'Fruit', null, 'g', barcode, 50, 1, 10, 0.1, 0, 0, owner, 0,
  );
  const adopt = () => adoptProduct(adopter, Number(source.lastInsertRowid));
  const readBack = mock.method(statements.products.selectById, 'get', () => undefined);
  assert.throws(adopt, { status: 500, message: 'insert_failed' });
  assert.equal(readBack.mock.callCount(), 1);
  assert.equal(statements.products.byBarcode.get(adopter, barcode), undefined);

  readBack.mock.restore();
  const retried = adopt();
  assert.equal(retried.created, true);
  assert.notEqual(retried.product.id, Number(source.lastInsertRowid));
  assert.deepEqual(adopt(), { product: retried.product, created: false });
} finally {
  mock.restoreAll();
  db.close();
}
