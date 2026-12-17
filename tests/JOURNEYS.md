# User journeys

This catalog lists the user flows covered by the Playwright E2E suite under
`tests/e2e/`. Each bullet records one flow with at least one passing assertion.
The `[J-###]` prefix on each discovered title links it to this catalog. Search
by the bare ID, for example `rg -nF J-019 tests/e2e/`, to find the test or
parameterized case. IDs are stable. Assign the next unused `J-###` to a new
flow and record uncovered gaps under `MISSING` in
`/tmp/kcal-e2e-review/log.txt`. The command in [Verification](#verification)
matches catalog IDs with discovered test titles.

# 1. Authentication & sessions

- J-558 · Get started and Sign in share one form and keep an unfinished code visible after rotating to landscape
- J-559 · Signed-out visitors can explore weighed meal prep, a shake tailored to remaining macros, weight and calorie trends, pizza night, product lookup and connection details on a narrow phone
- J-560 · The app demo plays in view on desktop, respects reduced motion and manual pause, and fits the mobile viewport
- J-561 · Visitors can switch between logging food, checking combined macros and grouping foods in the app demo
- J-562 · FAQ answers describe what the chat app can change, expand and collapse smoothly, and hide collapsed controls from keyboard navigation
- J-563 · Reduced motion shows the full chat and FAQ immediately and cancels an answer transition already in progress
- J-564 · Navigating directly to the FAQ skips loading the demo as it scrolls past
- J-565 · Changing examples during a chat transition resizes the card from its current height
- J-570 · Visitors try the recorded Greek yogurt example, edit a portion, exit and restart on a narrow phone
- J-627 · Demo search lists the most recently logged match first without making account requests
- J-571 · Demo goals, weights and protein display reset on reload while an explicitly chosen theme stays on this device
- J-572 · Create account resumes an unfinished sign-in without bringing demo foods into the real account
- J-573 · Signing in from another tab discards the demo and any open draft even when logout precedes notification
- J-574 · Demo visitors can expand Breakfast, group lunch separately, browse earlier meals and log a new food without API calls
- J-575 · A short landscape phone can reach the demo log, Add Food and the sign-in form after rotation
- J-576 · Demo product edits update linked meals while changing one logged food leaves the other days intact
- J-577 · A visitor with browser storage blocked can try a portion edit and exit the demo
- J-578 · Keyboard visitors retain focus on invalid portions, dismiss drafts and return to the same demo food
- J-579 · Tabbing through the calendar only reaches days in the visible week and named week controls
- J-580 · Deleting the only selected demo product leaves the other foods editable
- J-581 · Sign-in in another tab keeps an open demo guide visible and leaves a dismissed one closed
- J-582 · Quick portions and stepper buttons preserve decimal amounts on a phone
- J-583 · Resuming a demo preserves local edits without changing saved browser preferences
- J-584 · Typing as recent portions arrive keeps the input, preview, steppers and saved log in sync
- J-585 · Food and weight subviews keep keyboard focus inside the sheet and restore it on dismissal
- J-586 · A touch hold selects a food once across native context menus and release, while a swipe scrolls
- J-587 · Short phones show the full prompt for an empty day and log the first food on that date

- J-001 · Sign in via emailed 6-digit code
- J-002 · Sign out clears the server session and returns to the landing page with sign-in available
- J-003 · Wrong code shows error and keeps user on the code step
- J-004 · Five wrong codes lock the input and reset to the email step
- J-005 · After a resend, the previous digits are rejected and the distinct replacement signs the user in
- J-006 · Unknown email reaches the code screen (no enumeration leak)
- J-007 · Malformed email disables the "Send sign-in code" button
- J-052 · Code auto-submits at exactly 6 digits, never at 5 (boundary)
- J-053 · Code input strips non-digits before counting to 6
- J-054 · `/auth/request-code` normalizes email to lowercase (mixed-case requests share one account)
- J-055 · `/auth/verify-code` rejects malformed code body with 400 `invalid_or_expired_code`
- J-056 · `authMiddleware` returns 401 `unauthorized` on missing / empty / invalid / wrong-scheme bearer
- J-097 · A 401 for the active session signs the user out and returns to the landing page
- J-098 · 401 auto-logout clears both `kcal_session_token` AND `kcal_user` from localStorage
- J-099 · After requesting a code, the resend button shows "Resend in {n}s" and is disabled
- J-100 · Resend during cooldown is a no-op: forced click does not POST `/auth/request-code`
- J-101 · "Use a different email" returns to the email step and preserves the typed email value
- J-588 · Sending or resending locks sign-in fields until delivery finishes. Failure keeps the address editable for retry
- J-589 · Resend and retry countdowns use elapsed time after suspension
- J-592 · Stale account actions and login requests cannot use or replace a new session, even across queued storage events
- J-595 · A full local cache leaves no partial sign-in and cannot turn a committed goal save into a failed write
- J-102 · `POST /auth/logout` without a bearer returns 401 `unauthorized`
- J-103 · Manual sign-out clears `kcal_user` from localStorage (complement to J-002's server-side proof)
- J-254 · Login email renders HTML/text with the configured expiry, sends through Postmark, and propagates API and network failures using a local transport stub

# 2. Empty states

- J-008 · Home for a brand-new user shows "No food logged" and renders zero `.food-row`
- J-009 · AddPicker search with no matches shows the empty-results block; no list headers
- J-075 · Empty home pill shows the "Tap here to log your first item of the day." hint
- J-076 · Tapping the empty-state pill (whole-pill button) opens AddPicker
- J-077 · AddPicker idle on a brand-new user shows "Your library is empty"; no Recent/All headers; Add New / Add Temp remain operable
- J-078 · Empty-day MacroSummary shows the full default kcal goal as remaining + "0 kcal" consumed; "Over budget" never appears at the boundary

# 3. Onboarding & first-run state

- J-104 · Full first-time onboarding flow from signup through theme selection, empty Home, first product and first log (100g of 400 kcal/100g) to updated totals of 2000/400
- J-105 · First log replaces AddPicker `idleEmpty` with the `Recent` section + the just-logged product
- J-106 · `addedProductIds` check icon (CheckIcon) appears next to today-logged products in AddPicker; an unlogged sibling product (same library) does not get the icon
- J-107 · A brand-new user opens Settings and sees migration defaults in all four goal fields (kcal=2400, protein=180, carbs=240, fat=80), with no macro-vs-kcal mismatch banner
- J-108 · First log persists across a hard page reload: row, amount, kcal, and MacroSummary totals all rebuild from `GET /entries` after the cold-cache fetch

# 4. Product creation & editing

- J-010 · Create a new product via AddPicker, save & continue, log to day
- J-011 · Server rejects product with kcal > 2000 cap; form stays open
- J-012 · Product names containing HTML render as literal text (XSS safe)
- J-013 · Editing a product retroactively updates already-logged entries
- J-014 · Add Temp Item flow renders the TMP badge
- J-058 · Product delete: first tap arms (aria-label flips to "Confirm delete", sheet stays open, row not deleted)
- J-059 · Product delete arm state does not persist across close-and-reopen of the edit form
- J-060 · Product delete cascades all entries the user logged for that product (multi-row same-day cascade)
- J-064 · `DELETE /products/:id` with malformed id returns 400 `invalid_id`
- J-065 · `DELETE /products/:id` with unknown id returns 404 `not_found`
- J-066 · Atwater warning appears when kcal disagrees with macros by > 5 % (per-100 form)
- J-067 · Edit-mode `PUT /products/:id` rejects kcal > 2000 cap; form stays open
- J-068 · `PUT /products/:id` with unknown id returns 404 `not_found`
- J-069 · `PUT /products/:id` with malformed id (zero, negative, non-numeric) returns 400 `invalid_id`
- J-074 · Cancelling Edit Product returns to an interactive amount editor without issuing a PUT
- J-086 · NewProductForm Save & Continue is disabled until name and all four macros are filled (and re-disables when any one is cleared)
- J-109 · Unit toggle to "ml" flips the macro-card label to "Per 100ml" and the saved product round-trips through `/products/all` with `unit: "ml"`
- J-110 · The saved brand appears as "Atlas Farms" in FoodRow and "ATLAS FARMS" in AddPicker
- J-111 · `POST /products` rejects out-of-range per-100 macros: kcal cap=2000 / floor=0 and protein/carbs/fat cap=200 / floor=0 each return 400 `invalid_product`
- J-112 · `POST /products` returns 400 `invalid_product` for a whitespace-only name, a name over 200 characters, a brand over 120, a barcode over 64, an unsupported unit, missing `per100`, and missing or non-boolean `is_temp`
- J-155 · `POST /products` accepts kcal exactly 2000 (boundary; positive control for J-011 — pins `<=` vs `<`)
- J-156 · NewProductForm `Save & Continue` stays disabled when the name is whitespace-only (mutation guard for the `.trim()` call in `valid`)
- J-157 · XSS in `brand`: an `<img onerror>` brand string renders as literal text in FoodRow's `· {product.brand}` span (no dialog fires)
- J-158 · NewProductForm barcode field caps user typing at 64 characters via native `maxLength` (mutation guard for the attribute value)

- J-226 · Cancelling barcode scanning returns to a new product with its entire draft intact
- J-227 · Cancelling barcode scanning preserves a temporary product draft and its temporary status
- J-228 · Cancelling barcode scanning preserves an edited product draft and its AmountPicker return destination
- J-234 · Barcode results preserve typed metadata, temporary status and edit context while replacing only the barcode
- J-235 · Scanning keeps raw metadata, protein quality and complete nutrition, omitting incomplete nutrition. Saving trims metadata and locks scanning until the write finishes
- J-256 · Real EAN-13 video decoding returns the exact barcode once and releases the camera before lookup completion
- J-257 · Real UPC-A video decoding preserves its 12 digits, delivers one result, and releases the camera
- J-258 · Cancelling a live barcode camera releases its track; reopening scans on a new stream and preserves the product draft
- J-549 · Cancelling while the decoder loads avoids camera access until the scanner reopens
- J-550 · A failed decoder download explains recovery and preserves the product draft
- J-259 · Denied camera permission shows the scanner error and closes back to Add Food
- J-260 · A missing camera shows the scanner error and closes back to Add Food

# 5. Entry CRUD

- J-015 · Log an entry (pick product, enter amount, save)
- J-016 · Edit entry amount in place
- J-017 · Delete an entry
- J-062 · `DELETE /entries/:id` with malformed id (zero, negative, non-numeric) returns 400 `invalid_id`
- J-063 · `DELETE /entries/:id` with unknown id returns 404 `not_found`
- J-070 · `PATCH /entries/:id` with unknown id returns 404 `not_found`
- J-071 · `PATCH /entries/:id` with malformed id (zero, negative, non-numeric) returns 400 `invalid_id`
- J-072 · `PATCH /entries/:id` with empty body returns 400 `invalid_entry`
- J-073 · `PATCH /entries/:id` with amount ≤ 0 returns 400 `invalid_entry`
- J-079 · `POST /entries` with malformed body (each `isNewEntryBody` branch — bad product_id, amount, date, time) returns 400 `invalid_entry`
- J-080 · `POST /entries` with non-existent `product_id` returns 404 `product_not_found`
- J-081 · `POST /entries` enforces per-user isolation: user B logging against user A's private product returns 404 `product_not_found` and never inserts
- J-082 · `GET /entries` with malformed or missing `date` returns 400 `invalid_date`
- J-083 · `GET /entries/week` with malformed or missing `start` returns 400 `invalid_date`
- J-084 · `GET /entries/recent-amounts` with malformed or missing `product_id` returns 400 `invalid_product_id`
- J-085 · New portions default to the most recently logged amount for that food until the user edits the field
- J-087 · Default amount in add-mode AmountPicker is 100 for a brand-new product, with matching portion nutrition and daily projection
- J-088 · `+` button in AmountPicker bumps amount by +10 and updates portion nutrition and the daily projection
- J-089 · `-` button in AmountPicker decreases amount by 10 and updates portion nutrition and the daily projection
- J-090 · `-` button in AmountPicker clamps amount at 1 (cannot go to 0 or below)
- J-091 · Quick-value pill tap in AmountPicker sets amount and updates portion nutrition and the daily projection
- J-092 · Recent amounts replace the default quick row and update portion nutrition separately from the existing daily total
- J-093 · Add-mode AmountPicker shows the pencil (`Edit product`, escalation to product-edit) but hides the trash (`Delete entry` is edit-only)
- J-094 · Protein/carbs/fat GoalRow projections render with one-decimal formatting (not integer)
- J-557 · A 320px screen shows whole and decimal amounts without clipping the digits, unit or stepper buttons
- J-607 · The log and actions remain reachable in landscape and rotation preserves an amount draft
- J-608 · Large portions and macro targets remain readable on narrow displays. Selecting food with a reminder or very large totals keeps the log and actions reachable
- J-614 · Focusing controls in the product form scrolls the fields while keeping Cancel and Save reachable on a short screen
- J-168 · Future-day entries stay in insertion order: a pre-log remains above next-morning and later additions before and after reload

- J-231 · Serialized entry requests preserve insertion order and totals across reload
- J-232 · Adding before the first day read finishes preserves the week total and withholds partial daily totals
- J-233 · A rejected entry edit leaves client entries and totals unchanged
- J-270 · Portion nutrition and daily totals show fractional ml portions and zero nutrients separately, retaining the last valid preview while the amount is blank
- J-271 · Editing shows the full selected portion's nutrition and replaces the original entry in projected daily totals

# 6. Daily goals & macro auto-compute

- J-018 · Daily kcal goal persists and updates MacroSummary
- J-019 · `+` button increments protein without touching kcal (no cross-derive — Settings protein control)
- J-020 · `-` button clamps a macro at 0
- J-021 · Mismatch banner shows when kcal disagrees with macros by > 50; banner content quotes both derived total and typed kcal
- J-022 · Cancel does not persist Settings changes (kcal nor macros)
- J-134 · `+` button increments carbs without touching kcal
- J-135 · `+` button increments fat without touching kcal
- J-136 · Mismatch banner persists across a macro change; clears only when kcal is realigned
- J-137 · Mismatch banner boundary: gap of 50 stays clean, gap of 51 fires (`> 50`, not `>= 50`)
- J-138 · Kcal `+/-` buttons step by 50 (macros step by 5; mutation guard for the GoalField `step` parameter)
- J-139 · Invalid goal values return 400 with `invalid_goals` and leave the full settings snapshot unchanged
- J-140 · Saving updates all four cached goals and reloading shows the saved values in Settings
- J-141 · Settings shows the current account email
- J-167 · Goals saved on another device appear after reload through authoritative boot revalidation from `GET /settings`

- J-225 · Goal boot revalidation and saves update cached goals without repeating day/week reads
- J-554 · Macro percentages stay nonnegative when two shares round up and all three are zero for an empty split
- J-547 · The daily protein toggle defaults to total protein, persists across reloads, syncs across tabs, and adds checked portions before rounding. Editing the checkbox updates logged portions while total protein and the goal stay the same

# 7. Multi-select & bulk operations

- J-023 · Long-press on a row enters selection mode
- J-024 · Tapping a second row shows combined calories and macros clear of the Group button, including on narrow phones
- J-025 · Tapping an already-selected row deselects it
- J-026 · Clear-selection button exits selection mode
- J-027 · Multi-delete removes all selected rows
- J-028 · Multi-tag flips all to tagged when any row is untagged ("every, not some")
- J-029 · Multi-untag flips all to untagged when every selected row is already tagged
- J-030 · Switching days clears selection even after returning to the original day
- J-610 · Closing the selection bar immediately disables keyboard access to the prior selection
- J-057 · Multi-delete leaves unselected rows untouched (delete 2 of 3, third row survives)
- J-061 · SelectionBar delete button aria-label scales with the count ("Delete 3 selected")
- J-128 · Multi-tag with all rows untagged tags both (degenerate happy-path complement to J-028's mixed-state pin)
- J-129 · Long-press on an already-selected row deselects it (input symmetry — `toggleSelect` runs whether triggered by tap or by `onContextMenu`)
- J-130 · Tapping a checkmark during selection changes the entry’s eaten state and keeps the selection
- J-131 · Long-pressing a checkmark leaves row selection unchanged
- J-132 · Tapping a row in selection mode selects the food and leaves its editor closed
- J-133 · Tagging a mixed selection only sends a PATCH for the untagged entry

# 7a. Named entry groups

- J-169 · Two selected entries become one persistent group with the same background as loose rows; collapsed and expanded groups have one outer divider unless last, an expanded header has one child divider, and folding preserves totals
- J-170 · Group action requires two eligible entries; blank names stay disabled and cancelling the naming Sheet preserves selection
- J-171 · Failed group creation retains the Sheet, typed name, and selection so the request can be retried
- J-599 · A late group creation cannot clear a newer selection
- J-172 · Parent eaten control exposes mixed state and tags/untags every child through one atomic group PATCH
- J-173 · Rename normalizes group whitespace; Ungroup preserves and restores every child entry
- J-174 · Long-pressing a collapsed parent selects its real children and a selection-mode tap deselects them without expanding
- J-175 · Deleting one child from a two-entry group automatically unfolds the remaining child, including after reload
- J-176 · Group creation rejects malformed, duplicate, mixed-date, missing, foreign, and already-grouped memberships without partial writes; group mutations are owner-scoped
- J-177 · Product deletion cleans up a group that would otherwise be left with one child
- J-178 · Enter submits the group-name field and creates the folded parent
- J-179 · Backdrop dismissal creates no group and preserves the underlying entry selection
- J-180 · Editing a grouped child’s amount updates the parent aggregate while retaining persisted membership

# 8. Tagging single entries

- J-031 · Dot toggle flips `aria-pressed` both ways
- J-032 · Tagged state persists across reload (proves the PATCH lands server-side, not just optimistic UI)
- J-033 · Dot `aria-label` flips between "Mark as eaten" and "Mark as not eaten"
- J-149 · `PATCH /entries/:id` rejects non-boolean `tagged` (`'true'` / `1` / `null`) with 400 `invalid_entry`
- J-150 · `PATCH /entries/:id` from another user returns 404 `not_found` and never flips the owner's flag (per-user isolation)
- J-151 · Tagging an entry leaves its contribution to daily calories unchanged (`amount × per100 / 100`)
- J-152 · Tagged flag survives an amount edit (amount-only PATCH must not clear `tagged`)
- J-153 · Two portions of one food can be tagged and untagged independently
- J-154 · Each checkmark toggle sends exactly one PATCH

# 9. Cross-user catalog (barcode adopt)

- J-034 · Barcoded product auto-adopts on tap from global search
- J-035 · A fresh barcode adoption copies the protein classification. Repeated adoption reuses the caller's row and preserves its independent classification
- J-036 · Non-barcoded products never appear in another user's global search
- J-048 · `POST /products/adopt/:id` rejects a non-barcoded source row with 400 `not_adoptable`
- J-049 · `POST /products/adopt/:id` rejects an unknown id with 404 `not_found`
- J-050 · `POST /products/adopt/:id` rejects a malformed id (zero, negative, non-numeric) with 400 `invalid_id`
- J-051 · Self-adopt fast path: caller adopting their own barcoded row returns the same id with status 200, no duplicate insert
- J-593 · A failed adoption readback rolls back the new product and permits a clean retry

# 10. AddPicker search & scope

- J-118 · Clear-X (`aria-label="Clear"`) is hidden when query is empty; tapping it clears the input and restores the idle Recent/All view
- J-119 · Default scope is "My Library" (no `?global=1` on `/products/search`); tapping "Global" re-queries with `?global=1`
- J-120 · "My Library" scope hides barcoded cross-user rows; toggling to "Global" surfaces them
- J-121 · Search section header pluralizes "1 result" / "2 results" based on the result count
- J-122 · Idle list dedup: a logged product appears under "Recent" only, never under "All"
- J-626 · Recent shows up to 30 distinct foods and search ranks the whole library by last use before returning 50 matches
- J-123 · A literal brand match finds a product even when its name does not contain the query
- J-124 · `addedProductIds` CheckIcon also renders next to today-logged products in the search-results section (parity with idle Recent)
- J-125 · `GET /products/search` short-circuits an empty / whitespace-only `q` to `[]`, regardless of the `global` flag
- J-126 · `GET /products/search` `global` flag is strict-equality `'1'`: any other value (`true`, `0`, missing) keeps default My Library scope
- J-127 · `GET /products/search?global=1` blended results sort the caller's own row before another user's (`is_mine DESC`)

# 11. Sheet gestures

- J-037 · Drag sheet down past 80 px dismisses it
- J-038 · Drag sheet down under 80 px snaps back; sheet stays open
- J-039 · Drag starting on an input is ignored; sheet stays open
- J-600 · Cancelled drags and mouse releases outside the Sheet leave it at rest and preserve the draft
- J-046 · Swipe-down on a stacked sheet (NewProductForm over AddPicker) clears the whole stack to none
- J-142 · Backdrop tap dismisses the sheet (`registerClose` is wired to `requestDismiss`, not `requestClose`)
- J-143 · Cancel on New Product returns to Add Food with a tappable backdrop
- J-144 · Backdrop tap on a stacked sheet clears the whole stack to none (`onDismiss` route — counterpart to J-046's drag, ruling out the back-nav outcome)
- J-145 · Drag exactly 80 px dismisses (`>=` boundary; mutation guard for `>` vs `>=`)
- J-146 · Drag exactly 79 px snaps back (symmetric pin for the threshold)
- J-147 · Upward drag is a no-op; sheet stays open and a follow-up downward dismiss still works (gesture state not stranded)
- J-148 · Re-opening a sheet after a dismiss-drag works on the second mount (no stale `exitingRef`; gesture hooks rebind cleanly)

# 12. WeekStrip gestures

- J-040 · Swipe left past 50 px commits to the next week
- J-041 · Swipe shorter than 50 px snaps back to the same week
- J-042 · Next-arrow button advances the week
- J-159 · Swipe right past 50 px commits to the previous week (`dx < 0 ? 1 : -1` direction map)
- J-160 · Prev-arrow button retreats one week (mirror of J-042)
- J-161 · Swipe exactly 50 px commits (`>=` boundary; mutation guard for `>` vs `>=`)
- J-162 · Swipe exactly 49 px snaps back (symmetric pin: J-161 + J-162 bracket the threshold to a single integer)
- J-163 · Vertical drag is a no-op (axis lock to `'y'` on first move; gesture state isn't stranded — a follow-up horizontal swipe still commits)
- J-164 · Tapping a day pill selects that date and applies the `selected` class without shifting `weekStart` (caption stays the same)
- J-601 · A cancelled week swipe or mouse release outside the strip cannot move the week on hover or block another swipe
- J-602 · Viewport settings and week navigation permit pinch zoom
- J-165 · Caption ends with a zero-padded `· W##` (`padStart(2, '0')` shape; positive control across all three `monthLabel` branches)
- J-166 · A second swipe during a paused, active CSS snap animation leaves the original transition intact; only one commit fires and PREV returns to the original caption in one tap

# 13. Keyboard `Enter` semantics

- J-043 · Enter on AmountPicker add-mode input logs the entry
- J-044 · Enter on AmountPicker edit-mode input saves the change
- J-045 · Enter on AddPicker search only blurs (no submit; no implicit create / pick)
- J-095 · Enter on empty AmountPicker input is a no-op (sheet stays open; no entry mutated; input remains alive)
- J-096 · Enter on invalid email is a no-op (still on email step; submit button stays disabled; no `/auth/request-code` request)

# 14. Pending saves and modal dismissal

- J-047 · A delayed product save cannot reopen the amount picker after dismissal
- J-113 · A delayed product save opens the amount picker when the form remains open
- J-114 · A failed product save shows no error after the form was dismissed
- J-115 · A delayed adoption cannot reopen the amount picker after dismissal
- J-116 · A failed adoption shows no error after the picker was dismissed
- J-117 · A failed product save shows an error and keeps the open form available for retry

- J-230 · A replacement error receives its full notification lifetime

# 15. Weight tracking

- J-181 · The bottom-dock Weights button opens an empty, usable weight-history Sheet
- J-182 · Adding a decimal weigh-in defaults to today and Peed only; its checkbox summary and full safe multiline note persist without a time
- J-183 · Future and note-free weigh-ins sort newest-first; Add opens today's existing record and restores its checkbox choices
- J-184 · Editing date, weight, checkbox choices, and note updates one record, reorders history, and persists after reload
- J-185 · One-tap weigh-in deletion removes only the chosen record and persists after reload
- J-186 · Weight form accepts inclusive numeric bounds, rejects excess precision and raw notes over 500 characters, and prevents blank writes; Cancel resets drafts and failed saves retain every field for retry
- J-187 · Weight API accepts inclusive numeric bounds and trimmed notes up to 500 characters, rejects invalid POST/PUT bodies atomically and date collisions, and isolates every user's records
- J-215 · Touch checkboxes toggle independently, persist all four combinations in history and edits, reset for new dates, and discard cancelled edits
- J-216 · Weight API supplies omitted checkbox defaults, preserves omitted flags on edits, and rejects non-boolean values without partial writes
- J-217 · Weight checkbox migration backfills every owner with Peed true and Pooped false, preserves legacy records and notes, and enforces defaults and constraints
- J-551 · A failed weigh-in readback rolls back the insert or edit and allows the requested date to be retried

# 16. MCP and OAuth

- J-188 · Full connections expose all 16 tools. Legacy connections expose only the same six annotated read tools with matching schemas. Weigh-in flags require booleans and user discovery is rejected
- J-189 · Food reads and summaries isolate connected accounts and match app totals across groups, year boundaries, product edits, and date-effective goals
- J-190 · Weigh-in tools match REST checkbox combinations and edits, preserve notes, and support inclusive date filters and newest-first pagination
- J-191 · MCP validates dates and pagination, preserves text-only errors, rejects user selection and arbitrary queries, and never changes stored records
- J-192 · MCP requires OAuth tokens, rejects app sessions and browser origins, and advertises discovery when unauthenticated
- J-193 · Missing or blank public origins disable MCP; unsafe configured origins prevent startup
- J-194 · OAuth discovery and DCR connect public and confidential clients through email login and combined consent, skip the landing page, escape client names, and separate app and connector tokens
- J-195 · Consent binds the browser, protects decisions, lets users retry denial after a temporary failure, and preserves login context after session expiry
- J-196 · OAuth rejects unsafe client metadata, mismatched PKCE, callbacks and resources, and expired or reused codes
- J-623 · Registration and authorization reject empty, single or unknown scopes, accept the pair in any order, and default omission to both with explicit consent
- J-197 · OAuth rotates refresh tokens without changing permissions, revokes replayed grants, enforces client-bound revocation, and rejects expired credentials
- J-198 · OAuth registrations, hashed credentials, and write scopes survive backend restart and allow continued refresh
- J-199 · Meal reads include every date in an inclusive range, preserve empty days, and support single-day, leap-day, and 31-day ranges
- J-200 · Summaries distinguish missing days from zero-calorie logged days, average over logged days, and exclude impossible stored dates
- J-201 · Summaries compare first and last in-range weigh-ins, include measurement dates, and handle empty, single-point, rising, falling, and unchanged weights
- J-202 · Summaries support calendar boundaries and 366-day periods without truncating weight history to a page
- J-203 · MCP product search matches owned saved foods by name and brand, preserves nutrition and units, and excludes temporary and cross-user products
- J-204 · MCP product search defaults to 50 alphabetically ordered results with a continuation offset and supports narrowing the query
- J-205 · MCP advertises saved and one-off entry inputs and protein classification. Legacy read-only tokens cannot write or replay entry and product receipts
- J-206 · MCP product creates and partial edits match REST, preserve omitted protein classification, support explicit true and false, and recalculate logged nutrition
- J-207 · One-item MCP batch creation and entry update/delete match REST, hide and preserve app checkmarks, and preserve or dissolve groups
- J-208 · MCP writes reject foreign and missing products and entries without mutation
- J-209 · MCP write validation rejects malformed and unsupported inputs without mutation
- J-210 · MCP product deletion cascades through owned history and cleans groups while preserving adopted copies
- J-211 · OAuth discovery overrides stale defaults for registration and authorization. Consent discloses both permissions and the effects of changing saved foods
- J-566 · Consent rejects stale non-boolean choices without consuming the request and binds both permissions to the code, grant and tokens
- J-624 · A stale server response, pending read-only request or previously approved read-only code requires a fresh connection after deployment
- J-556 · At 320 × 568, a touch scroll brings both OAuth actions into full view and users can approve combined access or deny it
- J-212 · An older registration prompts for both permissions even when scope is omitted. Its original credentials retain read-only access and their original deadline
- J-213 · Refresh rejects new narrowing and escalation before consumption, preserves previously narrowed tokens on full grants, and revokes mixed-scope grants on replay
- J-625 · Access and refresh fail when a token has more permissions than its grant. The rejected refresh token remains unused
- J-214 · OAuth migration preserves legacy read-only scopes on requests, grants and tokens. Old codes cannot start new grants
- J-218 · MCP group tools declare write schemas and exclude group tagging. Legacy read-only tokens cannot mutate groups or replay creation receipts
- J-219 · MCP group creation, renaming, and ungrouping preserve app checkmarks and totals after UI reload; REST tagging leaves MCP results unchanged
- J-220 · MCP groups reject invalid membership, impossible legacy dates, unsupported edits, and invalid output without partial changes
- J-221 · MCP group operations reject missing and foreign resources and isolate connected accounts
- J-222 · MCP groups support existing temporary children and individual edits, dissolve below two members, and delete whole groups while preserving products
- J-223 · MCP and REST enforce the UI amount minimum and allow fractional amounts above it; legacy reads remain available and REST preserves tag-only edits
- J-224 · MCP blocks temporary-food reuse while preserving UI temporary-food creation and existing temporary log edits and deletion
- J-535 · Mixed MCP meals log distinct temporary foods in order, carry their protein classification, and keep them outside product discovery
- J-536 · Invalid temporary batches, including non-boolean protein classifications, roll back all rows and the same key can log fifty temporary foods
- J-537 · Normalized temporary batches replay original snapshots, including the protein classification. Changed inputs conflict
- J-538 · One-day and 31-day meal ranges each read entries and goal history once and match the individual diary days
- J-539 · Ungrouping small and large groups reads the children once and returns their persisted, ungrouped state
- J-261 · MCP includes breakfast, three wraps, and dinner regardless of app checkmarks and preserves day, week, and summary totals

# 17. Foreground data refresh

- J-236 · Resuming the same app incorporates MCP entry and group changes, product nutrition edits, goals, and totals for previously viewed days
- J-237 · Lifecycle event bursts coalesce; hidden and initial events do not fetch, while later visibility, focus, and restored-page events refresh again
- J-238 · A failed foreground read retains the displayed day, reports one connection error, and recovers fresh data when the app receives an online event
- J-239 · Resuming after midnight refreshes the new today while preserving the selected day and unfinished product fields
- J-611 · Crossing midnight in an active tab refreshes today without changing the selected day or its draft
- J-240 · An open product picker refreshes search results and its library while retaining the query and search scope
- J-241 · An open weight history refreshes external changes while an unfinished edit retains its date, weight, note, and checkboxes
- J-242 · Older foreground day and week responses cannot overwrite a newer refresh
- J-243 · A foreground refresh that includes an entry whose save response is pending never duplicates that entry when the save completes
- J-246 · Foreground goals refresh preserves an unfinished settings draft, and a delayed read cannot revert successfully saved goals or their cached user values
- J-247 · A newer foreground goals read supersedes an older response
- J-248 · A successful local entry write survives older in-flight day and week responses and retries affected reads
- J-249 · Deleting an entry during a refresh cannot resurrect its row or week progress
- J-552 · A group checkmark change overlapping a refresh reconciles only the group's day and preserves totals
- J-553 · Ungrouping during a refresh reconciles only the group's day, preserving individual entries and totals

# 18. ChatGPT and Claude connection guide

- J-262 · Opening and returning from the guide preserves a new product's raw metadata, unit, incomplete nutrition and protein checkbox. Completed values save correctly
- J-263 · Opening and returning from the guide preserves a temporary product's raw metadata, unit, incomplete nutrition and protein checkbox. The saved product remains temporary
- J-264 · Settings goals survive guide navigation, persist on Save and remain unchanged on Cancel
- J-265 · The guide copies the production MCP URL, opens ChatGPT Plugins, help and prefilled Claude setup, and distinguishes refreshing tools from reconnecting for access
- J-266 · Clipboard denial shows a manual-copy fallback and leaves the server URL available
- J-267 · The guide scrolls on mobile, a downward touch while scrolled does not dismiss, and a downward touch at the top closes the whole sheet
- J-268 · Backdrop dismissal closes the guide and its underlying product form together
- J-269 · Keyboard navigation opens the guide, reaches its visible controls, and returns focus to the originating button on desktop
- J-603 · Back from the reminder guide keeps focus inside Settings and Escape returns to the reminder
- J-567 · Visitors can open and share either guide, review the approval step and copy setup details or a first message without moving the button or losing keyboard focus
- J-568 · Signing in through OAuth in another tab preserves the selected guide unless it is closing. Signed-in users can open either guide directly
- J-569 · Both guides fit narrow screens. Desktop transitions respect reduced motion, and keyboard focus skips the guide as soon as it starts closing
- J-604 · The tracker recording pauses in the background and resumes only if the viewer did not pause it
- J-605 · Off-screen recordings defer downloads and a failed recording leaves other choices playable
- J-606 · Opening an inline guide cannot steal focus from a subsequent sign-in action
- J-613 · Sign-in and the interactive demo remain usable while remote font styles stall and after they fail

# 19. MCP v4, product discovery, and dated goals

- J-300 · Historical goals carry forward while unknown days omit targets and progress
- J-301 · An old account's unauthorized response cannot clear a newly signed-in account or restore old rows
- J-302 · A late goal save cannot replace another account's cached user or goals
- J-303 · Tag and amount writes serialize and leave the row and totals consistent
- J-304 · A delayed write reconciles instead of replacing a newer refreshed food row
- J-305 · The ChatGPT reminder dismisses persistently and goal cache updates do not loop reads
- J-306 · Sign-in respects Retry-After and permits retry when the countdown expires
- J-307 · First app open initializes the baseline once and never invents earlier goals
- J-308 · Signing back into the same account drops its old session requests
- J-309 · Queued food writes never start under a replacement session bearer
- J-310 · A delayed product save refreshes data without closing a newer modal
- J-311 · A delayed initialization cannot overwrite a newer settings refresh
- J-312 · A recorded zero target remains a known goal
- J-313 · A committed product save stays successful when its follow-up refresh fails
- J-314 · A settings reconciliation invalidates delayed refreshes so they cannot restore older goals
- J-315 · Settings uses the latest editable defaults while historical day views resolve their own targets
- J-330 · Every MCP create requires a bounded valid operation key and singular logging is removed
- J-331 · Product receipts replay canonical input snapshots after edits and deletion and reject key conflicts
- J-332 · Group receipts normalize names and membership order and replay after ungrouping
- J-333 · Batch logging preserves duplicate input order and group totals and replays the original logs
- J-334 · Invalid batch members and bounds roll back all rows and failed attempts leave keys reusable
- J-335 · Batch output validation rolls back the TEMP product, entries, group, and receipt before an identical retry succeeds
- J-336 · Damaged or unsupported receipts, including malformed protein classifications, fail closed without repeating creation
- J-590 · Batch, day, range, summary, week and editor totals agree on fractional portions at a rounding boundary
- J-591 · Same-time batches suggest the five most recently logged distinct amounts in insertion order, newest first
- J-337 · Concurrent creates share one receipt while another account can reuse the same key
- J-338 · Dated goals and comparisons distinguish unknown history, missing logs, and zero-calorie logs
- J-339 · Accounts without initialized goal history can read and create, and calendar overflow fails cleanly
- J-340 · Receipts survive process restart and success logging follows the outer transaction
- J-360 · MCP browses and paginates the complete owned saved library with stable name ties
- J-361 · App and MCP product searches match literal symbols and Unicode name or brand casing
- J-362 · Recent product pages use log creation time with stable ties and exclude unlogged or temporary foods
- J-363 · Barcode lookup prefers the newest owned saved copy and returns safe shared templates with their protein classification without writing
- J-364 · Global search does not merge private IDs with real barcode strings
- J-365 · Adoption skips owned temporary copies, rejects temporary sources, and preserves exact legacy source values with sequential reuse
- J-366 · Product normalization is stable for Unicode expansions and enforces final stored length
- J-367 · Partial MCP product updates preserve omitted legacy metadata and reject expanded oversized text
- J-368 · Product discovery rejects conflicting barcode modes and invalid pagination
- J-369 · Failed barcode lookup returns to Add Food with an error and permits a new scan
- J-380 · Goal history initializes once from server values and same-day saves replace the full vector
- J-381 · Goal saves reject old clients, invalid timezones and backdating without changing history
- J-382 · Sparse goals resolve unknown periods and civil dates across leap years and DST
- J-383 · The v4 migration flags only usable existing OAuth connections and leaves goal history unknown
- J-384 · Reminder dismissal is account-scoped, version-specific and persistent
- J-385 · Auth limits enforce cooldown and independent email/IP budgets with expiry
- J-386 · REST rejects overflowing amounts and impossible new food and weight dates
- J-387 · Initialization racing a save preserves new goals, ignores client effective dates, and login compatibility reads current history
- J-388 · Goal dates honor timezone boundaries and DST, unchanged saves reuse a single history read, zero goals remain valid, and backward travel is rejected even for unchanged goals

# 20. Verified consistency fixes

- J-400 · Pristine Settings forms follow authoritative refreshes without saving stale goals
- J-401 · Settings waits for its first authoritative snapshot and submits those goals
- J-402 · Editing one goal preserves the entire draft across refresh and both subviews
- J-403 · Home reports unavailable goals, Settings and history offer Retry, and later failures retain editable goals
- J-404 · A delayed committed weight save cannot replace another device's newer weight
- J-405 · Failed weight reconciliation retains newer data and does not invite another write
- J-406 · A delayed weight save cannot update a replacement session's history
- J-407 · Fractional goals show field feedback and never submit
- J-408 · Goal inputs reject oversized values and increment buttons stop at shared bounds
- J-409 · Zero goals save without division errors
- J-410 · Scanner cancellation ignores a pending lookup result throughout the closing fade
- J-412 · Child transitions cannot commit a pending week swipe
- J-413 · Child transitions cannot finish the track's snap-back animation
- J-414 · A cancelled barcode lookup cannot surface its late failure
- J-415 · Camera controls initialized during scanner cancellation stop without decoding
- J-416 · Camera controls initialized after scanner unmount stop without decoding
- J-417 · A committed weight save invalidates still-pending older history reads
- J-418 · Scanner cancellation suppresses a successful owned-food lookup during its fade
- J-420 · Failed initial library requests show Retry instead of an empty library
- J-421 · Search failures preserve query and scope without showing unrelated results
- J-422 · Partial library failures retain usable sections and recover on Retry
- J-423 · Failed foreground searches retain only matching cached results
- J-424 · A button tap shows specific guidance for small or oversized amounts and keeps the input editable
- J-425 · Invalid amounts contribute zero to the preview and cannot submit with Enter. The exact maximum is valid
- J-426 · Portion increments stop at the maximum and blank Enter never logs food
- J-430 · REST, MCP and the UI agree on half-calorie portion arithmetic
- J-431 · Multiple fractional portions are summed before display rounding
- J-432 · Product creation preserves baseline fingerprints and normalized-equivalent retries, including omitted versus false protein classification
- J-433 · Pre-cleanup product receipts replay without recreating deleted foods
- J-434 · MCP discovery matches the baseline tool list, and product and summary schemas match the baseline with current field additions and descriptions
- J-435 · Summary output preserves unknown/zero goals, missing logs, legacy filtering and weights
- J-436 · Old entry receipts retain their original floating-point snapshots after resource deletion
- J-437 · Instrumented MCP summaries read daily aggregates, goal history and weights once each
- J-438 · Product validation preserves separate raw-length and normalized-length diagnostics
- J-555 · Oversized Unicode barcodes fail before storage and the corrected product can reuse the same idempotency key

# 21. MCP v5 amounts, search and entry corrections

- J-440 · V4 receipts replay through the amount rename, and pre-feature v5 product and inline TEMP receipts retain their snapshots after edits, deletion and process restart
- J-450 · App and MCP search require every term across name and brand in any order
- J-451 · Multi-term searches preserve literal punctuation and meaningful Unicode accents
- J-452 · Token search filters before pagination and preserves alphabetical ID ties
- J-453 · App search puts recently logged matches before unlogged foods while MCP retains its name and logged-only recent sorts
- J-454 · Global search ranks owned matches by personal recency, keeps shared results alphabetical and preserves barcode and privacy rules
- J-455 · Add Food finds a product from reordered name and brand terms
- J-460 · Product picker labels liquid nutrition per 100ml
- J-461 · Replacing a grouped food keeps its quantity, identity, time and group while updating totals
- J-462 · Switching quantity units requires a new amount and blocks blank button and Enter submission
- J-463 · Backing out of food selection preserves the quantity and clock-time draft through a refresh
- J-464 · Library-product editing preserves the entry draft on cancel and save
- J-597 · A replacement across units needs an explicit amount, including after a refresh. Edits to the linked product keep the draft, and time-only corrections preserve a newer portion
- J-598 · Escape makes the closing editor immediately unavailable to keyboard submission
- J-465 · A late food-correction response cannot replace a newer foreground snapshot
- J-466 · Temporary entries allow time-only corrections without changing their amount
- J-467 · Failed reconciliation after a committed food correction remains a refresh failure
- J-468 · Time and same-unit food corrections preserve an untouched legacy amount
- J-469 · Amount-only correction preserves an untouched invalid legacy clock time
- J-470 · Dismissing a product form wins over a save completed during its closing fade
- J-548 · An entry correction below 1 stays editable and sends no change until a valid amount is supplied
- J-480 · REST and MCP use amount for g and ml and reject legacy grams inputs
- J-481 · Food and clock corrections preserve grouped entry identity and update all nutrition reads
- J-482 · Cross-unit food replacements require an explicit amount and reject atomically
- J-483 · Invalid or unauthorized entry corrections reject without changing food state
- J-484 · Existing temporary and legacy entries preserve invalid fields unless replaced
- J-485 · Amount migration preserves existing values groups metadata and raw receipt bytes
- J-486 · V5 reminder migration flags only live connections and does not flag later connections
- J-487 · Stale v4 dismissal preserves the v5 reminder and v5 dismissal survives a new session

# 22. Device themes

- J-615 · Without a saved theme, the signed-in tracker requires a choice from the full catalog. Previews show the selected checkmark, reload discards them and Continue saves the choice
- J-616 · Confirming Carbon moves focus to Home in both waiting tabs while previews stay local to the current tab
- J-617 · Keyboard users can see each focused theme on a short screen and through rotation, exit a demo preview or continue to Home and Tab into the week controls
- J-618 · Confirming Carbon on first demo entry saves the default and avoids asking again after sign-in
- J-619 · Session expiry during a preview returns to sign-in without saving the draft theme
- J-620 · Try demo requires a theme before the sample log opens. Exit demo discards previews and preserves the sign-in draft. A confirmed theme skips setup on return
- J-621 · When theme setup spans midnight into a new week, the account and demo open on the new day with sample foods dated to match
- J-622 · Sign-in from another tab discards an unconfirmed demo preview and starts account setup with no theme selected
- J-488 · Theme selection applies immediately without a goals write and survives Settings cancellation, reload, and sign-out
- J-489 · Cross-tab selection updates the active palette and checked option. Stale events retain the latest choice. Removal preserves a Settings draft and prompts again on reload unless the user explicitly selects the Carbon fallback. Clearing storage signs out
- J-490 · Unknown, removed, empty, and malformed theme IDs paint Carbon and require a new choice before Home
- J-491 · Saved Paper paints the actual document and app canvas before the production app module executes
- J-492 · Keyboard theme selection keeps the final option in view when the window shrinks, preserves the mounted goal draft, restores launcher focus on Back, and remains applied after dismissal
- J-493 · Every theme declares exactly the complete palette and colors its visible Sheet/scanner overlays; Carbon preserves its colors and effective 60% overlays, and Paper updates metadata and native date/checkbox controls
- J-494 · Denied theme-key reads fall back to Carbon without breaking authentication, goal editing, or live theme selection
- J-495 · Blocked writes allow entry with the chosen theme. Reload restores the previous preference or asks again if none was saved

# 23. Test maintenance

- J-496 · The journey checker allows shared coverage and rejects duplicate, malformed or missing entries and journeys with only static skips
- J-612 · Vite and Express agree on API path casing, query strings, subpaths and similar public paths

# 24. Food cache refresh scope

- J-497 · Product edits and deletes refresh only selected day, today, and the visible carousel window after zero, ten, or fifty week visits
- J-498 · Retained historical days project product edits and deletion into the high-quality protein total without resurrecting food rows or singleton groups
- J-499 · Obsolete off-screen day and week responses neither retry nor resurrect a deleted product
- J-500 · A delayed product completion refreshes the latest view and preserves a newer form draft
- J-501 · Queued food writes wait for active refresh reads but do not wait for an obsolete historical response
- J-502 · Delayed product responses preserve newer day snapshots and newer week totals, while ambiguous snapshots recover on revisit
- J-503 · Pure product cache transforms protect newer snapshots, partial-day totals, and complete group membership
- J-609 · Failed initial reads offer a focused retry and withhold daily totals on Home and in the editor. Cached days and newer successful reads remain usable
- J-504 · Committed product refresh failures preserve drafts, release queued writes, and recover without resubmission

# 25. Security hardening

- J-505 · Login bounds raw and normalized UTF-8 email length before issuing codes
- J-506 · REST search caps raw queries at 512 UTF-16 code units and MCP at 512 Unicode code points
- J-507 · Group creation caps membership without stranding larger stored groups
- J-508 · Email and search controls enforce bounds for keyboard and injected input
- J-509 · Oversized selections retain their rows and show the existing notification
- J-510 · Guesses without an issued code cannot spend the account verification allowance
- J-511 · Failed delivery and unverified sign-in requests do not create permanent accounts
- J-512 · Failed delivery invalidates only its own issued code across overlapping resends
- J-513 · Source quotas are reserved once before malformed auth JSON is parsed
- J-514 · IPv6 subnet aliases and mapped IPv4 share source quotas with independent adjacent subnets
- J-515 · Code attempts and resend budgets remain bounded while expired codes cannot poison a fresh login
- J-516 · Failed session creation rolls back a new account without resurrecting its consumed code
- J-520 · HTTP parsers reject compressed and oversized requests while retaining availability
- J-521 · Patched compressed-body parsing survives trailing decoder errors in an isolated process
- J-522 · MCP bounds validation work before mutation and accepts the maximum valid batch
- J-523 · Production and development test mode are rejected before creating the database
- J-524 · Missing or blank application mode defaults to production and unknown modes are rejected
- J-525 · Production debug remains unavailable even to an explicitly allowlisted caller
- J-526 · Production debug-level email logs omit the live sign-in code while delivery succeeds
- J-527 · Parser, authorization, and unknown-API errors retain privacy and security headers
- J-528 · Credential and authenticated responses are not stored while static cache policies remain intact
- J-529 · Unexpected failures return a generic error, omit sensitive diagnostics, and preserve later requests
- J-530 · Replacing the session releases a live camera before passive cleanup and suppresses later decoding
- J-531 · Production CSP hashes the served bootstrap and preserves every palette before app execution
- J-532 · CSP mode defaults enforce outside development and production cannot disable protection
- J-533 · Enforced CSP blocks unauthorized inline scripts, event handlers and eval
- J-534 · The clean production build contains no source maps or source-map references
- J-540 · Existing app bearers survive hashing migration and repeated process restarts
- J-541 · New app sessions persist only hashes and stored credentials cannot authenticate
- J-542 · Logout revokes only the presented bearer after migration regardless of body-selected tokens
- J-543 · Hashing preserves active session metadata and accounts while retaining expired-session cleanup
- J-544 · A partially failing session-hash migration rolls back schema data and its marker before recovery
- J-545 · Bind addresses accept IP literals and reject invalid values before database creation
- J-546 · Configured loopback binding is used while unset and blank retain Node defaults
- J-594 · The shared test server binds to loopback with explicit proxy, debug and CSP settings
- J-596 · An invalid listener port stops startup before database initialization

# Verification

Run `npm run check:journeys` from the repository root.

The checker uses Playwright's actual discovered test and setup titles, including
parameterized cases. It requires a journey prefix and description on every title,
unique catalog entries, and matching IDs in both directions. Multiple tests may
cover the same journey. At least one case per ID must be runnable in a
project at discovery time. Static skips and fixmes alone cannot cover an ID.
Runtime skips are only known when the suite runs. Prose, comments and fenced
examples do not count as catalog entries. Discovery errors and empty reports
fail the check.

This command does not build the app, start the test server, run setup, or execute
tests. Run the suite to verify the assertions themselves. `npm run check` combines
this catalog check with all three TypeScript checks.
