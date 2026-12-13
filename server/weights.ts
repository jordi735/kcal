import { db } from './db.js';
import { WriteError } from './errors.js';
import { isObject } from './guards.js';
import { rowToWeight } from './reads.js';
import { statements } from './statements.js';
import type { WeightEntry, WeightInput } from './types.js';

function isDateConflict(error: unknown): boolean {
  if (!isObject(error)) return false;
  return (
    error.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    (error.code === 'SQLITE_CONSTRAINT' &&
      typeof error.message === 'string' &&
      error.message.includes('weights.user_id, weights.local_date'))
  );
}

// Write and read back the same user's record atomically. Inserts and edits
// can both encounter the one-weigh-in-per-date constraint.
function saveWeight(write: () => WeightEntry): WeightEntry {
  try {
    return db.transaction(write)();
  } catch (error) {
    if (isDateConflict(error)) throw new WriteError(409, 'weight_exists');
    throw error;
  }
}

export function createWeight(userId: number, input: WeightInput): WeightEntry {
  return saveWeight(() => {
    const inserted = statements.weights.insert.run(
      userId,
      input.local_date,
      input.weight_kg,
      input.note,
      Number(input.peed ?? true),
      Number(input.pooped ?? false),
      Date.now(),
    );
    const row = statements.weights.selectById.get(userId, Number(inserted.lastInsertRowid));
    if (row === undefined) throw new WriteError(500, 'insert_failed');
    return rowToWeight(row);
  });
}

export function updateWeight(userId: number, id: number, input: WeightInput): WeightEntry {
  return saveWeight(() => {
    // The update statement preserves an existing flag when its binding is null.
    const updated = statements.weights.update.run(
      input.local_date,
      input.weight_kg,
      input.note,
      input.peed === undefined ? null : Number(input.peed),
      input.pooped === undefined ? null : Number(input.pooped),
      userId,
      id,
    );
    if (updated.changes === 0) throw new WriteError(404, 'not_found');
    const row = statements.weights.selectById.get(userId, id);
    if (row === undefined) throw new WriteError(404, 'not_found');
    return rowToWeight(row);
  });
}

export function deleteWeight(userId: number, id: number): void {
  const deleted = statements.weights.delete.run(userId, id);
  if (deleted.changes === 0) throw new WriteError(404, 'not_found');
}
