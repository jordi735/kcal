// Every application-level prepared statement, grouped by domain.
// Migration-bookkeeping statements live in db.ts itself — they run during
// bootstrap before this module can load.
//
// In user-scoped WHERE clauses, bind the owner before the resource ID.
// UPDATE statements bind their SET values before the WHERE parameters.

import { db } from './db.js';
import type {
  EntryGroupRow, EntryInsertBindings, EntryJoinRow, EntryMembershipRow, EntryUpdateBindings,
  GoalHistoryRow, GoalHistoryUpsertBindings, GoalsRow, McpCreationReceiptInsertBindings, McpCreationReceiptRow,
  OAuthGrantInsertBindings, OAuthRequestInsertBindings, OAuthRequestRow, OAuthTokenInsertBindings, OAuthTokenRow,
  ProductInsertBindings, ProductRow, ProductRowWithOwner, ProductSearchRow, ProductUpdateBindings,
  SessionInsertBindings, SessionRow, UserRow, WeekSumRow, WeightInsertBindings, WeightRow,
  WeightSummaryPoint, WeightUpdateBindings,
} from './types.js';

const PRODUCT_COLS =
  'id, name, brand, unit, barcode, kcal_per100, protein_per100, carbs_per100, fat_per100, high_quality_protein, is_temp';

// Same columns as PRODUCT_COLS, qualified for product queries joining entries.
const PRODUCT_COLS_P =
  'p.id, p.name, p.brand, p.unit, p.barcode, p.kcal_per100, p.protein_per100, p.carbs_per100, p.fat_per100, p.high_quality_protein, p.is_temp';

// Columns for the entries-JOIN-products shape, with `p_` prefixes so the
// result row can be deserialised into EntryJoinRow without collisions.
const ENTRY_WITH_PRODUCT_COLS = `
  e.id AS id, e.amount AS amount, e.local_date AS local_date, e.local_time AS local_time,
  e.tagged AS tagged,
  g.id AS group_id, g.name AS group_name,
  p.id AS p_id, p.name AS p_name, p.brand AS p_brand, p.unit AS p_unit, p.barcode AS p_barcode,
  p.kcal_per100          AS p_kcal_per100,
  p.protein_per100       AS p_protein_per100,
  p.carbs_per100         AS p_carbs_per100,
  p.fat_per100           AS p_fat_per100,
  p.high_quality_protein AS p_high_quality_protein,
  p.is_temp              AS p_is_temp
`;

const ENTRY_JOIN_FROM = `
  FROM entries e
  JOIN products p ON p.id = e.product_id
  LEFT JOIN entry_groups g
    ON g.id = e.group_id
   AND g.user_id = e.user_id
   AND g.local_date = e.local_date
`;

