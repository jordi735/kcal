// Read-only MCP tools. Their account comes from verified OAuth credentials.

import { sumMacros } from '../../shared/macros.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAX_PRODUCT_BARCODE_LENGTH, MAX_PRODUCT_SEARCH_QUERY_LENGTH } from '../../shared/constraints.js';
import { rangeDates, weekDates } from '../../shared/dates.js';
import { resolveGoals } from '../../shared/goals.js';
import { readGoalHistory } from '../goals.js';
import { lookupBarcode, searchProductPage } from '../products.js';
import {
  readDailyTotals, readDayEntries, readEntriesByDate, readSummary, readWeightPage,
} from '../reads.js';
import type {
  McpDayResult, McpMealsResult, McpProductSearchResult, McpSummaryResult, McpWeekResult, McpWeighinsResult,
} from '../types.js';
import { ReadInputError, requireAccount, readResult } from './results.js';
import { toMcpEntry } from './entries.js';
import {
  dateString, localDate, macrosSchema, productSchema, entrySchema, weightSchema,
  pagination, annotations, productTemplateSchema,
} from './schemas.js';

export function registerReadTools(server: McpServer, user_id: number): void {
  server.registerTool('get_day', {
    description: 'Read the connected account’s food log for one local date. Each entry includes its ID, local time, amount in the product’s g or ml unit, product details including the product ID, calories and macros, and a group reference when present. The entries list is flat and ordered by increasing entry ID. Use local_time for time-of-day order. Daily totals use current product nutrition and count each entry once, including group members. A date without food entries returns an empty entries list and zero totals. daily_goals gives the goals in effect on the date, or null when unknown. Use get_meals for a date range.',
    inputSchema: z.strictObject({ date: localDate.describe('Local calendar date to read. Supply a valid date-only string in YYYY-MM-DD format, such as 2024-02-29.') }),
    outputSchema: z.object({
      user_id: z.number().int(),
      date: dateString,
      entries: z.array(entrySchema),
      totals: macrosSchema,
      daily_goals: macrosSchema.nullable(),
    }) satisfies z.ZodType<McpDayResult>,
    annotations,
  }, ({ date }) => readResult(() => {
    requireAccount(user_id);
    const entries = readDayEntries(user_id, date).map(toMcpEntry);
    return {
      user_id, date, entries,
      totals: sumMacros(entries.map((entry) => entry.macros)),
      daily_goals: resolveGoals(readGoalHistory(user_id), date),
    };
  }));

  server.registerTool('get_meals', {
    description: 'Get individual food entries, calorie and macro totals, and effective goals for every local date in an inclusive range of up to 31 days. Entries include product details, amounts, recorded times, macros, and a named group reference when grouped. Each day’s totals include all its entries. Dates without entries return an empty list and zero totals. Goals are null if unknown.',
    inputSchema: z.strictObject({
      start_date: localDate.describe('First local calendar date to include (YYYY-MM-DD).'),
      end_date: localDate.describe('Last local calendar date to include (YYYY-MM-DD). It can equal start_date or be up to 30 calendar days later.'),
    }),
    outputSchema: z.object({
      user_id: z.number().int(),
      start_date: dateString,
      end_date: dateString,
      days: z.record(dateString, z.object({ entries: z.array(entrySchema), totals: macrosSchema, daily_goals: macrosSchema.nullable() })),
    }) satisfies z.ZodType<McpMealsResult>,
    annotations,
  }, ({ start_date, end_date }) => readResult(() => {
    const dates = rangeDates(start_date, end_date, 31);
    requireAccount(user_id);
    const history = readGoalHistory(user_id);
    const byDate = readEntriesByDate(user_id, dates);
    const days = Object.fromEntries(Array.from(byDate, ([date, dayEntries]) => {
      const entries = dayEntries.map(toMcpEntry);
      return [date, { entries, totals: sumMacros(entries.map((entry) => entry.macros)), daily_goals: resolveGoals(history, date) }];
    }));
    return { user_id, start_date, end_date, days };
  }));

  server.registerTool('get_week', {
    description: 'Get calorie and macro totals for each day and the full Monday–Sunday week containing the requested local date. Each of the seven days includes its effective goals, or null if unknown. Use get_day for one date’s food entries or get_meals for entries across dates.',
    inputSchema: z.strictObject({ date: localDate.describe('A local calendar date in the requested Monday–Sunday week (YYYY-MM-DD).') }),
    outputSchema: z.object({
      user_id: z.number().int(),
      start_date: dateString,
      end_date: dateString,
      days: z.record(dateString, z.object({ totals: macrosSchema, daily_goals: macrosSchema.nullable() })),
      totals: macrosSchema,
    }) satisfies z.ZodType<McpWeekResult>,
    annotations,
  }, ({ date }) => readResult(() => {
    requireAccount(user_id);
    const dates = weekDates(date);
    const totals = readDailyTotals(user_id, dates);
    const history = readGoalHistory(user_id);
    const days = Object.fromEntries(dates.map((date) => [date, { totals: totals[date]!, daily_goals: resolveGoals(history, date) }]));
    return {
      user_id, start_date: dates[0]!, end_date: dates[6]!, days,
      totals: sumMacros(Object.values(totals)),
    };
  }));

  server.registerTool('get_weighins', {
    description: 'Get weigh-ins for the connected KCAL account, newest first by local date. Each record includes its date, weight in kilograms, any note, and whether the user peed and whether they pooped before weighing in. Supply either or both inclusive date bounds to filter the results. Follow next_offset for more records.',
    inputSchema: z.strictObject({
      start_date: localDate.optional().describe('Include weigh-ins on or after this local calendar date (YYYY-MM-DD). Omit to leave the start of the range open.'),
      end_date: localDate.optional().describe('Include weigh-ins on or before this local calendar date (YYYY-MM-DD). Omit to leave the end of the range open. If both bounds are supplied, use a date on or after start_date.'),
      ...pagination,
    }),
    outputSchema: z.object({
      user_id: z.number().int(),
      weighins: z.array(weightSchema),
      next_offset: z.number().int().nullable(),
    }) satisfies z.ZodType<McpWeighinsResult>,
    annotations,
  }, ({ start_date, end_date, limit, offset }) => readResult(() => {
    const start = start_date ?? '0000-01-01';
    const end = end_date ?? '9999-12-31';
    if (start > end) throw new ReadInputError('invalid_date_range');
    requireAccount(user_id);
    const rows = readWeightPage(user_id, start, end, limit + 1, offset);
    return {
      user_id, weighins: rows.slice(0, limit),
      next_offset: rows.length > limit ? offset + limit : null,
    };
  }));

  server.registerTool('get_summary', {
    description: 'Get calorie and macro totals, counts of dates with and without entries, dated goals, and weight change for an inclusive range of up to 366 local dates. A date counts as logged when it has at least one entry, including dates with zero calories. Daily averages divide the totals by the number of logged dates. If there are no logged dates, totals are zero and averages are null. Goal periods cover the full range. The goal comparison sums logged nutrition and effective goals over the same dates with both entries and known goals. Both comparison totals are null when no date qualifies. Weight change is the last in-range weight minus the first, in kilograms, or null with fewer than two weigh-ins.',
    inputSchema: z.strictObject({
      start_date: localDate.describe('First local calendar date to include (YYYY-MM-DD).'),
      end_date: localDate.describe('Last local calendar date to include (YYYY-MM-DD). It can equal start_date or be up to 365 calendar days later.'),
    }),
    outputSchema: z.object({
      user_id: z.number().int(),
      start_date: dateString,
      end_date: dateString,
      days_total: z.number().int(),
      days_logged: z.number().int(),
      days_without_entries: z.number().int(),
      totals: macrosSchema,
      average_on_logged_days: macrosSchema.nullable(),
      goal_periods: z.array(z.object({ start_date: dateString, end_date: dateString, daily_goals: macrosSchema.nullable() })),
      goal_comparison: z.object({
        days_compared: z.number().int().nonnegative(),
        logged_totals: macrosSchema.nullable(),
        goal_totals: macrosSchema.nullable(),
      }),
      weight: z.object({
        weighin_count: z.number().int(),
        first: weightSchema.pick({ local_date: true, weight_kg: true }).nullable(),
        last: weightSchema.pick({ local_date: true, weight_kg: true }).nullable(),
        change_kg: z.number().nullable(),
      }),
    }) satisfies z.ZodType<McpSummaryResult>,
    annotations,
  }, ({ start_date, end_date }) => readResult(() => {
    const dates = rangeDates(start_date, end_date, 366);
    requireAccount(user_id);
    return {
      user_id, start_date, end_date, ...readSummary(user_id, dates),
    };
  }));

  server.registerTool('search_products', {
    description: 'Browse saved foods in the connected account, search by name or brand, or list recently logged foods. Each whitespace-separated term must appear literally in the name or brand, in any order. Matching ignores case and treats accents and punctuation literally. Follow next_offset for more library results. Send barcode alone for exact lookup. An owned saved match appears in products. If there is only a shared match, it appears in template without a product ID. A miss leaves products empty and template null. Both modes exclude temporary foods. per100 gives nutrition per 100 g or 100 ml, according to unit.',
    inputSchema: z.strictObject({
      query: z.string().max(MAX_PRODUCT_SEARCH_QUERY_LENGTH, { abort: true }).trim().min(1).optional()
        .describe('Literal terms from the food name, brand, or both. Use nonblank text of at most 512 characters before trimming. Omit query to browse.'),
      sort: z.enum(['name', 'recent']).optional().describe('name (default) orders matches by product name. recent includes only foods with an existing log entry and sorts them by their latest entry creation time, newest first.'),
      limit: z.number().int().min(1).max(100).optional().describe('Maximum number of saved foods to return per library page. Use an integer from 1 to 100. Defaults to 50.'),
      offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 100).optional().describe('Number of matching saved foods to skip. Defaults to 0 for the first page. To continue, pass the previous page’s non-null next_offset with the same query and sort.'),
      barcode: z.string().trim().min(1).max(MAX_PRODUCT_BARCODE_LENGTH).optional()
        .describe('Supply barcode as the only input. Use the exact barcode string with any leading zeros intact. KCAL trims surrounding whitespace before matching, and the trimmed string must contain 1–64 Unicode code points.'),
    }).refine(({ barcode, ...library }) => barcode === undefined || Object.values(library).every((value) => value === undefined), 'Barcode must be the only input'),
    outputSchema: z.object({
      user_id: z.number().int(),
      products: z.array(productSchema),
      template: productTemplateSchema.nullable(),
      next_offset: z.number().int().nullable(),
    }) satisfies z.ZodType<McpProductSearchResult>,
    annotations,
  }, ({ query, sort, limit, offset, barcode }) => readResult(() => {
    requireAccount(user_id);
    if (barcode !== undefined) return { user_id, ...lookupBarcode(user_id, barcode), next_offset: null };
    return {
      user_id, ...searchProductPage(user_id, { ...(query === undefined ? {} : { query }), sort: sort ?? 'name', limit: limit ?? 50, offset: offset ?? 0 }),
      template: null,
    };
  }));
}
