// Single source of truth for the three editable macros (protein/carbs/fat).
// UI components iterate MACRO_KEYS and look up display metadata in MACRO_META
// instead of hardcoding color / label / short-letter per call site.
//
// Products and goals store kcal independently. The 4/4/9 estimate is only a
// guide for the two forms and never replaces an entered calorie value.

import { scaleMacros, sumMacro } from '../shared/macros';
import type { EntryWithMacros, Macros, Product } from './types';
export { sumEntryMacros } from '../shared/macros';

export function caloriesFromMacros({ protein, carbs, fat }: Macros): number {
  return protein * 4 + carbs * 4 + fat * 9;
}

export function computeMacros(product: Product, amount: number): Macros {
  return scaleMacros(product.per100, amount);
}

export function highQualityProtein(entries: readonly EntryWithMacros[]): number {
  const qualifying = entries.filter(entry => entry.product.high_quality_protein);
  return sumMacro(qualifying.map(entry => entry.macros), 'protein');
}

export type MacroKey = 'protein' | 'carbs' | 'fat';

export const MACRO_KEYS: readonly MacroKey[] = ['protein', 'carbs', 'fat'];

type MacroMeta = {
  label: string;
  short: string;
  color: string;
  colorDim: string;
};

export const MACRO_META: Record<MacroKey, MacroMeta> = {
  protein: { label: 'Protein', short: 'P', color: 'var(--macro-p)', colorDim: 'var(--macro-p-dim)' },
  carbs:   { label: 'Carbs',   short: 'C', color: 'var(--macro-c)', colorDim: 'var(--macro-c-dim)' },
  fat:     { label: 'Fat',     short: 'F', color: 'var(--macro-f)', colorDim: 'var(--macro-f-dim)' },
};
