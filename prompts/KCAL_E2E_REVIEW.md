# Review the kcal Playwright suite

Each invocation either builds the review plan or handles **one spec**. Check
reachable behaviors and failure cases. Add missing tests, strengthen weak
assertions, and keep the journey catalog in sync with executable test titles.
Preserve existing coverage when it already proves the intended behavior.

## Scope

Read `AGENTS.md`, especially the testing guidelines and applicable invariants.
You may edit only the selected `tests/e2e/*.spec.ts` file, typed scenario
modules that belong to it in `tests/e2e/fixtures/`, `tests/JOURNEYS.md`, and
the review state below. You may create a planned spec. Leave application code,
shared helpers, authentication setup, database reset, subprocess infrastructure,
and configuration unchanged. Record issues with these under `MISSING`.

The launcher resumes from three files in `/tmp/kcal-e2e-review/`.

- `manifest.txt` lists existing and planned spec paths, one distinct
  absolute path per line directly under this checkout's `tests/e2e/`.
- `current.txt` holds the zero-based decimal index of the next spec to
  handle, without leading zeroes. The manifest length means complete.
- `log.txt` is the append-only review record.

## Initialize when the manifest is absent

1. Read the application under `src/`, `server/` and `shared/`, including MCP
   tools and migrations. Compare `tests/JOURNEYS.md` and every existing spec
   with the behaviors users can reach. Check validation boundaries, error
   responses, gesture thresholds, overlapping requests and user isolation.
2. List every `*.spec.ts` under `tests/e2e/`. Plan a new spec for each
   uncovered feature area that lacks a natural home. Use lowercase names with
   hyphens between words, such as `tests/e2e/entry-edit-v5.spec.ts`. Extend an
   existing spec during its own review when the journeys belong together.
3. Write the sorted, combined list of absolute paths to `manifest.txt`. Write
   `0` to `current.txt` and start `log.txt` with
   `--- e2e review started <date> — <N total = E existing + P planned> ---`.
4. If the catalog is missing, create it with the heading `# User journeys`
   and explain how stable title prefixes connect tests to the catalog.
5. Print `INIT complete: <E> existing + <P> planned = <N> specs in manifest`
   and the planned paths. Stop here. The next invocation reviews the first spec.

## Review or create one spec

The shell runner handles completion when the index reaches the manifest
length. In that case leave all state untouched. Otherwise read line
`index + 1` from the manifest. Check whether the file exists now. Print
`=== [<index+1>/<total>] <Reviewing|Creating>: <relative path> ===`.

1. Read the selected spec if it exists. Read relevant sources, the current
   journey catalog, `tests/e2e/helpers.ts` and one or two nearby specs. Use
   `entry.spec.ts` for the food picker and logging flow, `sheet.spec.ts` for
   gestures and `auth.spec.ts` for sign-in. Follow local style.
2. Identify what users should be able to do. Resolve expected behavior from
   explicit repository invariants first, followed by catalog descriptions,
   test titles and clear user-facing expectations. Reading an implementation
   reveals possible paths. Derive expected results independently.
3. List the journeys the spec covers and verify any claimed coverage in other
   specs. Include successful, negative and boundary cases for a new feature.
   Add a test wherever a reachable behavior or failure lacks an assertion.
   Avoid tests that duplicate implementation details.
4. Apply the review criteria below to every test. Remove a redundant or
   assertion-free test only after checking that no meaningful coverage would
   disappear. Record any removal. For shared infrastructure gaps, log what
   is needed, where, and why the spec alone cannot cover the behavior.
5. Update the catalog, run the checks below and record the result. Advance
   the index once. Stop before starting a second spec.

### Journey IDs

- Every executable `test()` and `setup()` title starts with a prefix and
  summary such as `[J-023] long-press enters selection mode`. A
  `test.describe()` heading cannot supply the prefix. Include parameterized
  titles in the review. Report any setup issues without editing setup files.
- Keep existing IDs stable. Related tests may share one ID. Give unrelated
  behaviors separate IDs. For a new flow, choose the next ID above the highest
  in both the catalog and the suite, padded to at least three digits.
- Group catalog entries by feature. Write one `- J-### · description` line
  per ID. Match the description to the behavior asserted. Remove a catalog
  entry only when no executable test still uses it. Keep uncovered gaps in
  the review log.

### Review criteria

- **Can the test catch a real mistake?** Identify a specific plausible bug
  before adding an assertion. Consider an inverted condition, an off-by-one
  limit or an incorrect combination of conditions. Verify values, counts,
  calculations and side effects precisely. For nutrition, derive the expected
  value from `amount × per100 / 100`. A visible element alone rarely proves a
  calculation.
