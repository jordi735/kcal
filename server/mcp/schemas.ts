// MCP input/output schemas and tool annotations. Keep the public contracts here.

import { z } from 'zod';
import {
  isLocalDate, MIN_ENTRY_AMOUNT, parseEntryGroupName, MAX_PRODUCT_BARCODE_LENGTH,
  MAX_PRODUCT_BRAND_LENGTH, MAX_PRODUCT_KCAL_PER100, MAX_PRODUCT_MACRO_GRAMS_PER100,
  MAX_PRODUCT_NAME_LENGTH, MAX_ENTRY_AMOUNT, isLocalTime,
} from '../../shared/constraints.js';
import { parseNormalizedProductBrand, parseNormalizedProductName } from '../../shared/productText.js';
import { DATE_RE, TIME_RE } from '../guards.js';
import type {
  McpEntry, McpEntryWriteResult, McpEntryDeleteResult, McpProductWriteResult, McpProductDeleteResult,
  McpEntryGroupResult, McpUngroupResult, McpEntryGroupDeleteResult,
  McpCreationReceipt, McpEntriesCreateResult, McpProductCreateResult, McpEntryGroupCreateResult,
} from '../types.js';

export const dateString = z.string().regex(DATE_RE);
export const localDate = dateString.refine(isLocalDate, 'Use a valid YYYY-MM-DD calendar date');
export const localTime = z.string().refine(isLocalTime, 'Use a valid HH:MM time');
export const macrosSchema = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
});
export const productSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  brand: z.string().nullable(),
  unit: z.enum(['g', 'ml']),
  barcode: z.string().nullable(),
  per100: macrosSchema,
  is_temp: z.boolean(),
  high_quality_protein: z.boolean(),
});
export const productTemplateSchema = productSchema.omit({ id: true, is_temp: true });
export const entryGroupSchema = z.object({
  id: z.number().int(), name: z.string(), local_date: dateString,
});
export const entrySchema = z.object({
  id: z.number().int(),
  product: productSchema,
  amount: z.number(),
  local_date: dateString,
  local_time: z.string().regex(TIME_RE),
  macros: macrosSchema,
  group: z.object({ id: z.number().int(), name: z.string() }).nullable(),
}) satisfies z.ZodType<McpEntry>;
export const weightSchema = z.object({
  id: z.number().int(),
  local_date: dateString,
  weight_kg: z.number(),
  note: z.string().nullable(),
  peed: z.boolean().describe('Whether the user peed before this weigh-in'),
  pooped: z.boolean().describe('Whether the user pooped before this weigh-in'),
});
export const pagination = {
  limit: z.number().int().min(1).max(500).default(100)
    .describe('Maximum number of weigh-ins to return per page. Use an integer from 1 to 500. Defaults to 100.'),
  offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 500).default(0)
    .describe('Number of matching weigh-ins to skip. Defaults to 0 for the first page. '
      + 'To continue, pass the previous page’s non-null next_offset with the same date filters.'),
};
export const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
export const createAnnotations = {
  readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false,
};
export const changeAnnotations = {
  readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false,
};
export const positiveId = z.number().int().positive();
// Keep SQLite's amount * per100 arithmetic finite as well as entry serialization.
export const amount = z.number().min(MIN_ENTRY_AMOUNT).max(MAX_ENTRY_AMOUNT);
export const idempotencyKey = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/)
  .describe('Generate a fresh key for each new creation in this KCAL account, across all create tools. A UUID is recommended. '
    + 'When retrying the same create request, use the same tool with the original key and arguments.');
export const receiptSchema = z.object({
  idempotency_key: idempotencyKey.describe('The idempotency_key supplied with the original successful create request. A replay returns the same key.'),
  applied_at: z.iso.datetime(),
  replayed: z.boolean(),
}) satisfies z.ZodType<McpCreationReceipt>;
const groupNameNormalization = 'KCAL keeps the supplied case, trims surrounding whitespace, '
  + 'and replaces every run of internal whitespace with one space. The resulting name must be 1–64 UTF-16 code units.';
