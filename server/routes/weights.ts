// Private, date-only weigh-in CRUD. Every statement is scoped by req.userId.

import { Router } from 'express';
import { isWeightAmount, isLocalDate, MAX_WEIGHT_NOTE_LENGTH } from '../../shared/constraints.js';
import { authMiddleware } from '../auth.js';
import { isObject, parsePositiveInt } from '../guards.js';
import { log } from '../log.js';
import { handleWriteError } from '../middleware/write-error.js';
import { readWeights } from '../reads.js';
import { createWeight, deleteWeight, updateWeight } from '../weights.js';
import type { WeightInput } from '../types.js';

export const weightsRouter: Router = Router();

weightsRouter.use(authMiddleware);

function parseWeightInput(value: unknown): WeightInput | null {
  if (!isObject(value)) return null;
  const { local_date, weight_kg, note, peed, pooped } = value;
  if (typeof local_date !== 'string' || !isLocalDate(local_date)) return null;
  if (!isWeightAmount(weight_kg)) return null;
  if (note !== null && typeof note !== 'string') return null;
  if (peed !== undefined && typeof peed !== 'boolean') return null;
  if (pooped !== undefined && typeof pooped !== 'boolean') return null;
  const normalizedNote = typeof note === 'string' ? note.trim() : null;
  if (normalizedNote !== null && normalizedNote.length > MAX_WEIGHT_NOTE_LENGTH) return null;
  return {
    local_date,
    weight_kg,
    note: normalizedNote === '' ? null : normalizedNote,
    ...(peed !== undefined ? { peed } : {}),
    ...(pooped !== undefined ? { pooped } : {}),
  };
}

weightsRouter.get('/', (req, res) => {
  res.json(readWeights(req.userId!));
});

weightsRouter.post('/', (req, res) => {
  const input = parseWeightInput(req.body);
  if (input === null) {
    res.status(400).json({ error: 'invalid_weight' });
    return;
  }

  const weight = createWeight(req.userId!, input);
  log.info('weight added', { userId: req.userId, weightId: weight.id });
  res.status(201).json(weight);
});

weightsRouter.put('/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (id === null) {
    res.status(400).json({ error: 'invalid_id' });
    return;
  }
  const input = parseWeightInput(req.body);
  if (input === null) {
    res.status(400).json({ error: 'invalid_weight' });
    return;
  }

  const weight = updateWeight(req.userId!, id, input);
  log.info('weight updated', { userId: req.userId, weightId: id });
  res.json(weight);
});

weightsRouter.delete('/:id', (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (id === null) {
    res.status(400).json({ error: 'invalid_id' });
    return;
  }
  deleteWeight(req.userId!, id);
  log.info('weight deleted', { userId: req.userId, weightId: id });
  res.json({ ok: true });
});

weightsRouter.use(handleWriteError);
