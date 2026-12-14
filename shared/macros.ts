import type { Macros } from './types.js';

// Keep scaling and accumulation unrounded; display callers choose formatting.
// Match SQLite's multiply-then-divide order, including halfway rounding cases.
export function scaleMacros(per100: Macros, amount: number): Macros {
  return {
    kcal: amount * per100.kcal / 100,
    protein: amount * per100.protein / 100,
    carbs: amount * per100.carbs / 100,
    fat: amount * per100.fat / 100,
  };
}

// Use Neumaier compensated summation like SQLite's SUM over real values.
// Ordinary addition puts 7.3 + 87.6 + 14.6 just below the 109.5 boundary.
export function sumMacro(values: readonly Macros[], key: keyof Macros): number {
  let total = 0;
  let correction = 0;
  for (const row of values) {
    const value = row[key];
    const next = total + value;
    correction += Math.abs(total) >= Math.abs(value)
      ? (total - next) + value
      : (value - next) + total;
    total = next;
  }
  return total + correction;
}

export function sumMacros(values: readonly Macros[]): Macros {
  return {
    kcal: sumMacro(values, 'kcal'),
    protein: sumMacro(values, 'protein'),
    carbs: sumMacro(values, 'carbs'),
    fat: sumMacro(values, 'fat'),
  };
}

export function sumEntryMacros(entries: readonly { macros: Macros }[]): Macros {
  return sumMacros(entries.map(entry => entry.macros));
}
