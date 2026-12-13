// MCP mutations share application writes and validate output before committing.

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { db } from '../db.js';
import { WriteError } from '../errors.js';
import { log } from '../log.js';
import { createWithReceipt } from '../idempotency.js';
import { normalizeEntryGroupName } from '../../shared/normalize.js';
import { MAX_ENTRY_GROUP_MEMBERS } from '../../shared/constraints.js';
import { parseProductText } from '../../shared/productText.js';
import {
  createEntries, updateEntry, deleteEntry, createProduct, updateProduct, deleteProduct,
  createEntryGroup, updateEntryGroup, ungroupEntries, deleteEntryGroup,
} from '../writes.js';
import type {
  McpEntryWriteResult, McpEntryDeleteResult, McpProductWriteResult, McpProductDeleteResult,
  McpEntryGroupResult, McpUngroupResult, McpEntryGroupDeleteResult,
  McpCreationReceipt,
} from '../types.js';
import { ReadInputError, requireAccount } from './results.js';
import { toMcpEntry } from './entries.js';
import {
  localDate, localTime, createAnnotations, changeAnnotations, positiveId, amount, idempotencyKey,
  entryCreateItem, batchGroupName, entryGroupName, newProductInput, per100Input, productFields,
  entryWriteSchema, productWriteSchema, entryDeleteSchema, productDeleteSchema, entryGroupResultSchema, ungroupResultSchema,
  entryGroupDeleteSchema, entriesCreateSchema, productCreateSchema, entryGroupCreateSchema,
} from './schemas.js';

function normalizeNewProduct(input: z.output<typeof newProductInput>) {
  const { name, brand, barcode, unit, per100, high_quality_protein } = input;
  // Zod counts code points, while storage bounds UTF-16 code units. Keep
  // invalid raw text for createProduct to reject inside the receipt transaction.
  const rawText = { name, brand, barcode };
  const text = parseProductText(rawText) ?? rawText;
  return {
    ...text,
    unit,
    per100,
    // Omitted and false both create an unchecked food. Keep their fingerprints compatible with earlier receipts.
    ...(high_quality_protein === true ? { high_quality_protein } : {}),
  };
}