export const entryGroupName = z.string()
  .refine((name) => parseEntryGroupName(name) !== null, 'Use a group name of 1–64 characters after whitespace normalization')
  .describe(`Group display name. ${groupNameNormalization}`);
export const batchGroupName = entryGroupName.optional().describe(
  `Optional name for a new group containing all entries in this batch. If provided, the batch must contain at least two entries. ${groupNameNormalization}`,
);
export const per100Input = z.strictObject({
  kcal: z.number().min(0).max(MAX_PRODUCT_KCAL_PER100),
  protein: z.number().min(0).max(MAX_PRODUCT_MACRO_GRAMS_PER100),
  carbs: z.number().min(0).max(MAX_PRODUCT_MACRO_GRAMS_PER100),
  fat: z.number().min(0).max(MAX_PRODUCT_MACRO_GRAMS_PER100),
});
export const productFields = {
  // Zod's max() owns raw-length diagnostics. Refine only adds stored-length or
  // blank-name issues, preserving the existing public validation messages.
  name: z.string().max(MAX_PRODUCT_NAME_LENGTH).refine((name) => parseNormalizedProductName(name) !== null,
    'Use a nonblank name within the normalized length limit'),
  brand: z.string().max(MAX_PRODUCT_BRAND_LENGTH).nullable()
    .refine((brand) => parseNormalizedProductBrand(brand) !== null,
      'Brand exceeds the normalized length limit'),
  unit: z.enum(['g', 'ml']),
  barcode: z.string().max(MAX_PRODUCT_BARCODE_LENGTH).nullable(),
  high_quality_protein: z.boolean(),
};
export const newProductInput = z.strictObject({
  ...productFields,
  brand: productFields.brand.default(null),
  barcode: productFields.barcode.default(null),
  high_quality_protein: productFields.high_quality_protein.optional()
    .describe('If true, all logged protein from this food counts toward the high-quality protein subtotal. Defaults to false.'),
  per100: per100Input,
});
export const entryCreateItem = z.union([
  z.strictObject({ product_id: positiveId, amount }),
  z.strictObject({ temp_product: newProductInput, amount }),
]);
export const entryWriteSchema = z.object({ user_id: z.number().int(), entry: entrySchema }) satisfies z.ZodType<McpEntryWriteResult>;
export const productWriteSchema = z.object({ user_id: z.number().int(), product: productSchema }) satisfies z.ZodType<McpProductWriteResult>;
export const productCreateSchema = productWriteSchema.extend({ receipt: receiptSchema }) satisfies z.ZodType<McpProductCreateResult>;
export const entriesCreateSchema = z.object({
  user_id: z.number().int(), entries: z.array(entrySchema), group: entryGroupSchema.nullable(),
  totals: macrosSchema, receipt: receiptSchema,
}) satisfies z.ZodType<McpEntriesCreateResult>;
export const entryDeleteSchema = z.object({
  user_id: z.number().int(), ok: z.literal(true), entry_id: z.number().int(),
  dissolved_group_id: z.number().int().nullable(),
}) satisfies z.ZodType<McpEntryDeleteResult>;
export const productDeleteSchema = z.object({
  user_id: z.number().int(), ok: z.literal(true), product_id: z.number().int(),
  deleted_entry_count: z.number().int().nonnegative(),
}) satisfies z.ZodType<McpProductDeleteResult>;
export const entryGroupResultSchema = z.object({
  user_id: z.number().int(), group: entryGroupSchema, entries: z.array(entrySchema),
}) satisfies z.ZodType<McpEntryGroupResult>;
export const entryGroupCreateSchema = entryGroupResultSchema.extend({ receipt: receiptSchema }) satisfies z.ZodType<McpEntryGroupCreateResult>;
export const ungroupResultSchema = z.object({
  user_id: z.number().int(), ok: z.literal(true), group_id: z.number().int(), entries: z.array(entrySchema),
}) satisfies z.ZodType<McpUngroupResult>;
export const entryGroupDeleteSchema = z.object({
  user_id: z.number().int(), ok: z.literal(true), group_id: z.number().int(), deleted_entry_ids: z.array(z.number().int()),
}) satisfies z.ZodType<McpEntryGroupDeleteResult>;
