# Themes

Themes change colors only. Fonts, spacing, geometry, icons, and motion remain
shared across the app. The picker presents one flat list in the order defined
by [the theme catalog](../src/themes.ts). Carbon is the default.

| Theme | Native scheme | Palette |
| --- | --- | --- |
| Carbon | Dark | Black canvas and cool gray surfaces |
| Paper | Light | Warm ivory and dark ink |
| Midnight | Dark | Deep navy and cool blue |
| Catppuccin Mocha | Dark | Slate and mauve |
| Jungle Radio | Dark | Forest green and electric lime |
| Cherry Cola | Dark | Burgundy, cream, and peach |
| Saffron Milk | Light | Custard yellow and toasted orange |
| Cobalt Crush | Dark | Saturated ultramarine and citron |
| Matcha | Light | Pale pistachio and moss green |
| Poolside | Light | Mint water and crisp pool blue |
| Guava | Light | Blush pink and raspberry |
| Arcade | Dark | Black violet and hot pink |
| Lagoon | Dark | Deep tropical teal and sea glass |
| Rosé Pine Dawn | Light | Warm porcelain, dusty rose, and plum |
| Gruvbox | Dark | Warm charcoal, parchment, and earthy gold |
| Dracula | Dark | Charcoal violet and bright pink |
| Wisteria | Light | Pale lilac and deep iris |
| Kiln | Dark | Fired umber and celadon green |
| Airmail | Light | Powder blue, navy ink, and vermilion |
| Blackcurrant | Dark | Aubergine, pale orchid, and butter yellow |
| Cantaloupe | Light | Apricot flesh and deep rind green |
| Newsprint | Light | Cool gray paper, black ink, and muted nutrition colors |