export function registerWriteTools(server: McpServer, user_id: number, canWrite: boolean): void {
  function mutationResult<T extends Record<string, unknown>>(toolName: string, write: () => T): CallToolResult {
    try {
      // Check here as well as at registration so every mutation has a scope gate.
      if (!canWrite) return { isError: true, content: [{ type: 'text', text: 'insufficient_scope' }] };
      requireAccount(user_id);
      const result = write();
      const replayed = (result as { receipt?: McpCreationReceipt }).receipt?.replayed === true;
      // Shared writes may run under a batch/receipt transaction. Emit success
      // only after that outer transaction has committed, never for its savepoints.
      log.info(replayed ? 'MCP creation replayed' : 'MCP mutation committed', { userId: user_id, toolName });
      return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
    } catch (error) {
      const controlled = error instanceof WriteError || error instanceof ReadInputError;
      if (!controlled) log.error('MCP write failed', { toolName });
      return { isError: true, content: [{ type: 'text', text: controlled ? error.message : 'write_failed' }] };
    }
  }

  function writeResult<T extends McpEntryWriteResult | McpEntryDeleteResult | McpProductWriteResult | McpProductDeleteResult
    | McpEntryGroupResult | McpUngroupResult | McpEntryGroupDeleteResult>(
    toolName: string, schema: z.ZodType<T>, write: () => T,
  ): CallToolResult {
    return mutationResult(toolName, () => db.transaction(() => schema.parse(write()))());
  }

  function createResult<T extends Record<string, unknown> & { receipt: McpCreationReceipt }>(
    toolName: string, key: string, normalizedInput: unknown, schema: z.ZodType<T>,
    write: (receipt: McpCreationReceipt) => T,
  ): CallToolResult {
    return mutationResult(toolName, () => createWithReceipt(user_id, toolName, key, normalizedInput, schema, write));
  }

  if (canWrite) {
    server.registerTool('create_entries', {
      description: 'Log 1–50 food entries at one local_date (YYYY-MM-DD) and local_time (24-hour HH:MM) in an all-or-nothing batch. Each item takes an amount of at least 1 in the food’s g or ml unit, with decimals allowed, and exactly one of product_id or temp_product. Use product_id for an owned saved food. Use temp_product only when the user explicitly asks for a temporary or one-off food. A failed library search is never a reason to use TEMP. Each temp_product creates a new private food outside the library, even with a barcode. Supply its name, unit, and per100 values for kcal, protein, carbs, and fat. Each item creates a separate entry in input order, including repeated foods. For two or more items, optional group_name groups the entire batch. After an uncertain outcome, retry with the same idempotency_key and arguments. Returned totals cover only the batch.',
      inputSchema: z.strictObject({
        idempotency_key: idempotencyKey,
        entries: z.array(entryCreateItem).min(1).max(50),
        local_date: localDate,
        local_time: localTime,
        group_name: batchGroupName,
      }).refine((input) => input.group_name === undefined || input.entries.length >= 2, 'A group requires at least two entries'),
      outputSchema: entriesCreateSchema,
      annotations: createAnnotations,
    }, ({ idempotency_key, entries, group_name, ...input }) => {
      const normalized = {
        ...input,
        entries: entries.map((item) => 'temp_product' in item
          ? { temp_product: normalizeNewProduct(item.temp_product), amount: item.amount }
          : item),
        ...(group_name === undefined ? {} : { group_name: normalizeEntryGroupName(group_name) }),
      };
      return createResult('create_entries', idempotency_key, normalized, entriesCreateSchema, (receipt) => {
        const result = createEntries(user_id, normalized);
        return { user_id, ...result, entries: result.entries.map(toMcpEntry), receipt };
      });
    });

    server.registerTool('update_entry', {
      description: 'Edit one food entry, including an entry for a temporary food. Pass the entry’s top-level id as entry_id. Supply at least one of amount, product_id, or local_time (24-hour HH:MM). Omitted fields keep their values. A replacement product_id must identify an owned saved food. Give any supplied amount in the food’s g or ml unit, at least 1 with decimals allowed. If the replacement changes the unit, supply an explicit amount in the new unit. The entry keeps its ID, local date, creation timestamp, and group membership. The result includes the edited entry and its macros, which KCAL recalculates when the amount or food changes.',
      inputSchema: z.strictObject({
        entry_id: positiveId, amount: amount.optional(), product_id: positiveId.optional(), local_time: localTime.optional(),
      }).refine(({ entry_id: _id, ...patch }) => Object.values(patch).some((value) => value !== undefined), 'Supply at least one entry change'),
      outputSchema: entryWriteSchema,
      annotations: changeAnnotations,
    }, ({ entry_id, amount, product_id, local_time }) => writeResult('update_entry', entryWriteSchema, () => ({
      user_id,
      entry: toMcpEntry(updateEntry(user_id, entry_id, {
        ...(amount === undefined ? {} : { amount }),
        ...(product_id === undefined ? {} : { product_id }),
        ...(local_time === undefined ? {} : { local_time }),
      })),
    })));

    server.registerTool('delete_entry', {
      description: 'Permanently delete one food entry in the connected account. Pass the target entry’s top-level id as entry_id. The entry stops contributing to totals, and KCAL keeps its product. If fewer than two entries remain in its group, KCAL removes the group and leaves any surviving entry logged without a group. dissolved_group_id is the ID of the removed group, or null.',
      inputSchema: z.strictObject({ entry_id: positiveId }),
      outputSchema: entryDeleteSchema,
      annotations: changeAnnotations,
    }, ({ entry_id }) => writeResult('delete_entry', entryDeleteSchema, () => ({ user_id, ...deleteEntry(user_id, entry_id) })));

    server.registerTool('create_product', {
      description: 'Save one reusable food to the connected library. Supply name, unit (g or ml), and per100 values for kcal and grams of protein, carbs, and fat, all per 100 of that unit. Brand and barcode default to null. A saved food with a barcode can appear in the shared catalog. A saved food without a barcode stays private. Use the user’s supplied high_quality_protein choice first. Otherwise copy the flag from a shared barcode template when using one. For other new foods, choose true for clear sources like plain yogurt, milk, eggs, or tuna. The flag defaults to false. To log a requested portion, use create_entries with the returned product.id.',
      inputSchema: z.strictObject({ idempotency_key: idempotencyKey, ...newProductInput.shape }),
      outputSchema: productCreateSchema,
      annotations: createAnnotations,
    }, ({ idempotency_key, ...input }) => {
      const normalized = normalizeNewProduct(input);
      return createResult('create_product', idempotency_key, normalized, productCreateSchema, (receipt) => ({
        user_id, product: createProduct(user_id, { ...normalized, is_temp: false }), receipt,
      }));
    });

    server.registerTool('update_product', {
      description: 'Edit one owned saved or temporary food by product_id. This ID is product.id on a food entry and id on an owned result from search_products. For a single log’s amount, food, or time, use update_entry. Supply at least one change. Omit fields and individual per100 values you want to keep. Set brand or barcode to null to clear it. Nutrition edits recalculate macros and historical totals wherever this food was logged. Unit edits relabel existing portions with the new unit using their original numbers. Change high_quality_protein only at the user’s request. The classification applies to every log using the food. Saved foods with a barcode are eligible for the shared catalog. Temporary foods stay private.',
      inputSchema: z.strictObject({
        product_id: positiveId,
        name: productFields.name.optional(), brand: productFields.brand.optional(),
        unit: productFields.unit.optional(), barcode: productFields.barcode.optional(),
        high_quality_protein: productFields.high_quality_protein.optional()
          .describe('If true, all logged protein from this food counts toward the high-quality protein subtotal. If false, the subtotal excludes this food’s protein. Omit to keep the current classification.'),
        per100: per100Input.partial()
          .refine((values) => Object.values(values).some((value) => value !== undefined), 'Supply at least one macro').optional(),
      }).refine(({ product_id: _id, ...patch }) => Object.values(patch).some((value) => value !== undefined), 'Supply at least one product change'),
      outputSchema: productWriteSchema,
      annotations: changeAnnotations,
    }, ({ product_id, name, brand, unit, barcode, high_quality_protein, per100 }) => writeResult('update_product', productWriteSchema, () => ({
      user_id,
      product: updateProduct(user_id, product_id, {
        ...(name !== undefined ? { name } : {}), ...(brand !== undefined ? { brand } : {}),
        ...(unit !== undefined ? { unit } : {}), ...(barcode !== undefined ? { barcode } : {}),
        ...(high_quality_protein !== undefined ? { high_quality_protein } : {}),
        ...(per100 !== undefined ? { per100: {
          ...(per100.kcal !== undefined ? { kcal: per100.kcal } : {}),
          ...(per100.protein !== undefined ? { protein: per100.protein } : {}),
          ...(per100.carbs !== undefined ? { carbs: per100.carbs } : {}),
          ...(per100.fat !== undefined ? { fat: per100.fat } : {}),
        } } : {}),
      }),
    })));

    server.registerTool('delete_product', {
      description: 'Permanently delete the owned product identified by product_id and every food entry linked to it across all dates. In a food entry, use product.id as product_id. Those entries stop contributing to totals. KCAL keeps other product records and their entries, including copies with different product IDs. Groups left with fewer than two entries dissolve, leaving any survivor ungrouped. deleted_entry_count reports how many entries were removed. Use delete_entry to remove one food entry and keep the product.',
      inputSchema: z.strictObject({ product_id: positiveId }),
      outputSchema: productDeleteSchema,
      annotations: changeAnnotations,
    }, ({ product_id }) => writeResult('delete_product', productDeleteSchema, () => ({ user_id, ...deleteProduct(user_id, product_id) })));

    server.registerTool('create_entry_group', {
      description: 'Create a named group for 2–1,000 existing food entries from one valid local date. Set entry_ids to the id values of distinct, ungrouped entries from the connected account. The group uses their local date. Entries can have different times and may reference saved or temporary foods. Grouping keeps entries separate and preserves their amounts and contribution to totals. To group new entries as you log them, pass group_name to create_entries. To retry, reuse the same idempotency_key, name, and set of entry IDs.',
      inputSchema: z.strictObject({
        idempotency_key: idempotencyKey,
        name: entryGroupName,
        entry_ids: z.array(positiveId).min(2).max(MAX_ENTRY_GROUP_MEMBERS)
          .refine((ids) => new Set(ids).size === ids.length, 'Entry IDs must be unique'),
      }),
      outputSchema: entryGroupCreateSchema,
      annotations: createAnnotations,
    }, ({ idempotency_key, name, entry_ids }) => {
      const normalized = { name: normalizeEntryGroupName(name), entry_ids: [...entry_ids].sort((a, b) => a - b) };
      return createResult('create_entry_group', idempotency_key, normalized, entryGroupCreateSchema, (receipt) => {
        const result = createEntryGroup(user_id, normalized.name, normalized.entry_ids);
        return { user_id, ...result, entries: result.entries.map(toMcpEntry), receipt };
      });
    });

    server.registerTool('update_entry_group', {
      description: 'Rename one owned group of food entries. Use a member entry’s group.id as group_id. get_day and get_meals expose that value. The call changes only the name and returns the renamed group and its member entries. Use update_entry to correct a member’s amount, food, or time.',
      inputSchema: z.strictObject({ group_id: positiveId, name: entryGroupName }),
      outputSchema: entryGroupResultSchema,
      annotations: changeAnnotations,
    }, ({ group_id, name }) => writeResult('update_entry_group', entryGroupResultSchema, () => {
      const result = updateEntryGroup(user_id, group_id, name);
      return { user_id, ...result, entries: result.entries.map(toMcpEntry) };
    }));

    server.registerTool('ungroup_entries', {
      description: 'Remove one owned group and keep every member entry in the food log. Pass the target group’s id as group_id. In get_day or get_meals, this is group.id on a member entry. Entries keep their IDs, products, amounts, dates, and times. Totals stay the same, and returned members have group set to null. Use delete_entry_group to remove the group and its food entries together.',
      inputSchema: z.strictObject({ group_id: positiveId }),
      outputSchema: ungroupResultSchema,
      annotations: changeAnnotations,
    }, ({ group_id }) => writeResult('ungroup_entries', ungroupResultSchema, () => {
      const result = ungroupEntries(user_id, group_id);
      return { user_id, ...result, entries: result.entries.map(toMcpEntry) };
    }));

    server.registerTool('delete_entry_group', {
      description: 'Permanently delete a group and every food entry in it from the connected account. To remove the group and keep its entries, use ungroup_entries. In get_day and get_meals, a member entry’s group.id is the group_id for this tool. Deleted entries are removed from day and week totals. Products and unrelated entries remain. Returns deleted_entry_ids.',
      inputSchema: z.strictObject({ group_id: positiveId }),
      outputSchema: entryGroupDeleteSchema,
      annotations: changeAnnotations,
    }, ({ group_id }) => writeResult('delete_entry_group', entryGroupDeleteSchema, () => ({ user_id, ...deleteEntryGroup(user_id, group_id) })));
  }
}
