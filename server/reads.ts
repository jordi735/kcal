// Read helpers shared by HTTP routes and MCP tools. Callers resolve the user
// from verified credentials; every statement keeps its owner binding.

import { statements } from './statements.js';
import { compareLoggedGoals, readGoalHistory } from './goals.js';
import { goalPeriods } from '../shared/goals.js';
import { scaleMacros, sumMacros } from '../shared/macros.js';
export { sumMacros } from '../shared/macros.js';
import type {
  EntryGroup, EntryGroupRow, EntryJoinRow, EntryWithMacros, Macros, SummaryResult,
  WeightEntry, WeightRow, WeightSummaryPoint, WeekSumRow,
} from './types.js';

export function rowToEntry(r: EntryJoinRow): EntryWithMacros {
  return {
    id: r.id,
    product: {
      id: r.p_id,
      name: r.p_name,
      brand: r.p_brand,
      unit: r.p_unit === 'ml' ? 'ml' : 'g',
      barcode: r.p_barcode,
      per100: {
        kcal: r.p_kcal_per100,
        protein: r.p_protein_per100,
        carbs: r.p_carbs_per100,
        fat: r.p_fat_per100,
      },
      high_quality_protein: r.p_high_quality_protein === 1,
      is_temp: r.p_is_temp === 1,
    },
    amount: r.amount,
    local_date: r.local_date,
    local_time: r.local_time,
    macros: scaleMacros({
      kcal: r.p_kcal_per100,
      protein: r.p_protein_per100,
      carbs: r.p_carbs_per100,
      fat: r.p_fat_per100,
    }, r.amount),
    tagged: r.tagged === 1,
    group:
      r.group_id === null || r.group_name === null
        ? null
        : { id: r.group_id, name: r.group_name },
  };
}

export function readDayEntries(userId: number, date: string): EntryWithMacros[] {
  const rows = statements.entries.selectForDay.all(userId, date) as EntryJoinRow[];
  return rows.map(rowToEntry);
}

export function readEntriesByDate(userId: number, dates: readonly string[]): Map<string, EntryWithMacros[]> {
  const byDate = new Map<string, EntryWithMacros[]>(dates.map((date) => [date, []]));
  const start = dates[0];
  const end = dates.at(-1);
  if (start === undefined || end === undefined) return byDate;

  // A range can contain legacy rows with impossible dates. Only fill requested calendar days.
  for (const row of statements.entries.selectForRange.iterate(userId, start, end)) {
    byDate.get(row.local_date)?.push(rowToEntry(row));
  }
  return byDate;
}

export function rowToEntryGroup(row: EntryGroupRow): EntryGroup {
  return { id: row.id, name: row.name, local_date: row.local_date };
}

export function readGroupEntries(userId: number, groupId: number): EntryWithMacros[] {
  const rows = statements.entries.selectForGroup.all(userId, groupId) as EntryJoinRow[];
  return rows.map(rowToEntry);
}

export function readDailyTotals(userId: number, dates: readonly string[]): Record<string, Macros> {
  const start = dates[0];
  const end = dates.at(-1);
  if (start === undefined || end === undefined) return {};
  const rows = statements.entries.weekSum.all(userId, start, end) as WeekSumRow[];
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return Object.fromEntries(dates.map((date) => {
    const row = byDate.get(date);
    return [date, row === undefined
      ? { kcal: 0, protein: 0, carbs: 0, fat: 0 }
      : { kcal: row.kcal, protein: row.protein, carbs: row.carbs, fat: row.fat }];
  }));
}

export function readSummary(
  userId: number, dates: readonly string[],
): SummaryResult {
  const start = dates[0];
  const end = dates.at(-1);
  const validDates = new Set(dates);
  // Legacy rows can contain impossible dates. Project onto the requested
  // calendar dates, as readDailyTotals does, so those rows don't count.
  const rows = start === undefined || end === undefined ? []
    : statements.entries.weekSum.all(userId, start, end) as WeekSumRow[];
  const logged = rows.filter((row) => validDates.has(row.date));
  const totals = sumMacros(logged);
  const daysLogged = logged.length;
  const points = start === undefined || end === undefined ? []
    : statements.weights.summaryRange.all(userId, start, end) as WeightSummaryPoint[];
  const weighins = points.filter((point) => validDates.has(point.local_date));
  const first = weighins[0] ?? null;
  const last = weighins.at(-1) ?? null;
  const history = readGoalHistory(userId);
  return {
    days_total: dates.length,
    days_logged: daysLogged,
    days_without_entries: dates.length - daysLogged,
    totals,
    average_on_logged_days: daysLogged === 0 ? null : {
      kcal: totals.kcal / daysLogged,
      protein: totals.protein / daysLogged,
      carbs: totals.carbs / daysLogged,
      fat: totals.fat / daysLogged,
    },
    weight: {
      weighin_count: weighins.length,
      first,
      last,
      change_kg: weighins.length < 2 || first === null || last === null
        ? null : Number((last.weight_kg - first.weight_kg).toFixed(1)),
    },
    goal_periods: goalPeriods(history, dates),
    goal_comparison: compareLoggedGoals(history, Object.fromEntries(logged.map((row) => [row.date, row]))),
  };
}

export function rowToWeight(row: WeightRow): WeightEntry {
  return {
    id: row.id,
    local_date: row.local_date,
    weight_kg: row.weight_kg,
    note: row.note,
    peed: row.peed === 1,
    pooped: row.pooped === 1,
  };
}

export function readWeights(userId: number): WeightEntry[] {
  const rows = statements.weights.all.all(userId) as WeightRow[];
  return rows.map(rowToWeight);
}

export function readWeightPage(
  userId: number, start: string, end: string, limit: number, offset: number,
): WeightEntry[] {
  const rows = statements.weights.inRange.all(userId, start, end, limit, offset) as WeightRow[];
  return rows.map(rowToWeight);
}
