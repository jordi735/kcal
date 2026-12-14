# Designing screens for kcal.

**Four numbers. No noise.** Make calories, protein, carbs and fat easy to
compare on a phone. Keep daily totals visible as the log scrolls. Show how
a portion changes the day before someone saves it.

[Patterns](#choose-a-screen-pattern) · [Visual system](#visual-system) ·
[Numbers](#show-what-the-numbers-mean) · [Navigation](#interaction-and-navigation) ·
[Feedback](#feedback-and-copy) · [Review](#review-checklist)

## Choose a screen pattern

Start with the closest Preact component below and its matching CSS Module.
Open focused tasks in a **Sheet**, the panel that slides up over Home. To
keep a draft while showing help or choices, switch panes inside the Sheet.

| Task | Start here | Layout |
| --- | --- | --- |
| Introduce KCAL | [Landing](src/screens/Landing.tsx) | Meal prep example, chat conversations, app demos, FAQ and email sign-in |
| Review a day | [Home](src/screens/Home.tsx) | Week above the scrolling log, totals and Add Food below |
| Find a food | [AddPicker](src/modals/AddPicker.tsx) | Search and scope above results, Add Temp and Add New below |
| Adjust a portion | [AmountPicker](src/modals/AmountPicker.tsx) | Projected totals above the amount, portion values below |
| Name a group | [EntryGroupForm](src/modals/EntryGroupForm.tsx) | Short Sheet with one labeled field and a primary action |
| Define a food | [NewProductForm](src/modals/NewProductForm.tsx) | Name and metadata, unit choice, then a 2 × 2 nutrition grid |
| Browse weigh-ins | [WeightTracker](src/modals/WeightTracker.tsx) | Newest first, measurement at left, date at right, details underneath |
| Edit goals | [Settings](src/screens/Settings.tsx) | Cancel and Save at the top, then goals, macro split and preferences |
| Sign in | [LoginForm](src/screens/Login.tsx) | Email first, then one input that submits the six-digit code automatically |
| Choose a first theme | [ChooseTheme](src/screens/ChooseTheme.tsx) | Hint above the full palette grid, with Continue below the scrolling area |
| Explain a connection | [ConnectionGuide](src/components/ConnectionGuide.tsx) | ChatGPT or Claude, numbered steps, an optional demo and a first message |
| Request access | [OAuthConnect](src/screens/OAuthConnect.tsx) | Account, permissions and consequences before the decision |

### Public landing page

At `/`, [App](src/App.tsx) shows Landing to signed-out visitors and the
tracker to signed-in visitors. A pending OAuth request opens the standalone
login or consent screen directly. Keep one email-code form mounted on
Landing. **Get started** and **Sign in** focus the current field, including
a partially entered code when someone returns from another section.

**Try demo** opens the theme picker if this browser has no saved choice.
**Exit demo** on the picker returns to the launcher without saving.
With a confirmed theme, open the sample day. Keep the demo label, reset
message, **Exit** and **Create account** together above the week. Hide the
landing page while the demo is open so its sign-in form keeps the current
draft. Return focus to the launcher on exit or to the current sign-in field
on account creation. A demo starts with a fresh log and the total protein
view. A theme choice applies to the whole device profile even after exit.

The [landing page](src/screens/Landing.module.css) scrolls inside the app
root. Pair text and visuals on wide screens and stack them at 760px and
below. Use the local Geist face, ivory canvas and blue actions for the
public sections. The sign-in area follows the saved tracker theme.

Lead with an action people can take using their own data. In the
[sample chats](src/components/ChatExamples.tsx), the user supplies portion
weights and the assistant uses saved nutrition, targets and logged history.
Use **Free forever** for KCAL and explain third-party availability separately.

Open the connection guide below the example chats. The FAQ selects the
corresponding app in this same guide. Use the same steps in the public
`/connect/chatgpt` and `/connect/claude` pages and inside the tracker’s Sheets.
Keep the server address selectable, the first message useful on an empty day
and the longer provider documentation inside Help. The optional
[setup demos](src/components/ConnectionDemo.tsx) illustrate each step with
playback and manual navigation. With reduced motion, start paused.

Keep the controls still while content changes. FAQ answers expand in
280 ms and close in 220 ms. A second tap reverses the movement. Keep
collapsed links out of the tab order, even during the closing animation.
When someone changes examples, resize the card from its visible height
and reveal the new messages in reading order. With reduced motion, show
the whole answer or conversation immediately.

Section links scroll smoothly when motion is enabled. Go straight to
the field for sign-in and to the first frame for **Watch app demo**.
Keep the [demo player](src/components/TrackerDemo.tsx) silent, show the
selected clip's poster on first entry and preserve a manual pause across
clips. Pause both recordings and setup demos when the tab is hidden.
See the [media guide](docs/landing-media.md) for the sample
values and recording steps.

### Layout and scrolling

Use one column in the tracker. The [app root](src/styles.css) fills the
dynamic viewport minus the bottom safe area and hides overflow. Give the content pane
`flex: 1`, `min-height: 0` and `overflow: auto`. On long editing Sheets,
keep the header and actions outside this pane.

**Home** stays full width. Normally only the log scrolls between the
[week strip](src/components/WeekStrip.tsx) and [bottom dock](src/components/MacroSummary.tsx).
At 500px of height or less, let the entire tracker scroll. On taller
screens, keep at least one regular row reachable even when the reminder
and selection actions are both visible. Keep pinch zoom available.
Place Settings and Weights left of Add Food. Keep the dismissible
[connection reminder](src/components/McpNotice.tsx) above the week.

**Food rows** have two columns. Put “Oat latte” above
`250ml · Corner Café · 09:00` and right-align `140` above `P3 C19 F6`.
On a [narrow row](src/components/DayRow.module.css), let the name and brand
truncate with ellipses. Keep the amount and time visible. Move large
nutrition values below the name when the columns no longer fit. In the
[editor](src/modals/AmountPicker.module.css), wrap the full name and move
time and Change food below it.

**Groups** share the row background. Give the parent a heavier name, item
count and chevron. Indent children 18px behind a vertical rule.
[Home's stylesheet](src/screens/Home.module.css) uses `.food-row` and
`.entry-group` to draw dividers once, including below expanded headers.

**Reading views** limit line length. Give the connection guide a maximum
width of 720px in a Sheet and 800px on public pages. Keep the consent screen
within 480px. Identify the client in [ConnectionIntro](src/components/ConnectionIntro.tsx)
and the signed-in account in [AccountCard](src/components/AccountCard.tsx).
Show both **Read** and **Write** on every valid request. Explain what the
client can see and change, including how editing or deleting a saved food
affects past entries. Show the return host and let **Allow read and write**
and **Deny** scroll with the permissions. If a request is stale, explain how
to restart the connection and withhold approval.

## Visual system

### Color roles

The default theme, Carbon, uses a black canvas, fine dividers and neutral
controls so nutrition figures stand out. Themes change only color.
Use [CSS roles](src/themes.css) in components.

| Role | CSS custom properties | Carbon |
| --- | --- | --- |
| Canvas, dock or Sheet, inset control | `--bg`, `--bg-elev`, `--bg-elev-2` | `#000000`, `#101214`, `#191c20` |
| Divider, stronger control edge | `--border`, `--border-strong` | `#282d34`, `#414a56` |
| Main text, supporting text, quieter metadata | `--fg`, `--fg-dim`, `--fg-dimmer` | `#e6e9ee`, `#afb7c3`, `#8993a2` |
| Primary action or selection, ink on its fill | `--accent`, `--accent-ink` | `#c9d5e3`, `#000000` |
| Error, destructive action or overage, ink on its fill | `--danger`, `--danger-ink` | `#ff8580`, `#000000` |
| Calories, protein, carbs, fat | `--kcal`, `--macro-p`, `--macro-c`, `--macro-f` | `#70bbff`, `#feb13d`, `#2cb9b1`, `#c677e2` |

Pair fills with their own ink. A selected day uses `--accent` and calories
use `--kcal` even in Poolside, where they match. Convey state with text or
a symbol too. Use `--overlay` behind Sheets and `--scanner-overlay` for the
camera. Native controls inherit `color-scheme`.

If this browser has no valid saved theme, both the demo and the signed-in
tracker show the [first theme screen](src/screens/ChooseTheme.tsx) before
Home. Start with no radio selected, even though Carbon paints the canvas.
Preview each choice locally and enable **Continue** after a selection.
Keep the hint about **Settings → Themes** above the choices.

The [theme choice](src/theme.ts) applies across tabs on Continue or
immediately in Settings, and survives Cancel and sign-out. Keep the
[first-paint bootstrap](index.html) and import
[global styles](src/styles.css) after components in [main.tsx](src/main.tsx).
Order affects type, fields and buttons. See [Adding a theme](docs/themes.md#adding-a-theme).

### Typography

Set names, prose and ordinary actions in **Geist** (`--sans`). Set figures,
units, dates and compact labels in **JetBrains Mono** (`--mono`). The
`.mono` utility enables a slashed zero. Align figures and units on the baseline.

| Purpose | Existing treatment |
| --- | --- |
| Section captions and short labels | `.mono.tiny.caps` at 10px with 0.12em tracking. `.caps` alone uses 0.08em. `.field-label` uses 10px and 0.14em |
| Sheet titles and food row metadata | 11px mono. Uppercase titles, lowercase units |
| Hints and explanations | 13–14px sans with 1.5–1.65 line height for prose |
| Food and group names | 15px sans, weight 500 for food and 600 for a group. Picker names use 14px |
| Food row nutrition | 16px medium mono kcal above 14px P/C/F |
| Product name in the editor | 20px medium sans, full width |
| Main figures | 24px remaining kcal, 36px weight input, up to 56px for a portion, all medium mono |
| Connection introduction | 28px bold sans with 1.15 line height and tight tracking |

Reserve the 72px mono [wordmark](src/components/BrandMark.tsx) for standalone
sign-in. The landing page header and footer use a smaller Geist wordmark
with a blue dot. Use `kcal.` for the mark, `KCAL` in copy and `kcal` as a unit.
PWA icons and social art use a [fixed palette](scripts/regenerate-icons.sh).

### Spacing, surfaces and controls

Start with **20px side gutters** and 14–16px vertical row padding. Allow
4–6px between a label and value, 8–12px between controls. Separate list
rows with 1px rules. Reserve panels for related controls, such as the
per-100 fields. Give the most important action the strongest fill.

| Element | Treatment |
| --- | --- |
| Compact choices | 10px radius. Use the accent pair for the selected option |
| Fields and day pills | 12px radius. Match adjacent heights, as in the 48px search and scan pair |
| Primary action | `.btn-primary`, 14px radius, 15px semibold uppercase. Scale to 0.98 on press and dim when disabled. Home uses a 54px action row |
| Alternatives | `.btn-secondary` for Add Temp, outlined `.btn-ghost` for navigation like Themes |
| Amount panel | 20px radius, 24px vertical and 12–24px horizontal padding. At heights up to 640px, use 12px vertical padding to keep recent portions in view. Keep 44px steppers and the unit visible as longer amounts scale down |

- Use `.field`, `.field-label` and `.field-input` for text inputs (16px type,
  14px × 16px padding). [ClearableField](src/components/ClearableField.tsx)
  restores focus on clear.
- Put [icons](src/components/Icon.tsx) in larger buttons. Match Heroicons
  16 solid and reuse `BASE` with `currentColor`. Name the button for the
  action, such as “Edit group Breakfast”. The glyph is decorative.
- Set dynamic custom properties with [cssVars](src/styles.ts). Include
  units for dimensions, such as `40%` for a progress fill.

## Show what the numbers mean

### Product, portion and day

An oat latte has 56 kcal, 1 g protein, 7.5 g carbs and 2.4 g fat per 100 ml.
The log contains 100 ml of latte and 50 kcal from other food. Edit the
latte to **250 ml**.

| Surface | What the person sees |
| --- | --- |
| Add Food | `56` and `P1 C8 F2`, labeled `per 100ml` |
| This portion | **140 kcal** with 2.5 g protein, 18.8 g carbs and 6.0 g fat |
| Daily totals | **190 kcal** from 50 already logged plus 140 for the corrected portion |
| Home after Save | `140` above `P3 C19 F6` on the latte row, **190 kcal** consumed in the dock |

In the **amount editor**, [exclude the old entry](src/components/AppModals.tsx)
before adding the draft. Above the input, show four projected totals on
`--bg-elev-2` tracks. Each track pairs a dim segment for existing food with
a bright segment for the draft, such as `--macro-p-dim` and `--macro-p`.
Below the input, put four colored values above their labels. On short
landscape screens, move the daily totals to the left of the amount so
both stay in view. “Daily totals” and “This portion” are accessible names only.

In the **dock**, pair Kcal remaining with Consumed. Put a full-width kcal bar
above three equal [P/C/F columns](src/components/MacroBar.tsx). Use neutral
figures, quieter 12px goals and colored fills on `--border-strong`.
Both views use 6px tracks with 3px corners. Cap fills at 100% and keep the
actual numbers visible.

**Round only for display.** Scale each stored value with
[`(amount * per100) / 100`](shared/macros.ts) and sum before rounding.
The latte contains 18.75 g carbs even though the picker shows 8 per 100 ml.
Display whole kcal in summaries. Show P/C/F to one decimal in the amount
editor and as whole grams in lists and the dock. Keep entered kcal independent.
Use `4 × protein + 4 × carbs + 9 × fat` for warnings and the macro split.

[`MACRO_KEYS` and `MACRO_META`](src/macros.ts) define the order, labels and
colors for protein, carbs and fat. Reuse [MacroBreakdown](src/components/MacroBreakdown.tsx)
in compact rows. Tap the dock's dotted P to see **HQ P**, the high-quality
protein subtotal from flagged products. This preference affects only the
dock and uses the same daily protein goal.

### Date and goal states

Weeks start on Monday. Arrows and horizontal swipes browse weeks without
changing the log. Choosing a day resets selection and collapses groups.
Outline today, fill the selected day with the accent pair and use a dot
for progress toward a positive calorie goal.

**Add to day** uses the selected date and current time. Generate both as
[local strings](src/dates.ts) (`YYYY-MM-DD`, `HH:MM`). Resolve the
[latest goal on or before that date](shared/goals.ts) from the
[settings snapshot](src/hooks/useSettings.ts). [Goal edits](server/goals.ts)
apply from today in the browser's timezone, even when viewing an earlier log.

| State | Presentation |
| --- | --- |
| Waiting for the first complete day | Keep the actions available. Show the portion preview without daily totals |
| Initial day read failed | Keep saved rows visible and offer Retry for this day |
| Waiting for settings | “Loading goals…” with consumed figures from the loaded day |
| Initial settings read failed | “Goals unavailable” with Retry in Settings and Goal history |
| Before the first recorded goal | “No goal recorded” and a dash for remaining kcal. Omit targets and tracks |
| Recorded zero | Show the zero target and an empty track. Any positive total is over |
| Exactly at goal | Keep the usual color |
| Over goal | Use `--danger` for that value and fill, including both projected segments. For calories, show “Over budget” and the excess, such as `+120`, in the dock |

A zero-calorie entry counts as a [logged day](server/reads.ts) even without a dot.

### Make the scope of an edit clear

| Action | Consequence |
| --- | --- |
| [Change food](src/modals/AmountPicker.tsx) | Choose a saved food from My Library. Preserve the entry's date, order, group and any time edits. Switching between g and ml clears the amount |
| [Edit product](server/writes.ts) | Nutrition changes affect all linked entries, including past days. Unit changes keep numeric amounts. Deletion removes the logs too, so require a second tap on Confirm |
| [Add New or Add Temp](src/modals/NewProductForm.tsx) | Define the food, then log the portion. Temp stays private and out of the library, even with a barcode |
| [Global search](server/products.ts) | Selecting a shared barcoded food saves a copy. Scanning from Add Food opens a library match directly or prefills a shared match for review |
| [Add weight](server/weights.ts) | Edit today's weigh-in if present. Otherwise start a new one. One private record per local date, displayed in kg to one decimal |

## Interaction and navigation

### Eaten, selected and logged today

- Tap the leading circle on a [food row](src/components/FoodRow.tsx) to mark it
  **eaten**. A [group](src/components/EntryGroupRow.tsx) can show a mixed
  state. Count every entry once, checked or unchecked, folded or open.
- Tap the body to edit an entry or expand a group. **Long-press to select.**
  Further body taps change the selection. Show a raised fill, a 3px accent
  edge and a [selection subtotal](src/components/SelectionBar.tsx) above the
  dock. Let the subtotal wrap before it overlaps Group or the other
  actions on narrow phones. The leading circle still works independently.
- A check in Add Food means **logged today**, even when browsing another
  date. The product remains available to log again.

Offer Group for two or more ungrouped entries on the same day. Put the parent
at its first member's position. Ungroup keeps the entries. A group dissolves
when a deletion leaves fewer than two members.

### Open, return and dismiss

The [Sheet](src/components/Sheet.tsx) rises from the bottom with 28px top
corners, a centered 36 × 4px handle and one [backdrop](src/components/SheetOverlay.tsx)
with 4px blur. Size short tasks to fit. Add Food, Settings and Weights use
the default maximum of 92% of the root. The product form can reach 100%.

| Intent | Behavior |
| --- | --- |
| **Back** | Return to the mounted form and restore focus to the launcher with [useSheetSubview](src/hooks/useSheetSubview.ts) |
| **Cancel** | To exit a Sheet, call the handler from `useSheetClose()`. After the slide, `onClose` can return to a parent. New Product returns to Add Food |
| **Dismiss** | Escape, a backdrop tap or a downward drag of at least 80px closes the whole flow. Supply `onDismiss` whenever Cancel would go back |

Give each Sheet a dialog label and keep Home inert while it is open. Make
the Sheet inert as soon as its exit begins. Return keyboard focus to the
launcher when it still exists after dismissal.
For a **local view**, follow Goal history in [Settings](src/screens/Settings.tsx).
Keep the form mounted but hidden. Focus the new heading, put Back in the
header and give only the visible pane `data-sheet-scroll`. A touch starting
in scrolled content stays a scroll. Pulling down from the top can dismiss.
Short pulls and cancelled gestures snap back. Preserve native input focus and selection.

For a **new Sheet**, extend `ModalState` and `SHEET_KINDS` in
[modalState](src/modalState.ts), render it in [AppModals](src/components/AppModals.tsx)
and use the [shared navigation hook](src/hooks/useModalNavigation.ts). Restore the backdrop for every
incoming Sheet. Use the shared 300ms transitions and reduced-motion styles.
[Invalidate navigation](src/hooks/useModalNavigation.ts) as exit begins so
a delayed save can update data without reopening the editor.

The [barcode scanner](src/modals/BarcodeScanner.tsx) uses a full-screen fade.
Stop the camera and ignore late results on cancellation. A scan launched
from a product form fills its barcode and returns. This round trip retains
nutrition only when all four fields are complete. Opening the connection
guide within the Sheet also preserves partial inputs.

## Feedback and copy

Use a short question for a task (“How much?”), a concrete verb for a decision
(“Add to day”), and plain language for its effect (“One-off. Won't save to
library.”). Describe the result without judging the food or the person.
Give a next step when something fails, as in “Could not copy. Select and
copy the URL above.”

- **Wait for a successful read** before showing an empty state. Home pairs
  “No food logged” with a tappable invitation. Offer Retry on failed initial
  day, settings, weight or picker loads. Keep committed rows visible while
  retrying an incomplete day. Keep Recent and All independently usable.
  Reuse search results only for the same query and scope.
- **Keep invalid input editable.** Show the correction by the field. Check
  [shared limits](shared/constraints.ts) on tap and Enter. Clamp steppers.
  Goals use whole numbers. New portions accept decimals from 1 g or ml.
  Show the minimum with its unit for small portions. For oversized
  portions, say “Enter a smaller amount.” Keep the numeric maximum internal.
  An out-of-range amount contributes zero to the preview.
- **Preserve drafts.** Start a new portion at 100 g or ml. Use the most
  recent amount if available and still unedited. Focus clears the field
  and keeps the preview. Leaving it blank restores the value. In Settings,
  enable goal editing after the first successful load. The first edit or
  stepper tap protects all four goals across refreshes and subviews.
- **Prevent repeat saves.** While waiting for a save, disable submission
  and show “Saving…”. Retain the form on failure. Amount confirmation closes
  immediately and reports a failed write through the
  [shared toast](src/components/TransientErrorToast.tsx).
- **Separate saving from refreshing.** If a write succeeded but a
  [refresh](src/hooks/useAppRefresh.ts) failed, keep usable data and report
  the connection issue once. Asking for another save risks a duplicate.

Use the [shared types](shared/types.ts) and [API client](src/api.ts).
Route food changes through [useFoodData](src/hooks/useFoodData.ts) and let
[useFoodCache](src/hooks/useFoodCache.ts) update the day and week after
success. Weigh-ins have their own [history hook](src/hooks/useWeightHistory.ts).

## Review checklist

- Try a 320 × 568 phone, the suite's Pixel 7 and a wide window. Check that
  every digit and the unit in `250 ml` fit between the steppers. Try long
  names, large totals and decimals. Reach the final action with the keyboard open.
- Check Carbon, Paper and a vivid theme. Aim for 4.5:1 contrast for ordinary
  text. Verify filled buttons, focus, selected and over-goal states. Include
  the camera backdrop when changing scanner colors.
- Use touch, mouse and keyboard. Check focus on return and reduced motion.
  A common focus cue is a 2px accent outline with a 3px offset. Use native
  checkboxes and radios, `aria-pressed` on toggles, `aria-expanded` on groups,
  `role="alert"` for errors and `role="status"` for routine feedback.
- Exercise empty, loading, error and refreshed data. Try Cancel and dismissal
  during a pending save. Check the same entry before and after a correction.

Find the affected [Playwright journeys](tests/JOURNEYS.md). Start with the
[landing page](tests/e2e/landing.spec.ts), [Sheets](tests/e2e/sheet.spec.ts),
[portion previews](tests/e2e/amounts.spec.ts),
[entry corrections](tests/e2e/entry-edit-v5.spec.ts), [themes](tests/e2e/themes.spec.ts)
or [consent](tests/e2e/oauth.spec.ts). Run the relevant specs together,
for example `npx playwright test tests/e2e/sheet.spec.ts tests/e2e/amounts.spec.ts`.
Run `npm run check` for TypeScript and journey discovery.