Catppuccin Mocha uses the [official Catppuccin palette](https://catppuccin.com/palette/#mocha):
Base for the canvas, Mantle for secondary panes, Surface 0 for option rows,
and Mauve for the accent. Nutrition keeps Blue, Peach, Teal, and Mauve for
kcal/P/C/F; dimmed progress segments blend those colors toward Base.

Rosé Pine Dawn, Gruvbox, and Dracula adapt their
[official Rosé Pine](https://rosepinetheme.com/palette/),
[Gruvbox](https://github.com/morhetz/gruvbox), and
[Dracula](https://github.com/dracula/dracula-theme) palettes. Their semantic
text and nutrition colors are tuned for readable app controls and surfaces,
while retaining each palette's canvas and character.

## First visit and saved choices

The app stores `kcal_theme` in local storage for its origin in the current browser
profile. Without a valid preference, the demo and signed-in tracker show
[Choose your theme](../src/screens/ChooseTheme.tsx) before Home. Carbon paints
the initial canvas. All options start unchecked. A selection previews the colors
on this screen until **Continue** saves the choice for both trackers.
Choosing Carbon explicitly counts as a saved preference.
Reloading or choosing **Exit demo** before Continue discards the preview.
The landing page, connection guides and OAuth flow skip this step.

In **Settings → Themes**, a selection applies immediately, independently of
goal Save/Cancel, and survives logout. Both pickers share the
[same options](../src/components/ThemeOptions.tsx).

Other tabs follow saved choices, including tabs waiting on the first visit.
Removing the preference restores Carbon without interrupting an open tracker.
The next tracker launch asks again. If storage is unavailable, a selection
still works for the current page.
The native-control color scheme is an internal palette detail, not a theme
category shown in the picker.

The signed-out [landing page](../src/screens/Landing.module.css) uses a fixed
ivory and blue palette for the introduction, recordings, public connection
guides and FAQ. The interactive demo shares the tracker's theme picker.
The selection persists after you exit the demo. Guides inside a Sheet follow
the tracker theme. The sign-in section uses the current theme's canvas,
text, fields and actions. The
standalone OAuth login and consent screens also follow that theme. Viewing
the public page leaves the saved preference intact.

## Adding a theme

1. Add a complete `[data-theme="stable-id"]` block to `src/themes.css`, after the
   Carbon default. Copy every color token and set the appropriate `color-scheme`.
   Keep the ID stable because browsers persist it.
2. Add the same ID and display name to the catalog in `src/themes.ts`.
   Both pickers use that catalog. Keep palette values in CSS and avoid
   theme-specific branches in components.
3. Record the expected canvas color and native scheme in the `firstPaint`
   table in [the production CSP test](../tests/e2e/security-csp.spec.ts).
   It checks the page before the app bundle executes.
4. Add a row to the table above and run the [theme checks](#validation).

Palette values have one source: CSS. The selectors also support a scoped element
with `data-theme` for a palette preview. Every palette defines its full token set
so that it does not accidentally inherit colors from the current page theme.
The `:root` selector shares Carbon's declarations for unknown or absent IDs;
named palette blocks must follow it in the stylesheet.

## Color roles

| Tokens | Purpose |
| --- | --- |
| `--bg`, `--bg-elev`, `--bg-elev-2` | Canvas, raised surfaces, and inset/secondary surfaces |
| `--border`, `--border-strong` | Separators and more visible control boundaries |
| `--fg`, `--fg-dim`, `--fg-dimmer` | Primary and secondary text |
| `--accent`, `--accent-ink` | Selected/action surfaces and their text/icons |
| `--danger`, `--danger-ink` | Errors/destructive surfaces and text/icons on filled destructive actions |
| `--kcal`, `--macro-p`, `--macro-c`, `--macro-f` | Calories, protein, carbs, and fat |
| `--kcal-dim`, `--macro-p-dim`, `--macro-c-dim`, `--macro-f-dim` | Existing portions in stacked progress bars |
| `--overlay` | Backdrop behind a Sheet |
| `--scanner-overlay` | Scanner backdrop beneath its text and controls |

Use paired ink tokens on filled actions. `--bg` is a surface, not a substitute
for `--accent-ink` or `--danger-ink`. Keep the familiar macro color meanings
recognizable across palettes. Native date/time inputs and selection controls
inherit the palette's `color-scheme`; do not force a scheme in their modules.

The scanner uses the normal text tokens, so its backdrop must support those
colors. In Paper it is a nearly opaque light surface; the ordinary Sheet uses a
dark translucent scrim instead. Check the scan line and corners against camera
imagery separately from text-on-surface contrast.
Carbon retains the original effective 60% scanner scrim. The scanner modifier
explicitly overrides the shared overlay rule so other palettes can use a
different backdrop from Sheets.

## Startup and browser appearance

The head preference bootstrap selects `data-theme` before the directly linked
palette stylesheet paints the document canvas. For an unknown saved ID, CSS
paints Carbon and the app resolves the active ID to `carbon` before rendering.
Keep the remaining global styles imported after the application components in
`main.tsx` to preserve the existing utility-class typography and spacing. Keep
the bootstrap and palette stylesheet in the head so the selected palette can
paint before the app bundle loads.

The landing page and tracker share the bundled Latin Geist font. The head
preloads the Google Fonts stylesheet for JetBrains Mono and additional Geist
glyphs. `main.tsx` activates it after rendering. Keep the remote request out
of the initial CSS import chain so a slow font provider cannot block sign-in.

The initial HTML declares Carbon's theme color and native scheme. At startup and
on theme changes, the app controller updates `theme-color` from the active CSS
`--bg` and `color-scheme` from the computed scheme. Browsers decide where to use
that metadata. Installed-app launch surfaces and icons use the static manifest
and branding defaults.

## Validation

Run `npx playwright test tests/e2e/themes.spec.ts tests/e2e/demo.spec.ts tests/e2e/demo-isolation.spec.ts tests/e2e/security-csp.spec.ts`
from the repository root. The theme tests cover the picker and its live
previews. The CSP tests exercise first paint with the production policy.

- Check all required tokens and each catalog/selector ID when adding a palette.
- Check primary, secondary, macro, and danger text against all three surfaces;
  target at least 4.5:1 contrast for ordinary text. Check accent/danger ink against
  their filled surfaces, and inspect progress bars, focus indicators, and controls.
- Inspect Home, Settings, product and amount forms, weights, selection actions,
  Sheet backdrops, and the scanner. Include real camera imagery for scan markers.
- Confirm a goals draft survives opening Themes, switching themes, and returning.
  Back restores launcher focus; only the visible Sheet pane handles scrolling.
- After signing out, check the sign-in section in the selected theme and the
  contrast of the server URL and copy button in the public connection guide.
- Check persistence on reload, changes from another tab, unknown IDs, and storage
  failure. Verify Carbon retains the original appearance.
- Verify first paint against the production build with a saved non-default
  theme and the app module response held back. Check the computed canvas color
  before releasing JavaScript; checking only `data-theme` or waiting for page
  load can miss an initial flash.
