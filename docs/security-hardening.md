# Security hardening

The public-release hardening preserves normal app behavior, existing food and
goal data, and REST/MCP ownership and receipt boundaries. These are application
controls; a successful local suite does not verify the live hosting settings.

## Dependency and request boundaries

`package-lock.json` is part of the release. Use `npm ci` for repeatable local
installs and `npm ci --include=dev` for the existing production build/start
workflow. `tsx` and the build tools are still required. In `package.json`,
`allowScripts` sets install-script permission to `false` for `better-sqlite3`
and `true` for `esbuild`. Both entries are version-specific.
Revisit those decisions and the resolved metadata when updating either package.

| Input | Limit |
| --- | --- |
| Login JSON | 4 KiB |
| OAuth JSON/form body | 16 KiB |
| Ordinary application/MCP JSON | 64 KiB |
| Raw and normalized login email | 254 UTF-8 bytes |
| Raw product search in the app and REST | 512 UTF-16 code units |
| Raw MCP product search | 512 Unicode code points |
| New entry-group membership | 1,000 entries |
| MCP tool argument members/elements | 2,048 |

Request parsers reject compressed bodies instead of inflating them. Email
validation bounds the raw string before normalization or regex evaluation and
also checks normalized bytes. Its accepted-address syntax is otherwise
unchanged. Search length is checked before trimming or tokenization. The UI's
native length bound and programmatic-input guard match REST. The MCP search
schema counts Unicode code points, so an emoji outside the Basic Multilingual
Plane counts as one there and two in the app.

Group limits apply to creation only. Existing larger groups remain readable,
renamable, taggable, ungroupable and deletable. Incoming replay requests must
also satisfy the new request limits, but stored receipts and historical
compatibility snapshots are not rewritten.

The MCP element budget is configured on the SDK server, ahead of tool-schema
validation; a Zod collection maximum alone is not a validation-work budget.
Express owns the HTTP body bound because it passes an already-parsed body into
the MCP transport. The SDK's resource check supplements, rather than replaces,
the existing provider check. Disabling OAuth/MCP by leaving PUBLIC_ORIGIN blank
continues to work.

## Login accounting and account creation

The two login POST endpoints reserve source quota once, before body parsing.
Malformed input, an account-level rejection and failed delivery all spend that
source reservation; reservations are never refunded. Only Express's proxy-resolved
`req.ip` is used and validated before canonicalization, with IPv4-mapped addresses
canonicalized and IPv6 addresses
grouped by /56. Missing or invalid addresses share an `unknown` bucket. Trusted
proxy configuration is therefore part of deployment security.

| Budget | Limit |
| --- | --- |
| Code issuance per source | 30/hour |
| Verification per source | 100/15 minutes |
| Code issuance per email | 30-second cooldown and 5/hour |
| Verification per email | 20/15 minutes |
| Incorrect attempts per issued code | 5 |

Verification spends email quota only when an active, unexpired code exists.
The account reservation, timing-safe comparison and single-use consumption run
synchronously. Resending never resets the account's verification budget. This
prevents guesses before issuance from exhausting that email's verification
allowance; contention over active codes or email issuance remains a limitation
of the existing protocol, not a guarantee this implementation can provide.

Requesting a code does not create a permanent account. Successful verification
consumes the code, then creates/selects the user and creates the session in one
database transaction, returning the same projected user and current goals.
Database failure rolls back those writes without reviving the consumed code.
Existing account IDs, default goals and goal history remain intact.

Delivery runs outside database transactions. A failed delivery invalidates only
that exact issuance, even if a later issuance has identical six-digit contents.
It cannot restore an older code, remove a newer one or refund quota. Login codes
and budgets remain process-local; multiple instances require shared state or
affinity as a separately reviewed deployment change.

## Browser containment and session credentials

`CSP_MODE` accepts `off`, `report-only` or `enforce`. Unset/blank selects `off` in
development and `enforce` elsewhere; production rejects explicit `off` before
database initialization. Stage the same policy in report-only mode before
enforcement. Its script hash is computed from the complete, untrimmed inline
theme bootstrap in the built HTML. The process retains that HTML buffer and
policy together for direct index paths, encoded aliases and SPA fallbacks.
Do not replace a running release's assets in place.

The policy retains Google font origins and the existing first-paint theme
bootstrap. It permits same-origin app resources, data images and blob media,
denies inline style attributes, objects, framing and external form submission,
and adds neither unsafe-inline/eval nor COOP/COEP. Dynamic Preact CSSOM styles
remain part of the existing UI. Production builds contain no source maps; old
deployed and edge-cached maps need the explicit cleanup in the hosting checklist.

Migration `010_hash_app_sessions.sql` atomically renames `sessions.token` to
`token_hash` and hashes each existing bearer with SHA-256 using a deterministic
SQLite function registered by `server/db.ts`. Schema, values and the migration
marker commit together. Runtime creation, lookup, renewal and logout use the
same hash helper. There is no plaintext fallback or shadow credential table.
Existing browser bearers, ownership, creation/activity timestamps and sliding
expiry remain valid, and a stored digest cannot authenticate as a bearer.

The old application binary cannot use the migrated database. Take a consistent,
protected backup and pair code/database rollback before restoring traffic.
Hashes do not revoke tokens already stolen, and old backups/WAL files can still
contain plaintext credentials. See [deployment and rollback](security-deployment.md).

## Verification

The server defaults to production mode. `APP_ENV=development|test|production`
is explicit in the npm backend launchers and test harness. `TEST_MODE=true`
outside test mode aborts before database initialization; production always
denies `/debug`, including allowlisted callers. Only explicit development mode
can log live sign-in codes at debug level.

Security and privacy headers are installed before login source limits and body
parsers. Credential and private responses, including errors, use `no-store`.
Versioned assets remain immutable. HTML and the service worker revalidate.
The common error handler maps parser failures to fixed `{ "error": "..." }`
responses, including on OAuth and MCP paths. Once requests reach those routes,
their handlers use the applicable HTTP or protocol error formats. For other
Express errors before headers are sent, the error handler returns fixed 4xx
messages or `{ "error": "internal_error" }` for a 500. After headers are sent,
it passes a generic error to Express to close the connection. Request logs use
fixed route families. Error logs use fixed diagnostic categories.

Operational deployment, staged CSP enforcement, transport, backups and rollback
are covered by [the hosting checklist](security-deployment.md). That checklist is
not an instruction to change the live deployment during local implementation.

Security regressions use the existing serial Playwright harness and bounded,
typed child fixtures with disposable databases. Test mode skips email delivery.
Authentication fixtures that exercise email delivery stub the Postmark HTTP
responses and reject other external HTTP requests. Malformed decoder regressions
run against ephemeral loopback processes.
Normal discovery, OAuth, receipts, legacy metadata and stored-group operations
remain covered alongside the added boundaries.
