// Durable create receipts share the transaction with their business changes.
// These snapshots never participate in current nutrition or goal calculations.

import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { db } from './db.js';
import { statements } from './statements.js';
import { WriteError } from './errors.js';
import type {
  McpCreationReceipt, McpEntriesCreateResult, McpEntryGroupCreateResult, McpProductCreateResult,
} from './types.js';
import { decodeV4Receipt, projectLegacyProductQuality, v4FingerprintInput } from './mcp/legacyReceipts.js';

const RECEIPT_SCHEMA_VERSION = 5;
export type CreateResult = McpEntriesCreateResult | McpEntryGroupCreateResult | McpProductCreateResult;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter((key) => record[key] !== undefined).sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('Unsupported creation request value');
  return encoded;
}

function fingerprint(tool: string, input: unknown): string {
  const request = canonicalJson({ tool, input });
  return createHash('sha256').update(request).digest('hex');
}

export function createWithReceipt<T extends CreateResult>(
  userId: number, toolName: string, key: string, normalizedInput: unknown,
  schema: z.ZodType<T>, create: (receipt: McpCreationReceipt) => T,
): T {
  const requestHash = fingerprint(toolName, normalizedInput);
  return db.transaction(() => {
    const saved = statements.mcpReceipts.select.get(userId, key);
    if (saved !== undefined) {
      if (saved.tool_name !== toolName) {
        throw new WriteError(409, 'idempotency_key_conflict');
      }
      if (saved.schema_version !== 4 && saved.schema_version !== RECEIPT_SCHEMA_VERSION) {
        throw new WriteError(500, 'idempotency_replay_unavailable');
      }
      const matchingHash = saved.schema_version === 4
        ? fingerprint(toolName, v4FingerprintInput(toolName, normalizedInput))
        : requestHash;
      if (saved.request_hash !== matchingHash) throw new WriteError(409, 'idempotency_key_conflict');
      try {
        const snapshot: unknown = JSON.parse(saved.result_json);
        const decoded = saved.schema_version === 4 ? decodeV4Receipt(toolName, snapshot) : snapshot;
        const result = schema.parse(projectLegacyProductQuality(toolName, decoded, normalizedInput));
        if (result.user_id !== userId || result.receipt.replayed
          || result.receipt.idempotency_key !== key
          || result.receipt.applied_at !== new Date(saved.applied_at).toISOString()) {
          throw new Error('Invalid saved receipt metadata');
        }
        return { ...result, receipt: { ...result.receipt, replayed: true } };
      } catch {
        // An unreadable receipt is still proof that the key was consumed.
        throw new WriteError(500, 'idempotency_replay_unavailable');
      }
    }
    const appliedAt = Date.now();
    const receipt = { idempotency_key: key, applied_at: new Date(appliedAt).toISOString(), replayed: false };
    const result = schema.parse(create(receipt));
    const json = JSON.stringify(result);
    statements.mcpReceipts.insert.run(userId, key, toolName, requestHash, json, appliedAt, RECEIPT_SCHEMA_VERSION);
    return result;
  }).immediate();
}
