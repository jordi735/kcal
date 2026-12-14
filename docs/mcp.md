# Connect KCAL to ChatGPT, Claude or Codex

Connecting a chat app to KCAL requires read and write access. The app can view
your food log, saved foods, totals, goals and weigh-ins. It can add, edit and
delete food entries, groups and saved or temporary foods. Changing a food’s
nutrition updates past totals. Deleting a food or group also deletes its linked
entries. You edit goals and weigh-ins in KCAL.

Choose [ChatGPT setup](https://usekcal.com/connect/chatgpt) or
[Claude setup](https://usekcal.com/connect/claude). Both guides are public.
**How to connect KCAL** opens the same steps below the example conversations
on the [homepage](https://usekcal.com/). In Settings, New Product or Add Temp,
choose **Connect ChatGPT or Claude**. Back returns to your draft.

The hosted server address is `https://usekcal.com/mcp`. For another deployment,
use your own `PUBLIC_ORIGIN` followed by `/mcp` in the manual form. When a chat
app starts OAuth, KCAL prompts for an email code if needed. Review the chat
app, account, permissions and return host. Choose **Allow read and write**
to connect or **Deny** to cancel.

**Already connected?** If an older connection can show your totals but cannot
log food, reconnect and approve read and write access. If the client keeps
using the old connection, disconnect it first. Refreshing tool definitions
alone leaves your permissions unchanged.

## Server setup

Set the public origin in the backend's root `.env`, then restart the backend:

```dotenv
PUBLIC_ORIGIN=https://usekcal.com
```

Use your actual deployment origin if different. It must use HTTPS and have no
path. Keep the existing email settings working so users can sign in. An unset
or blank value disables OAuth/MCP; the ordinary KCAL app still works.
`MCP_ADMIN_TOKEN` is no longer used. Existing token-based clients must reconnect.

The reverse proxy must forward the Authorization header and these routes to
Express: `/mcp`, `/authorize`, `/token`, `/register`, `/revoke`, `/oauth`, and
`/.well-known`. Configure `TRUST_PROXY` with the actual trusted proxy addresses
or subnets so rate limiting identifies clients correctly.

For local development, run Vite and Express normally and set
`PUBLIC_ORIGIN=http://localhost:5173`. Connect local clients to
`http://localhost:5173/mcp`. Vite also proxies the OAuth routes. To connect
ChatGPT or Claude through a public URL, use an HTTPS deployment or forwarding
tunnel and set `PUBLIC_ORIGIN` to that public origin.

## ChatGPT

The **Connection guide** in the Home refresh reminder opens the same ChatGPT steps.

1. In a desktop browser, open [ChatGPT Plugins](https://chatgpt.com/plugins).
   Select **+ → Add custom MCP server**.
2. Name it **KCAL**, enter `https://usekcal.com/mcp` and choose **OAuth**.
   Leave the client ID and secret blank and choose dynamic client registration
   (DCR) if prompted. If you see **Scopes**, enter `kcal:read kcal:write`.
3. Review the warning, choose **Create as a plugin** and install KCAL from your
   personal plugins. Sign in to KCAL, review the permissions and choose
   **Allow read and write**.
4. Type `@` in a new conversation and select **KCAL**. Try “Show my KCAL
   totals for today. If my log is empty, ask about my first meal.”

If **Add custom MCP server** is missing, check your account and workspace
permissions. In a managed workspace, check with your administrator. If you
previously entered a single scope, replace it with both scopes from step 2
before reconnecting.

When KCAL updates its tools or instructions, open KCAL in ChatGPT’s **Plugins**,
select **Refresh**, and start a new conversation.

ChatGPT registers its exact callback automatically. KCAL uses the SDK's standard
callback flow and does not advertise the optional issuer-identification extension.
See [OpenAI's connection guide](https://developers.openai.com/api/docs/guides/custom-mcp-server)
for current setup instructions and availability.

## Claude

1. [Set up KCAL in Claude](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=KCAL&connectorUrl=https%3A%2F%2Fusekcal.com%2Fmcp).
   This [install link](https://claude.com/docs/connectors/building/directory-vs-custom#custom-connector-install-link)
   fills in KCAL’s name and server address. Check the details, select **Continue**
   if shown and choose **Add**. Use **OAuth → Automatic registration (DCR)** if asked.
   Some dialogs label those options **Sign in now** and **Register automatically**.
2. Choose **Connect** if shown. Sign in to KCAL, review the permissions and
   choose **Allow read and write**.
3. In a conversation, open **+** and enable KCAL under **Connectors** or
   **Plugins**. Ask for today’s totals.

If the setup form does not open, go to [Claude Connectors](https://claude.ai/customize/connectors),
select **+ Add → Add custom connector** and enter `https://usekcal.com/mcp`.
If your organization manages connectors, use the connector your administrator
added. For a self-hosted server, use a publicly reachable HTTPS endpoint on
port 443. See [Claude’s setup instructions](https://claude.com/docs/connectors/custom/add-unlisted)
for current menus and workspace permissions.

## Codex

```bash
codex mcp add kcal --url https://usekcal.com/mcp
```

If an older `kcal` entry uses `bearer_token_env_var`, remove that entry before
adding the OAuth connection. Sign in, review the permissions in the browser
and choose **Allow read and write**. To specify both scopes for a login, run
`codex mcp login kcal --scopes kcal:read,kcal:write`. If you saved a single
scope in your Codex configuration, update it to include both scopes.
Use `/mcp` in Codex to inspect the connection. See the
[Codex MCP documentation](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

## Try a conversation

Start by asking for today's totals. The chat app can use KCAL's data to
calculate portions, plan meals or draw charts. Ask it to log a meal once
you've checked the portions.

| Ask your chat app | What it uses |
| --- | --- |
| “Plot my weekly weight and average daily calories for the last eight weeks.” | Weigh-ins and food logs. Average intake includes only days with entries. |
| “Adjust my usual shake to fit the macros I have left today.” | Today's goals and totals, plus the ingredients in your library. Supply the recipe if needed. |
| “Leave 900 kcal for pizza tonight and plan breakfast and lunch from my saved foods.” | Your calorie target and library. Ask to log the meals once you've checked the plan. |
| “Log my chicken curry and rice at 12:30 for the next three days. I weighed out 420 g, 385 g and 405 g.” | A saved food and your portions. One message can lead to three separate writes, one per date. |

For packaged food, share the exact brand and variant or a picture of the
label. A chat app with web search can look up the manufacturer's nutrition
per 100 g or 100 ml. Check the match, units and barcode before asking it to
save the food and log a weighed portion. KCAL's `search_products` searches
your library or looks up a barcode in KCAL.

## Tools

| Tool | Arguments | Result |
| --- | --- | --- |
| `get_day` | `date` | Food entries, daily totals, and the goals effective on that date |
| `get_meals` | `start_date`, `end_date` | Food entries, totals, and effective goals for each date in an inclusive range of up to 31 days |
| `get_week` | `date` | Seven Monday–Sunday daily totals and effective goals, plus weekly totals |
| `get_weighins` | Optional `start_date`, `end_date`, `limit`, `offset` | Weight history in kilograms with notes, `peed`, `pooped`, and `next_offset` |
| `get_summary` | `start_date`, `end_date` | Period totals, averages on logged days, counts of dates with and without entries, goal periods and comparisons, and weight change for up to 366 days |
| `search_products` | Optional `query`, `sort`, `limit`, `offset`; alternatively `barcode` alone | Paginated saved foods, or an exact barcode match / safe shared template |

The account comes from the OAuth token. Tools do not accept a user ID, list other
accounts, or execute arbitrary SQL. Responses include the connected account's ID.
New connections get these six read tools and the ten [write tools](#write-tools).
Older read-only tokens can still use the six read tools until they expire or
are revoked.
MCP initialization returns instructions for the connected scope. `tools/list`
returns the available tool descriptions and schemas, including field
descriptions. SDK clients receive new initialization instructions on reconnect.
All tools declare an output schema. Successful results carry equivalent
structured JSON and text. A failed read returns a tool error.

Dates are local calendar dates in `YYYY-MM-DD` format. A `get_week` date selects
the Monday–Sunday week that contains it.

`get_day` returns a flat list of food entries in entry-ID order. Each entry
includes its local time, amount in the product's `g` or `ml` unit, product
details, calories and macros, and a group reference when grouped. Sort by
`local_time` for time-of-day order. Entry nutrition uses the current product
values and scales each calorie or macro value as `amount * per100 / 100`.
Daily totals count each entry once, including group members. Keep the
unrounded values when combining entries and round only for display.

Use `get_meals` to inspect food recorded across several days. Both dates are
required, and the range includes both dates. Its response contains `user_id`,
`start_date`, `end_date`, and `days` keyed by `YYYY-MM-DD`, oldest first. Each
day has `entries` in the same shape as `get_day`, `totals`, and nullable
`daily_goals`. Named groups stay attached to their entries. Request longer
periods in separate ranges.

In both tools, a date without food entries returns `entries: []` and zero
totals. An entry can also contribute zero calories. Each date includes its
effective goals when known.

`get_weighins` returns weigh-ins newest first by local date, with weight in
kilograms and any note. `peed` is whether the user peed before this weigh-in,
and `pooped` is whether the user pooped before this weigh-in. Both are booleans.
Supply either or both inclusive date bounds to filter the results. Pages
default to 100 records and allow 1–500. Start at offset 0 and use each non-null
`next_offset` with the same date filters to continue. Changes to live data can
shift page boundaries.

Use `get_summary` for questions such as “How did my last month look?” Both dates
are required and inclusive, with at most 366 days. The response includes:

- `user_id`, `start_date`, and `end_date` for the connected account and period.
- `days_total`, `days_logged`, and `days_without_entries`. A logged day has at
  least one entry, including days with zero logged calories.
- `totals` and `average_on_logged_days`. Averages divide the period totals by
  `days_logged`. With no logged days, totals are zero and averages are `null`.
- `goal_periods`: contiguous inclusive `{ start_date, end_date, daily_goals }`
  ranges. Unknown historical targets are represented by `daily_goals: null`.
- `goal_comparison`: `days_compared`, `logged_totals`, and `goal_totals`, using
  only dates with both a food entry and known goals. Both totals cover exactly
  the same dates and are `null` when none qualify.
- `weight`: `weighin_count`, `first`, `last`, and `change_kg`. Endpoints contain
  `local_date` and `weight_kg` for the earliest/latest measurements inside the
  range. Change is latest minus earliest, rounded to one decimal. With no
  measurements, endpoints and change are `null`; with one, both endpoints
  describe that measurement and change is `null`. No outside-range baseline or
  interpolation is used. Impossible stored dates are excluded from summaries.

Use `search_products` to browse a library, find a usual food, or look up a barcode.
Every result has `{ user_id, products, template, next_offset }`:

- Omit `query` to browse. Supply nonblank `query` of at most 512 Unicode code
  points before trimming for literal name and brand matching.
  Every distinct whitespace-separated word must occur in either the name or brand,
  in any order. For example, `Fage yoghurt` finds `Greek yoghurt` by `Fage`.
  There is no fuzzy matching, relevance ranking, alias or serving-size system.
  Surrounding whitespace is trimmed. Matching shares the app's Unicode lowercase
  and NFC normalization, preserves accents, and treats `%`, `_`, and backslashes
  literally rather than as wildcard syntax.
- `sort` defaults to `name`; `recent` includes only saved foods with surviving
  food logs, ordered by the most recent log's creation timestamp, not its local
  date. A query can narrow either ordering. Name and recency ties use product IDs.
- Library pagination defaults to `limit: 50`, `offset: 0`; limit allows 1–100.
  Follow `next_offset` until `null`. Pages are live: intervening changes can shift
  offsets. Unlogged saved foods appear in normal browsing/search; temporary foods
  and other accounts' products do not. `template` is always `null` in this mode.
- Alternatively, supply `barcode` as the only argument. Keep leading zeros.
  After trimming surrounding whitespace, the string must contain 1–64 Unicode
  code points.
  Lookup prefers the newest owned saved copy, then the newest saved shared
  template. Creation-time ties use the newest product ID. An owned match appears
  as one `products` item; a shared match appears as `template` with no source ID,
  ownership, or temporary flag. No match means `products: []`, `template: null`.
  Barcode results always have `next_offset: null` and never create/adopt a food.

Nutrition is per 100 of the product's `g` or `ml` unit. To save a shared
template, pass its product fields to `create_product`, then use the returned
owned product ID to log a portion. Carry over the template's
`high_quality_protein` flag unless the user chooses another value.

Products and shared barcode templates return a `high_quality_protein` boolean.
For the high-quality protein subtotal, sum `macros.protein` from `get_day` or
`get_meals` entries whose `product.high_quality_protein` is `true`.
`totals.protein` includes all logged protein.

In the app, the product form's **High-quality protein** checkbox sets this flag.
The Home protein toggle switches between total and high-quality protein using
the same protein goal effective for the selected date.

### Dated goals in the app and MCP

`daily_goals` applies to the requested local date. The resolver uses the most
recent goal-history record on or before that date, and returns `null` before
the first known record. `get_week.days[date]` contains `{ totals, daily_goals }`.
Current targets are never projected backward into historical MCP responses.

The app uses the same sparse history for day progress and week indicators.
Settings edits apply to the user's current local day: the browser supplies its
IANA timezone and the server derives the date from its clock. Repeated changes
on one date overwrite that date's record; unchanged saves do not add rows.
Changing goals affects the whole effective day. The current release does not
offer backdating, future scheduling, or MCP goal writes. A save whose local date
precedes the newest history record is rejected rather than rewriting history.

Migration does not invent historical goals. Existing user values remain editable
defaults until the authenticated app initializes a dated baseline. Initialization
is an idempotent POST that uses the current local date; MCP and ordinary GETs
never initialize history. Earlier dates remain unknown. App settings snapshots
contain the editable goals, `goal_history`, and `mcp_notice_version`; old clients
that save without `time_zone` receive `app_refresh_required`.

## Write tools

These tools require a token with both `kcal:read` and `kcal:write`. KCAL checks
write permission before each mutation, including retries of earlier creates.

| Tool | Arguments | Result (in addition to `user_id`) |
| --- | --- | --- |
| `create_entries` | `idempotency_key`, `entries`, `local_date`, `local_time`; optional `group_name` | New `entries`, nullable `group`, their `totals`, and `receipt` |
| `update_entry` | `entry_id`; at least one of `amount`, `product_id`, `local_time` | Updated `entry` |
| `delete_entry` | `entry_id` | `ok: true`, `entry_id`, nullable `dissolved_group_id` |
| `create_product` | `idempotency_key`, `name`, `unit`, complete `per100`, optional nullable `brand` and `barcode`, optional `high_quality_protein` | Saved `product` and `receipt` |
| `update_product` | `product_id` and changes to `name`, `brand`, `unit`, `barcode`, `high_quality_protein`, or individual `per100` values | Updated `product` |
| `delete_product` | `product_id` | `ok: true`, `product_id`, `deleted_entry_count` |
| `create_entry_group` | `idempotency_key`, `name`, `entry_ids` | `group`, grouped `entries`, and `receipt` |
| `update_entry_group` | `group_id`, `name` | Renamed `group`, `entries` |
| `ungroup_entries` | `group_id` | `ok: true`, `group_id`, ungrouped `entries` |
| `delete_entry_group` | `group_id` | `ok: true`, `group_id`, `deleted_entry_ids` |

Use saved foods by default. Find a saved food with `search_products`, or use
`create_product` to add a reusable food to the library. To log it, pass its ID
to `create_entries`. Choose TEMP only when the user explicitly asks for a one-off
food or asks to keep it out of the library. A failed library search is never a
reason to use TEMP. All referenced IDs must belong to the connected account.
In `get_day` and `get_meals`, use the entry's top-level `id` for `entry_id`, its
`product.id` for `product_id`, and its `group.id` for `group_id`.

`high_quality_protein` accepts `true` or `false` and defaults to `false` on
creation. For a new food, use the user's choice if supplied. For a shared barcode
template, carry over its value if the user leaves the choice open. Otherwise,
clear sources like plain yogurt, milk, eggs, or tuna can use `true`. Change an
existing product's flag only at the user's request. An update that omits the flag
preserves its value. A changed flag applies to every entry referencing the
product, including past dates.

`create_entries` accepts 1–50 items at one explicit local date and time. Each
item supplies an `amount` and exactly one food source.

- `product_id` references an owned saved food.
- `temp_product` defines a fresh one-off food with `name`, `unit` (`g` or `ml`),
  complete `per100` nutrition, optional nullable `brand` and `barcode`, and
  optional `high_quality_protein`.
  As with `create_product`, omitted brand and barcode default to `null` and
  product names and brands use the app's normalization. Nutrition limits match.
  The returned entry contains the new product with `is_temp: true`. TEMP foods
  stay out of library search, recents and barcode lookup, even with a barcode.
  An existing TEMP product ID cannot be reused for a new entry.

This item logs 80 g of a one-off food.

```json
{
  "amount": 80,
  "temp_product": {
    "name": "Homemade flatbread",
    "unit": "g",
    "per100": { "kcal": 245, "protein": 8, "carbs": 42, "fat": 5 }
  }
}
```

Saved and TEMP foods can appear in the same batch. Each item creates an entry
in input order. Repeated saved IDs create separate entries, and each inline
definition creates a distinct TEMP product. Optional `group_name` groups all
new entries and requires at least two items. TEMP products, entries, optional
grouping and the receipt commit together after output validation. A failed
batch leaves no partial food or log. The totals cover only the new entries.
TEMP entries support the same reads, corrections, grouping and deletion as
other entries. Barcoded saved products may appear in the app's shared catalog.
Saved products without a barcode are private.

Entry creation requires a valid local calendar date (`YYYY-MM-DD`), a local
time in 24-hour `HH:MM` format, and a finite `amount` in the product's unit
(`g` or `ml`). Amounts range from **1** to `Number.MAX_SAFE_INTEGER`
(9,007,199,254,740,991), keeping nutrition arithmetic within finite bounds.
Decimals such as `1.5` are allowed. The same minimum applies to amount edits in
REST and MCP. Existing smaller entries are not rewritten and can still be read,
grouped, or deleted without changing their amount. Their checkmarks remain editable
through the app and REST without changing their amount.

`update_entry` requires `entry_id` and at least one replacement: `amount`,
`product_id`, or `local_time`. Omitted fields are preserved. Replacement foods
must be owned saved foods; changing from a g product to an ml product, or vice
versa, also requires an explicit amount. No unit conversion is inferred.
Corrections preserve entry ID, date, creation timestamp, checkmark and group.
Time-only changes do not affect totals. Invalid changes roll back together.
Unsupported fields such as `tagged`, `local_date`, and `group_id` are rejected.
The app offers the same corrections through Edit entry, with Change food and a
time input; editing the library product is a separate action. Product edits
preserve omitted fields and macros exactly, including legacy metadata; explicit
`null` clears brand or barcode. Supplied names and brands use idempotent Unicode
normalization. A name must be nonblank. Names allow up to 200 UTF-16 code
units and brands up to 120, both before and after normalization. Barcodes
allow up to 64 UTF-16 code units before trimming. Blank brands and barcodes
become `null`. Empty updates are rejected. Per 100 g or ml, kcal must be between
0 and 2000 and each macro between 0 and 200 g. Creation requires all four values.

**Product nutrition edits change historical totals. Deleting a product permanently
deletes every food log referencing it across all dates.** A product unit edit
applies the new unit to existing entry amounts while keeping their numeric values.
Entry deletion preserves the product. Either kind of deletion dissolves groups
below two remaining members while preserving surviving entries. Product
deletion leaves independent copies and their entries in place.

### Combined items

A group combines 2–1,000 distinct, caller-owned, ungrouped entries from one valid
local calendar date. The group takes its date from the entries. KCAL keeps the
name's case, trims surrounding whitespace, and replaces every run of internal
whitespace with one space. The resulting name must be 1–64 UTF-16 code units.
Entries may reference saved or temporary foods.

`update_entry_group` changes only the name. Use `update_entry` to correct an
individual child's amount, food, or clock time. Each child keeps its own time:
250 ml of milk in the morning and 250 ml in the evening can stay grouped as
"Two glasses of milk". Groups cannot be nested or silently regrouped,
and their membership, date, portions, and nutrition cannot be edited as group fields.
Totals always derive from the children.

**Ungroup preserves all food logs. Delete group deletes all of its food logs.**
`ungroup_entries` preserves each child's amount, date, time, and nutrition,
so totals stay unchanged. `delete_entry_group` preserves library products and
unrelated logs. Both remove the group metadata. Create and rename results
contain `group: { id, name, local_date }` and real children in entry-ID order;
ungroup returns those children with `group: null`. Day responses remain flat.

### Retry-safe creation

Every create tool requires an `idempotency_key` of 1–128 ASCII letters, digits,
periods, underscores, colons, or hyphens. A fresh UUID is recommended for each new
operation. Retry the same request with the original tool, key, and arguments.
Keys belong to the authenticated account and span all create tools; reusing a
key for a different tool or different normalized arguments returns
`idempotency_key_conflict` without changes. Batch `entries` remain order-sensitive;
existing group membership IDs are sorted before comparison, so reordering the
same `entry_ids` does not create a conflict.

Successful results include `receipt: { idempotency_key, applied_at, replayed }`,
where `applied_at` is the original UTC ISO timestamp. A replay returns the saved
result with `replayed: true`, even after its entities were edited or deleted.
Use read tools for current state; a replay never restores deleted records.
The receipt and business mutation commit atomically, and failed attempts do not
consume keys. Receipts survive restarts and are retained for the account lifetime.
For product creation and inline TEMP definitions, omitted and explicit `false`
are equivalent fingerprint inputs. Snapshots written before the protein flag was
introduced replay their product flags as `false`, preserving stored receipt bytes.
An unreadable saved receipt returns `idempotency_replay_unavailable` without
executing the create again. Logging occurs only after commit; replay is not a new
business mutation. Caller permissions are checked before replay or creation.

Updates and deletes are idempotent in their effects; deleting an already absent ID
returns `not_found`. Controlled write failures return MCP tool errors without
partial mutations. Use the app to change weights or goals and to adopt a shared
product.

### UI rules

MCP follows the app's data and action restrictions, including ownership, editable
fields, normalization, nutrition limits, and deletion consequences. Shared
validation and mutations keep these rules aligned across REST and MCP. MCP may
offer a more convenient interface, but cannot enable an otherwise forbidden
action or stored value. Explicit creation dates/times, partial edits, read
summaries and pagination, and single-call deletion remain available; UI gestures
and confirmation steps are not protocol requirements.

### High-quality protein compatibility

Migration 011 adds `high_quality_protein` to existing products with a value of
`false`. The regular `totals.protein` calculation stays the same.

Refresh the existing KCAL connection in ChatGPT to load the protein flag in the
updated input and output definitions. SDK clients can call `listTools()` again
and replace their cached definitions. Existing OAuth permissions apply.

### Version 5.1.0 compatibility and rollout

Version `5.1.0` adds inline TEMP food definitions to `create_entries`. In
ChatGPT, refresh the existing KCAL connection to reload its tool definitions.
SDK clients can call `listTools()` again and replace their cached definitions.
The refreshed `create_entries` schema lists `temp_product` as an item option.
Existing write-authorized connections already have the required permission.
Saved-food calls and their receipts remain compatible with the new release.

### Version 5.0.0 compatibility and rollout

Version `5.0.0` replaces `grams` with `amount` in entry inputs and outputs,
including nested entries in group and creation results. The numeric value is
unchanged and uses `product.unit` (`g` or `ml`). Old `grams` inputs are rejected;
refresh the connection's tool definitions before using the updated tools.
`update_entry` adds food and clock-time corrections, and searches match words
across name and brand. Tool names, search sorting and response shapes otherwise
remain unchanged.

The app and REST use the same amount naming. Recent portions now use
`GET /entries/recent-amounts?product_id=...` with `{ amounts: number[] }`.
The forward migration renames the stored quantity column without altering values.
New creation receipts use schema version 5. Existing v4 receipts remain stored
unchanged: retry with the same key and equivalent `amount` arguments to receive
the original snapshot with its quantity field renamed. Original timestamps and
macro values remain intact, even after resources are edited or deleted.

Migration 009 seeds reminder version 5 for eligible existing connections,
including users who dismissed version 4. It appears only at the top of the main
app. Dismissal persists across devices, and a stale version-4 dismissal cannot
clear version 5. Deploy app and server together; existing app tabs must reload
to use the new entry contract. Never run an older server against the renamed
database column.

### Earlier v4 changes

Version `4.0.0` requires fresh tool definitions: `create_entries` replaces
`create_entry`; all creates require keys and return receipts; date reads use
nullable effective goals; weekly day values and summary goal fields change;
and `search_products` gains browsing, recents, pagination and barcode mode with
a uniform result shape. There is no legacy `create_entry` alias.

Deploy the app and server together. Server startup applies the forward-only
migration before serving requests; do not run an older server against the upgraded
database. Existing open app tabs must refresh before saving goals because the new
endpoint requires a timezone. Goal history begins when the app initializes it;
the migration does not infer any earlier targets from current settings.

Forward migrations add goal history and durable receipts. They also flag existing
accounts with an unrevoked, unexpired OAuth grant and a usable access or unused
refresh token for an informational reminder to refresh the connection's tools. Dismissal persists
for the account across devices and does not revoke credentials, change scopes,
or gate app/MCP access. New connections are not flagged, and reauthorization
does not automatically dismiss the reminder. Follow the [ChatGPT refresh
steps](#chatgpt) to load updated tool metadata in that client.

Checkmarks remain available in the app and REST. MCP amount edits and group
operations preserve existing checkmarks internally. Checkmarks have been absent
from MCP since v3: `tagged` edits and `set_entry_group_tagged` remain unsupported.
No OAuth scope change is needed, and existing authorized connections remain valid.

## Connection lifecycle

OAuth uses authorization codes with S256 PKCE and the `kcal:read` and `kcal:write` scopes.
Discovery is at `/.well-known/oauth-authorization-server` and
`/.well-known/oauth-protected-resource/mcp`. Clients register explicitly with
`none` or `client_secret_post`; other or omitted authentication methods are
rejected. HTTP Basic client authentication is not supported.

For custom clients, send the full MCP URL as the OAuth `resource` parameter
in both the authorization request and the authorization-code exchange. On
usekcal.com this is `https://usekcal.com/mcp`. A refresh may omit `resource`
or send that same URL. Send MCP requests by HTTP POST to this endpoint.

The initial `401` points clients to the protected resource metadata, which lists
both scopes. [Claude](https://claude.com/docs/connectors/building/authentication#pkce-and-requested-scopes)
and other discovery clients would give a scope hint in that challenge priority
over the metadata. KCAL leaves the hint out.

For dynamic registration and authorization, send `scope=kcal:read kcal:write`
or omit `scope` to request both permissions. KCAL rejects an empty value, a
single scope or any unknown scope with `invalid_client_metadata` at registration
or `invalid_scope` at authorization. Registration alone grants no access. An
existing client ID can request both scopes even if its original registration
listed only one. The user must approve both permissions for a new grant.

On refresh, omit `scope` or send the exact set on the refresh token. A request
to change that set returns `invalid_scope` without consuming a valid unused
refresh token. Older read-only tokens keep their permissions, including tokens
previously narrowed from a grant that allowed writes. Reconnecting with fresh
consent creates separate credentials and leaves earlier tokens unchanged.

Client registrations persist in SQLite. Connection requests expire after ten
minutes and authorization codes after five minutes. Exchanging a code starts
a 90-day grant. An access token lasts up to one hour, capped by the remaining
grant lifetime. Refresh tokens rotate without extending that deadline.
Reconnect when the grant expires.
Reuse of a consumed refresh token revokes that connection. The client can revoke
access or refresh tokens through `/revoke`, invalidating the whole connection.
Remove/disconnect KCAL in the client; there is no KCAL connection-management screen.
Clients that only discard credentials instead of calling `/revoke` leave the
server grant valid until it expires.

App sessions and connector tokens are separate. Signing out of KCAL does not
revoke connectors. OAuth codes and access/refresh tokens are stored as hashes;
the SDK stores confidential-client registration secrets in the protected SQLite
client metadata. Credentials are never returned by MCP tools. Browser Origin
headers are rejected at `/mcp`; browser login and consent use the OAuth routes.

### Retiring read-only connections

Deploy the app and server together. Clients with pending read-only requests or
unused read-only codes must restart authorization. A stale consent form submitting
`allow: "read"` receives HTTP 400. Existing grants keep their original deadlines.
This change needs no schema migration, tool version change or refresh reminder.

Once every server has stopped issuing read-only grants and narrowing tokens,
allow up to 90 days for older connections to expire. Use this read-only SQLite
query to check whether compatibility can end sooner. It includes tokens narrowed
from full grants and ignores expired, revoked or spent credentials. It counts
all resources in this database, so credentials for a previous origin can delay
retirement.

```sql
WITH active_read AS (
  SELECT g.id, g.user_id, g.scopes AS original_scopes,
         CASE WHEN t.kind = 'refresh' THEN g.expires_at
              ELSE min(t.expires_at, g.expires_at) END AS horizon_ms
  FROM oauth_grants AS g
  JOIN oauth_tokens AS t ON t.grant_id = g.id
  WHERE g.revoked = 0
    AND g.expires_at > CAST(strftime('%s', 'now') AS INTEGER) * 1000
    AND t.expires_at > CAST(strftime('%s', 'now') AS INTEGER) * 1000
    AND t.scopes = 'kcal:read'
    AND (t.kind = 'access' OR (t.kind = 'refresh' AND t.used = 0))
)
SELECT count(DISTINCT user_id) AS accounts,
       count(DISTINCT id) AS live_grants,
       count(DISTINCT CASE WHEN original_scopes = 'kcal:read kcal:write'
                           THEN id END) AS narrowed_grants,
       strftime('%Y-%m-%dT%H:%M:%fZ', max(horizon_ms) / 1000.0, 'unixepoch') AS latest_possible_utc
FROM active_read;
```

`latest_possible_utc` uses the full grant deadline for an unused refresh token
and the earlier of the token and grant deadlines for an access token. Counts may
lag expiry by less than one second. Recheck after a rollback and before removing
compatibility.
When `live_grants` reaches zero, the server can require both scopes for
access and refresh. Continue rejecting any credential with insufficient
permissions and keep the read tools' `readOnlyHint` annotations.