export const statements = {
  oauth: {
    // Clients are protocol identities, not app users. SDK client auth needs a
    // retrievable client secret; never expose this metadata through app/MCP reads.
    client: db.prepare<[clientId: string], { metadata: string }>(
      'SELECT metadata FROM oauth_clients WHERE id = ?',
    ),
    insertClient: db.prepare<[clientId: string, metadataJson: string]>(
      'INSERT INTO oauth_clients (id, metadata) VALUES (?, ?)',
    ),
    // (id_hash, browser_hash, client_id, redirect_uri, state, challenge, resource, expires_at, scopes)
    insertRequest: db.prepare<OAuthRequestInsertBindings>(`INSERT INTO oauth_requests
      (id_hash, browser_hash, client_id, redirect_uri, state, challenge, resource, expires_at, scopes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    // (id_hash, browser_hash, now) — an unapproved request belongs to a browser.
    pendingRequest: db.prepare<[idHash: string, browserHash: string, now: number], OAuthRequestRow>(
      `SELECT * FROM oauth_requests
      WHERE id_hash = ? AND browser_hash = ? AND expires_at > ? AND code_hash IS NULL`,
    ),
    // (user_id, code_hash, expires_at, approved scopes, id_hash)
    approveRequest: db.prepare<[userId: number, codeHash: string, expiresAt: number, scopes: string, idHash: string]>(
      `UPDATE oauth_requests SET user_id = ?, code_hash = ?, expires_at = ?, scopes = ? WHERE id_hash = ?`,
    ),
    deleteRequest: db.prepare<[idHash: string]>('DELETE FROM oauth_requests WHERE id_hash = ?'),
    // (client_id, code_hash, now)
    code: db.prepare<[clientId: string, codeHash: string, now: number], OAuthRequestRow>(
      'SELECT * FROM oauth_requests WHERE client_id = ? AND code_hash = ? AND expires_at > ?',
    ),
    // (id, user_id, client_id, resource, expires_at, scopes)
    insertGrant: db.prepare<OAuthGrantInsertBindings>(
      `INSERT INTO oauth_grants (id, user_id, client_id, resource, expires_at, scopes) VALUES (?, ?, ?, ?, ?, ?)`,
    ),
    // (hash, grant_id, kind, expires_at, scopes)
    insertToken: db.prepare<OAuthTokenInsertBindings>(
      'INSERT INTO oauth_tokens (hash, grant_id, kind, expires_at, scopes) VALUES (?, ?, ?, ?, ?)',
    ),
    // (hash) — the credential resolves its own owner; callers cannot select one.
    token: db.prepare<[hash: string], OAuthTokenRow>(
      `SELECT t.kind, t.used, t.expires_at AS token_expires_at, t.scopes AS token_scopes,
      g.id, g.user_id, g.client_id, g.resource, g.expires_at, g.revoked, g.scopes
      FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id WHERE t.hash = ?`,
    ),
    useRefresh: db.prepare<[hash: string]>('UPDATE oauth_tokens SET used = 1 WHERE hash = ?'),
    revokeGrant: db.prepare<[clientId: string, grantId: string]>(
      'UPDATE oauth_grants SET revoked = 1 WHERE client_id = ? AND id = ?',
    ),
    cleanRequests: db.prepare<[now: number]>('DELETE FROM oauth_requests WHERE expires_at <= ?'),
    // Removing an expired grant also removes its token history.
    cleanGrants: db.prepare<[now: number]>('DELETE FROM oauth_grants WHERE expires_at <= ?'),
    // Retain used refresh tokens until grant expiry to detect replay.
    cleanAccess: db.prepare<[now: number]>("DELETE FROM oauth_tokens WHERE kind = 'access' AND expires_at <= ?"),
  },
  sessions: {
    // (token_hash, user_id, created_at, last_used_at, expires_at)
    insert: db.prepare<SessionInsertBindings>(
      'INSERT INTO sessions (token_hash, user_id, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    ),
    // (token_hash) — the presented credential resolves its own owner.
    selectByHash: db.prepare<[tokenHash: string], SessionRow>(
      'SELECT user_id, expires_at FROM sessions WHERE token_hash = ?',
    ),
    // (last_used_at, expires_at, token_hash)
    slide: db.prepare<[lastUsedAt: number, expiresAt: number, tokenHash: string]>(
      'UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE token_hash = ?',
    ),
    // (token_hash)
    delete: db.prepare<[tokenHash: string]>('DELETE FROM sessions WHERE token_hash = ?'),
  },

  users: {
    // (user_id) — account validation does not depend on goal history.
    exists: db.prepare<[userId: number], { id: number }>('SELECT id FROM users WHERE id = ?'),
    // (user_id)
    notice: db.prepare<[userId: number], { mcp_notice_version: number | null }>(
      'SELECT mcp_notice_version FROM users WHERE id = ?',
    ),
    // (user_id, version) — a stale dismissal cannot clear a newer reminder.
    dismissNotice: db.prepare<[userId: number, version: number]>(
      'UPDATE users SET mcp_notice_version = NULL WHERE id = ? AND mcp_notice_version = ?',
    ),
    selectEmailById: db.prepare<[userId: number], { email: string }>('SELECT email FROM users WHERE id = ?'),
    upsert: db.prepare<[email: string, createdAt: number]>(`
      INSERT INTO users (email, goal_kcal, goal_protein, goal_carbs, goal_fat, created_at)
      VALUES (?, 2400, 180, 240, 80, ?)
      ON CONFLICT(email) DO NOTHING
    `),
    selectByEmail: db.prepare<[email: string], UserRow>(`
      SELECT id, email, goal_kcal, goal_protein, goal_carbs, goal_fat
      FROM users WHERE email = ?
    `),
    selectGoalsById: db.prepare<[userId: number], GoalsRow>(`
      SELECT goal_kcal, goal_protein, goal_carbs, goal_fat
      FROM users WHERE id = ?
    `),
  },

  goalHistory: {
    // (user_id)
    all: db.prepare<[userId: number], GoalHistoryRow>(`SELECT effective_date, kcal, protein, carbs, fat, updated_at
      FROM goal_history WHERE user_id = ? ORDER BY effective_date ASC`),
    // (user_id)
    latest: db.prepare<[userId: number], GoalHistoryRow>(`SELECT effective_date, kcal, protein, carbs, fat, updated_at
      FROM goal_history WHERE user_id = ? ORDER BY effective_date DESC LIMIT 1`),
    // (user_id, effective_date, kcal, protein, carbs, fat, updated_at)
    upsert: db.prepare<GoalHistoryUpsertBindings>(`INSERT INTO goal_history
      (user_id, effective_date, kcal, protein, carbs, fat, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, effective_date) DO UPDATE SET
        kcal = excluded.kcal, protein = excluded.protein, carbs = excluded.carbs,
        fat = excluded.fat, updated_at = excluded.updated_at`),
  },

  mcpReceipts: {
    // (user_id, idempotency_key)
    select: db.prepare<[userId: number, idempotencyKey: string], McpCreationReceiptRow>(
      `SELECT tool_name, request_hash, result_json, applied_at, schema_version
      FROM mcp_creation_receipts WHERE user_id = ? AND idempotency_key = ?`,
    ),
    // (user_id, idempotency_key, tool_name, request_hash, result_json, applied_at, schema_version)
    insert: db.prepare<McpCreationReceiptInsertBindings>(`INSERT INTO mcp_creation_receipts
      (user_id, idempotency_key, tool_name, request_hash, result_json, applied_at, schema_version)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
  },

  products: {
    // (user_id, folded_terms_json, limit, offset). Empty terms browse.
    // Every term must match name or brand. instr() keeps %, _, and backslashes
    // literal; coalescing a missing brand keeps a missing term from matching.
    pageByName: db.prepare<[userId: number, termsJson: string, limit: number, offset: number], ProductRow>(`
      SELECT ${PRODUCT_COLS}
      FROM products
      WHERE created_by = ?
        AND is_temp = 0
        AND NOT EXISTS (
          SELECT 1 FROM json_each(?) term
          WHERE instr(kcal_search_text(name), term.value) = 0
            AND instr(kcal_search_text(COALESCE(brand, '')), term.value) = 0
        )
      ORDER BY kcal_search_text(name) ASC, id ASC
      LIMIT ? OFFSET ?
    `),
    // (user_id, user_id, folded_terms_json, limit, offset).
    // Recency means the creation time of the last surviving log, not its date.
    pageByRecent: db.prepare<[entryUserId: number, productUserId: number, termsJson: string, limit: number, offset: number], ProductRow>(`
      SELECT ${PRODUCT_COLS_P}
      FROM products p
      INNER JOIN (
        SELECT product_id, MAX(created_at) AS last_used
        FROM entries WHERE user_id = ? GROUP BY product_id
      ) r ON r.product_id = p.id
      WHERE p.created_by = ? AND p.is_temp = 0
        AND NOT EXISTS (
          SELECT 1 FROM json_each(?) term
          WHERE instr(kcal_search_text(p.name), term.value) = 0
            AND instr(kcal_search_text(COALESCE(p.brand, '')), term.value) = 0
        )
      ORDER BY r.last_used DESC, p.id DESC
      LIMIT ? OFFSET ?
    `),
    // (folded_terms_json, user_id, user_id, user_id)
    //   - user_id #1: candidate filter (own OR has barcode)
    //   - user_id #2: ranking (own copy wins each barcode partition)
    //   - user_id #3: is_mine flag in the projection
    // Separate barcode and private-ID dimensions cannot collide with a real
    // barcode such as "self-40". Only the caller's private rows are candidates.
    // Outer ORDER BY sorts the user's own rows first (is_mine DESC), then
    // alphabetic — referenced by alias, no extra binding required.
    search: db.prepare<[termsJson: string, candidateUserId: number, rankUserId: number, projectionUserId: number], ProductSearchRow>(`
      WITH candidates AS (
        SELECT id, name, brand, unit, barcode,
               kcal_per100, protein_per100, carbs_per100, fat_per100,
               high_quality_protein, is_temp, created_by, created_at
        FROM products
        WHERE is_temp = 0
          AND NOT EXISTS (
            SELECT 1 FROM json_each(?) term
            WHERE instr(kcal_search_text(name), term.value) = 0
              AND instr(kcal_search_text(COALESCE(brand, '')), term.value) = 0
          )
          AND (created_by = ? OR barcode IS NOT NULL)
      ),
      ranked AS (
        SELECT *,
          ROW_NUMBER() OVER (
            PARTITION BY barcode, CASE WHEN barcode IS NULL THEN id END
            ORDER BY
              CASE WHEN created_by = ? THEN 0 ELSE 1 END,
              created_at DESC, id DESC
          ) AS rn
        FROM candidates
      )
      SELECT id, name, brand, unit, barcode,
             kcal_per100, protein_per100, carbs_per100, fat_per100, high_quality_protein, is_temp,
             (created_by = ?) AS is_mine
      FROM ranked
      WHERE rn = 1
      ORDER BY is_mine DESC, kcal_search_text(name) ASC, id ASC
      LIMIT 50
    `),
    // (user_id)
    all: db.prepare<[userId: number], ProductRow>(`
      SELECT ${PRODUCT_COLS}
      FROM products
      WHERE created_by = ? AND is_temp = 0
      ORDER BY kcal_search_text(name) ASC, id ASC
    `),
    // (user_id, barcode)
    byBarcode: db.prepare<[userId: number, barcode: string], ProductRow>(`
      SELECT ${PRODUCT_COLS}
      FROM products
      WHERE created_by = ? AND barcode = ? AND is_temp = 0
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `),
    // (barcode) — cross-user template lookup; most recent non-temp wins.
    byBarcodeAnyUser: db.prepare<[barcode: string], ProductRow>(`
      SELECT ${PRODUCT_COLS}
      FROM products
      WHERE barcode = ? AND is_temp = 0
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `),
    // (id) — fetch a source row for the adopt endpoint, regardless of owner.
    byIdAnyUser: db.prepare<[id: number], ProductRowWithOwner>(`
      SELECT ${PRODUCT_COLS}, created_by
      FROM products
      WHERE id = ?
    `),
    // (name, brand, unit, barcode, kcal, protein, carbs, fat, high_quality_protein, is_temp, user_id, created_at)
    insert: db.prepare<ProductInsertBindings>(`
      INSERT INTO products (name, brand, unit, barcode, kcal_per100, protein_per100, carbs_per100, fat_per100,
        high_quality_protein, is_temp, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    // (user_id, id)
    selectById: db.prepare<[userId: number, id: number], ProductRow>(`
      SELECT ${PRODUCT_COLS}
      FROM products
      WHERE created_by = ? AND id = ?
    `),
    // (name, brand, unit, barcode, kcal, protein, carbs, fat, high_quality_protein, user_id, id)
    update: db.prepare<ProductUpdateBindings>(`
      UPDATE products
      SET name = ?, brand = ?, unit = ?, barcode = ?,
          kcal_per100 = ?, protein_per100 = ?, carbs_per100 = ?, fat_per100 = ?, high_quality_protein = ?
      WHERE created_by = ? AND id = ?
    `),
    // (user_id, id) — lightweight ownership existence check.
    ownedByUser: db.prepare<[userId: number, id: number], { hit: number }>(
      'SELECT 1 AS hit FROM products WHERE created_by = ? AND id = ?',
    ),
    // (user_id, id) — user-scoped destructive. Paired with entries.deleteForProduct
    // inside a transaction because entries.product_id has ON DELETE RESTRICT.
    delete: db.prepare<[userId: number, id: number]>(
      'DELETE FROM products WHERE created_by = ? AND id = ?',
    ),
  },

  entryGroups: {
    // (user_id, local_date, name, created_at)
    insert: db.prepare<[userId: number, localDate: string, name: string, createdAt: number]>(`
      INSERT INTO entry_groups (user_id, local_date, name, created_at)
      VALUES (?, ?, ?, ?)
    `),
    // (user_id, id)
    selectById: db.prepare<[userId: number, groupId: number], EntryGroupRow>(`
      SELECT id, user_id, local_date, name, created_at
      FROM entry_groups
      WHERE user_id = ? AND id = ?
    `),
    // (name, user_id, id)
    updateName: db.prepare<[name: string, userId: number, groupId: number]>(
      'UPDATE entry_groups SET name = ? WHERE user_id = ? AND id = ?',
    ),
    // (user_id, id)
    delete: db.prepare<[userId: number, groupId: number]>(
      'DELETE FROM entry_groups WHERE user_id = ? AND id = ?',
    ),
    // (user_id, user_id) — remove empty/singleton groups after product deletion.
    deleteTooSmallForUser: db.prepare<[groupUserId: number, entryUserId: number]>(`
      DELETE FROM entry_groups
      WHERE user_id = ?
        AND (
          SELECT COUNT(*)
          FROM entries e
          WHERE e.user_id = ? AND e.group_id = entry_groups.id
        ) < 2
    `),
  },

  entries: {
    // (user_id, local_date)
    selectForDay: db.prepare<[userId: number, localDate: string], EntryJoinRow>(`
      SELECT ${ENTRY_WITH_PRODUCT_COLS}
      ${ENTRY_JOIN_FROM}
      WHERE e.user_id = ? AND e.local_date = ?
      ORDER BY e.id ASC
    `),
    // (user_id, start_date, end_date) — inclusive, in day and entry-ID order.
    selectForRange: db.prepare<[userId: number, startDate: string, endDate: string], EntryJoinRow>(`
      SELECT ${ENTRY_WITH_PRODUCT_COLS}
      ${ENTRY_JOIN_FROM}
      WHERE e.user_id = ? AND e.local_date BETWEEN ? AND ?
      ORDER BY e.local_date ASC, e.id ASC
    `),
    // (user_id, group_id) — group mutation results keep the same insertion order
    // as day reads, independent of the order used to select the children.
    selectForGroup: db.prepare<[userId: number, groupId: number], EntryJoinRow>(`
      SELECT ${ENTRY_WITH_PRODUCT_COLS}
      ${ENTRY_JOIN_FROM}
      WHERE e.user_id = ? AND e.group_id = ?
      ORDER BY e.id ASC
    `),
    // (user_id, start_date, end_date)
    weekSum: db.prepare<[userId: number, startDate: string, endDate: string], WeekSumRow>(`
      SELECT
        e.local_date                              AS date,
        SUM(e.amount * p.kcal_per100    / 100.0)   AS kcal,
        SUM(e.amount * p.protein_per100 / 100.0)   AS protein,
        SUM(e.amount * p.carbs_per100   / 100.0)   AS carbs,
        SUM(e.amount * p.fat_per100     / 100.0)   AS fat
      ${ENTRY_JOIN_FROM}
      WHERE e.user_id = ?
        AND e.local_date >= ?
        AND e.local_date <= ?
      GROUP BY e.local_date
    `),
    // (user_id, id)
    selectById: db.prepare<[userId: number, entryId: number], EntryJoinRow>(`
      SELECT ${ENTRY_WITH_PRODUCT_COLS}
      ${ENTRY_JOIN_FROM}
      WHERE e.user_id = ? AND e.id = ?
    `),
    // (user_id, id) — lightweight row used by transactional group membership
    // validation and delete cleanup.
    selectMembershipById: db.prepare<[userId: number, entryId: number], EntryMembershipRow>(`
      SELECT id, local_date, group_id
      FROM entries
      WHERE user_id = ? AND id = ?
    `),
    // (user_id, product_id, amount, local_date, local_time, created_at)
    insert: db.prepare<EntryInsertBindings>(`
      INSERT INTO entries (user_id, product_id, amount, local_date, local_time, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `),
    // (product_id_or_null, amount_or_null, local_time_or_null, tagged_or_null, user_id, id)
    // Null bindings preserve omitted fields, including legacy stored values.
    update: db.prepare<EntryUpdateBindings>(`
      UPDATE entries
      SET product_id = COALESCE(?, product_id), amount = COALESCE(?, amount),
          local_time = COALESCE(?, local_time), tagged = COALESCE(?, tagged)
      WHERE user_id = ? AND id = ?
    `),
    // (group_id, user_id, id) — creation-only assignment; the NULL guard
    // prevents concurrent regrouping from silently stealing an entry.
    assignGroup: db.prepare<[groupId: number, userId: number, entryId: number]>(
      'UPDATE entries SET group_id = ? WHERE user_id = ? AND id = ? AND group_id IS NULL',
    ),
    // (tagged, user_id, group_id)
    updateTaggedForGroup: db.prepare<[tagged: number, userId: number, groupId: number]>(
      'UPDATE entries SET tagged = ? WHERE user_id = ? AND group_id = ?',
    ),
    // (user_id, group_id)
    countForGroup: db.prepare<[userId: number, groupId: number], { count: number }>(`
      SELECT COUNT(*) AS count
      FROM entries
      WHERE user_id = ? AND group_id = ?
    `),
    // (user_id, id)
    delete: db.prepare<[userId: number, entryId: number]>(
      'DELETE FROM entries WHERE user_id = ? AND id = ?',
    ),
    // (user_id, group_id) — delete children only after verifying group ownership
    // in the same transaction; library products remain untouched.
    deleteForGroup: db.prepare<[userId: number, groupId: number]>(
      'DELETE FROM entries WHERE user_id = ? AND group_id = ?',
    ),
    // (user_id, product_id) — prunes every row referencing a to-be-deleted
    // product for this user. Runs before products.delete inside a transaction.
    deleteForProduct: db.prepare<[userId: number, productId: number]>(
      'DELETE FROM entries WHERE user_id = ? AND product_id = ?',
    ),
    // (user_id, product_id) — one row per distinct amount, ordered by most
    // recent use of each. DISTINCT + ORDER BY over a non-projected column is
    // implementation-defined in SQLite and yielded first-use ordering.
    recentAmounts: db.prepare<[userId: number, productId: number], { amount: number }>(`
      SELECT amount
      FROM entries
      WHERE user_id = ? AND product_id = ?
      GROUP BY amount
      ORDER BY MAX(created_at) DESC
      LIMIT 5
    `),
  },

  weights: {
    // (user_id, start_date, end_date) — all summary points, inclusive, oldest first.
    summaryRange: db.prepare<[userId: number, startDate: string, endDate: string], WeightSummaryPoint>(`
      SELECT local_date, weight_kg
      FROM weights
      WHERE user_id = ? AND local_date >= ? AND local_date <= ?
      ORDER BY local_date ASC
    `),
    // (user_id, start_date, end_date, limit, offset) — inclusive, newest first.
    inRange: db.prepare<[userId: number, startDate: string, endDate: string, limit: number, offset: number], WeightRow>(`
      SELECT id, local_date, weight_kg, note, peed, pooped
      FROM weights
      WHERE user_id = ? AND local_date >= ? AND local_date <= ?
      ORDER BY local_date DESC
      LIMIT ? OFFSET ?
    `),
    // (user_id)
    all: db.prepare<[userId: number], WeightRow>(`
      SELECT id, local_date, weight_kg, note, peed, pooped
      FROM weights
      WHERE user_id = ?
      ORDER BY local_date DESC
    `),
    // (user_id, id)
    selectById: db.prepare<[userId: number, weightId: number], WeightRow>(`
      SELECT id, local_date, weight_kg, note, peed, pooped
      FROM weights
      WHERE user_id = ? AND id = ?
    `),
    // (user_id, local_date, weight_kg, note, peed, pooped, created_at)
    insert: db.prepare<WeightInsertBindings>(`
      INSERT INTO weights (user_id, local_date, weight_kg, note, peed, pooped, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `),
    // (local_date, weight_kg, note, peed_or_null, pooped_or_null, user_id, id)
    // Null flag bindings preserve the stored value for older clients.
    update: db.prepare<WeightUpdateBindings>(`
      UPDATE weights
      SET local_date = ?, weight_kg = ?, note = ?,
          peed = COALESCE(?, peed), pooped = COALESCE(?, pooped)
      WHERE user_id = ? AND id = ?
    `),
    // (user_id, id)
    delete: db.prepare<[userId: number, weightId: number]>(
      'DELETE FROM weights WHERE user_id = ? AND id = ?',
    ),
  },
} as const;