- **Check rejected actions.** Verify both the response and the absence of the
  prohibited effect. Examples include the fifth failed login (J-004), a
  product above 2,000 kcal (J-011), a goal clamped to zero (J-020), dragging
  from an input (J-039), and pressing Enter in search (J-045).
- **Check behavior across boundaries.** Examples include product edits
  changing earlier totals (J-013), independent goal controls (J-019/J-020),
  a discrepancy over 50 kcal (J-021), long-press selection (J-023), sequential
  barcode adoption (J-035) and privacy for products without barcodes (J-036)
  and temporary products even with a barcode (J-365).
- **Use real interactions.** Use `tap()` for touch-oriented Sheet flows.
  Preserve deliberate mouse and keyboard tests. Check the Sheet dismissal
  threshold of 80 px (J-037–J-039) and WeekStrip axis lock and commit
  thresholds of 8 px and 50 px (J-040–J-042).
- **Use stable selectors.** Prefer accessible roles, labels and placeholders.
  Set `exact: true` for aria-label lookups. Scope ambiguous locators to the
  active `.sheet`, `.food-row` or `.entry-group`. Avoid generated CSS classes,
  positional selectors and incidental layout. Find Settings spinbuttons by
  their labels.
- **Wait for the event that matters.** Wait for the response, animation
  completion, visible heading, element removal or final count. Control
  deferred responses, time and camera fixtures where the scenario needs them.
  Never introduce `waitForTimeout` or arbitrary sleeps.
- **Reuse helpers.** Use `seedProductAndLog`, `fillNutField`, `longPress`,
  `settledSheetTop` and `tapBackdrop` from `tests/e2e/helpers.ts`. Reuse
  `tests/e2e/auth-helpers.ts` for sign-in and stored tokens and
  `tests/e2e/mcp-helpers.ts` for explicitly scoped MCP fixtures. Flag patterns
  repeated across three or more specs for a separate helper review.
- **Isolate data.** Give persisted products unique names prefixed with
  `E2E ` and use unique barcodes. For pristine accounts, sign-out or absolute
  totals, start with `test.use({ storageState: { cookies: [], origins: [] } })`
  and use `signInFresh`. Preserve shared-account lifetimes where required.
  Use `withTestDb` from `tests/e2e/test-db.ts` for synchronous work against
  the suite database.
- **Preserve integration coverage.** Playwright runs a production build with
  `APP_ENV=test` and `TEST_MODE=true`. Login helpers use the test-only
  `GET /auth/test/last-code/:email`. Keep real SDK integration and controlled
  transports for failure paths. Prevent unintended external requests. Use
  `tests/e2e/server-fixture.ts` for bounded isolated server programs with
  temporary databases. Keep assertions in typed fixture modules and preserve
  asynchronous fixture lifetimes.

## Verify and record the result

Run `npm run check:journeys` after changing tests or the catalog. It compares
the catalog with titles discovered by Playwright and requires at least one
case per ID without a static skip or fixme. It cannot detect runtime skips.
Run `npx playwright test <spec-file>` only for the spec under review.
Run commands serially. Each test invocation builds the frontend and starts
a fresh Express process on `127.0.0.1:3001` after resetting the shared test
database.

Investigate failures. Keep a test that correctly demonstrates a product bug.
Record the violated journey or invariant and the conflicting source location
as `file:line`. Never weaken an assertion to match a bug. For a broken test,
try up to three times to fix the test itself. If it still fails, undo only
your unsuccessful edits to an existing spec. For a new spec, keep the file,
identify the broken case and finish the other cases. Reconcile catalog entries
with the remaining titles.

Append a line to `log.txt` in this exact format, including the spaced dashes.

```text
[<index+1>/<total>] <path> — <status> — <one-line summary>
```

Choose the status that best describes the outcome. Include unresolved
failures, gaps and affected journey IDs in the summary.

| Status | Meaning |
| --- | --- |
| PASS | Verified complete coverage in an existing spec with no changes needed. |
| FIXED | Strengthened assertions, fixed tests or corrected catalog entries and title prefixes. |
| ADDED | Added previously uncovered journeys to an existing spec. |
| CREATED | Wrote a new spec. Include every new journey ID. |
| REMOVED | Removed a redundant test. Explain what still covers the behavior. |
| MISSING | A gap needs unavailable infrastructure or a separate infrastructure change. |
| BUG_FOUND | A correct test exposes an application defect. Include evidence. |
| BROKEN_TEST | A test still needs repair after three attempts. |

Increment `current.txt` by one after recording the result. Print a brief
summary of what changed, the journey IDs and verification outcome. Leave the
detailed record in `log.txt`.
