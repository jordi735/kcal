# Security deployment checklist

This is an operator checklist for usekcal.com. Repository implementation and
local validation do not confirm that these production settings are applied.
The application remains a single Express process behind the configured proxy.

## Prepare a reproducible release

1. Record the deployed commit, Node version, npm version and resolved dependency
   inventory without printing environment variables or secrets. Use a supported
   patched Node 24 release and matching Node 24 types.
2. Build a separate immutable release directory from the reviewed commit. Run
   `npm ci --include=dev`, the checks and the production build there. Development
   dependencies are required by the current build/start workflow, including
   `tsx`. Include all of `dist/assets/` and `dist/licenses/` in the release.
   The barcode reader loads its own hashed JavaScript file on the first scan.
   The [landing page](landing-media.md) loads the selected demo video on demand.
3. Verify the locked runtime contains patched body-parser/proxy-addr and the
   reviewed SDK/Zod versions. Retain the lockfile and validation record with the
   release. Keep the running process's `dist` unchanged so its CSP hash matches
   the exact HTML it serves.
4. Provision the protected root `.env` file required by the launcher in the
   release directory. Set `DATABASE_PATH` to the existing persistent database
   outside versioned release directories. The development example uses a
   relative path that could create a new empty database after a release switch.
5. Validate `APP_ENV=production`, `TEST_MODE=false`, the intended logging level,
   `PUBLIC_ORIGIN=https://usekcal.com` and the exact `TRUST_PROXY` chain. Do not
   copy test fixture environments into production. The production launcher
   selects production mode; the raw debug route is disabled there.

## Database transition and rollback

Check which migrations the target database has already applied. Migration 010
changes stored application-session credentials to hashes. Unexpired sessions
keep their browser bearers and stored timestamps. Migration 011 adds the
`high_quality_protein` flag to products. Existing products default to false.
Restarting clears pending sign-in codes and the in-memory login rate-limit
counters.

1. Drain traffic and stop the old application before applying pending
   migrations. Do not run old and new binaries concurrently against the database.
2. Verify that the backup and the new process target the same existing database.
   Take and verify a consistent SQLite backup, including the effects of its WAL
   through SQLite's supported backup mechanism. Record the matching old release.
   Protect the backup: it contains private data and may contain raw credentials.
3. Run `npm run server:start` in the built release directory to apply pending
   forward-only migrations and start Express. Then perform
   local readiness checks and an authorized existing-session smoke check before
   restoring public traffic. Confirm authentication, normal logging, themes,
   the first scanner load and OAuth connection behavior.
4. If validation fails before traffic resumes, stop the new process and restore
   the matching database backup and old release together. Never point the old
   binary at the migrated database. Once new writes are accepted, use a forward
   repair or a separately reviewed recovery procedure; restoring an old backup
   would discard those writes.

Hashing is not credential revocation or forensic erasure. Old backups, WAL files
and previously copied tokens can remain sensitive; apply the normal protected
backup-retention policy. Do not delete or rewrite historical food/goal data.

## Cloudflare and origin transport

- Set minimum visitor TLS to **1.2** and retain TLS 1.3. Verify both usekcal.com
  and www.usekcal.com using clients capable of explicitly testing old versions.
  A local client's refusal to attempt TLS 1.0 is not evidence of edge rejection.
- Retain HTTP-to-HTTPS and www-to-apex redirects.
- Use validated encryption to the origin (Full strict or the equivalent verified
  tunnel arrangement). Inspect the origin certificate and renewal path; a valid
  visitor certificate does not verify this separate connection.
- Restrict direct-origin access to the intended proxy/tunnel path. Inspect
  firewall rules, listening interfaces and administrative access separately.
  Do not treat Cloudflare edge IPs as discovered origin addresses.
- When nginx runs on the same host, set `BIND_HOST=127.0.0.1` and use a matching
  `proxy_pass http://127.0.0.1:<PORT>` upstream. The optional setting accepts an
  IPv4 or IPv6 address; unset or blank preserves Node's default listening
  interfaces. Restart the application after changing it, then verify its socket
  is loopback-only and nginx can still reach it. This isolates the application
  port; nginx's public origin access still needs its own restrictions.
- Verify every trusted hop overwrites or appends forwarding information as
  intended. Set `TRUST_PROXY` to actual trusted addresses/subnets, not arbitrary
  clients. Verify canonical visitor IPv4/IPv6 identities reach Express. Do not
  use malformed mapped IPv6 CIDRs or assume the string `"1"` means one hop.

## HSTS, CSP and caching

1. Introduce HSTS on HTTPS responses with `max-age=300`, without
   `includeSubDomains` or `preload`. Verify redirects and HTTPS-only navigation
   across intended hosts. Increase to 86400 after those checks, observe a full
   day, then increase to 31536000 if HTTPS and renewal remain healthy. This
   checklist does not schedule or perform those changes automatically.
2. Exercise the candidate with `CSP_MODE=report-only`, preserving the exact
   built-script hash. Check the signed-out landing page, including its
   example chats, demo playback and connection FAQ. Inspect browser violations
   through login, all themes, settings/subviews, forms, scanner states, OAuth
   consent/callback and installed PWA reload. Resolve unintended violations
   before setting `CSP_MODE=enforce`. Verify the enforced header on the public
   document and SPA fallbacks.
   Do not solve violations by adding unsafe-inline or unsafe-eval.
3. Ensure edge rules bypass caching for authentication, private REST responses,
   OAuth and MCP, including errors. Preserve immutable versioned-asset caching;
   HTML must revalidate and the service worker must use no-cache. Verify the
   public headers, since an edge rule previously changed the worker's lifetime.
4. Deploy a clean map-free asset directory. Remove old deployed source maps and
   purge known cached map URLs. This cannot retract maps previously downloaded.

## Operations and email

- Verify the process runs with a restricted user, private database/backup file
  permissions, protected secrets and patched OS/runtime packages. Inspect
  restart behavior, memory/disk limits and monitoring for restarts, 5xx/429s,
  email failures, database growth and abnormal traffic.
- Test backup restoration in a disposable environment and record ownership of
  incident response, log retention and secret rotation. Do not publish database
  contents or production configuration values in validation artifacts.
- Inspect real outbound Postmark headers using an authorized test mailbox.
  Confirm aligned DKIM/SPF and all legitimate senders before changing DMARC.
  Move from monitoring to quarantine, review delivery reports, and enforce
  reject only after legitimate traffic remains aligned. The current SPF record
  alone does not establish whether Postmark DKIM alignment is working.

## Explicit remaining limits

The email-and-code protocol still permits contention around active codes and
email issuance. Session lifetimes remain sliding, and logout revokes only the
presented session. Session/connector management UI, absolute expiry, a challenge
protocol redesign, account quotas/pagination, self-hosting the remaining
tracker fonts and a new public security contact are separate follow-ups.
No hosting change is implied by a passing local test suite.
