# kcal

KCAL is a calorie, macro and weight tracker built with Preact, Express
and SQLite. Set your own targets and log weighed portions from your food
library. KCAL is free forever.

Connect [ChatGPT, Claude or Codex](docs/mcp.md) to chart your weigh-ins and
calorie intake, plan a shake around today's goals or log several days of meal
prep in one message. The optional MCP connection requires read and write access.
Your chat app can add, edit and delete food entries, groups and saved or temporary foods.
Edit goals and weigh-ins in KCAL.

## Local development

Use Node.js 24 and install the committed dependency tree with `npm ci`. For
local development, copy [the environment example](.env.example) to `.env`
and fill in the required settings. Keep credentials out of version control.
Use `PORT=3000` for the development API.
Sign-in sends real email through Postmark even when debug logging is enabled.
Leave `PUBLIC_ORIGIN` blank to run without OAuth and MCP.

Run Express and Vite in separate terminals.

```sh
npm run server:dev
npm run dev
```

Vite serves the app on [localhost:5173](http://localhost:5173/) and proxies
API requests to Express.
For the production topology, `npm start` builds the frontend and starts Express,
which serves both the app and API on the configured port.
Install a release with `npm ci --include=dev`. Both the build and startup
require development tooling, including `tsx`. Keep the committed lockfile with
the release.

### Preview the landing page

Run `npm run dev` and open [localhost:5173](http://localhost:5173/) in a private
window to keep your regular session open. Vite alone serves the sample
conversations, recordings and interactive demo.

Choose **Try demo** to open a fictional food log. If this browser has no
saved theme, preview the choices and press **Continue** to save one.
You can change it anytime in **Settings → Themes**.

Expand **Breakfast** to see the overnight oats and oat latte. Tap **Add Food**, pick
**Greek yogurt**, then tap **200**. The preview shows 146 kcal for the
portion and 1,313 kcal for the day. Tap **Add to day** to update the log.
You can also edit meals, try different goals or open Weights. The demo
works without an account or API. Leaving it, reloading or signing in from
another tab discards the sample data.

**Create account** in the demo, **Get started** and **Sign in** take you to
the same email-code form. Your email or partial code survives a trip into
the demo. Real sign-in requires Express and working email delivery.
The signed-in tracker asks for a theme only if this browser has no saved
choice. A theme you confirmed in the demo carries over.

Open `/connect/chatgpt` or `/connect/claude` to
view the setup guide with or without a session. A pending OAuth request
opens sign-in or consent directly so the connection flow can continue.

## Checks

The checks and Playwright suite run without a local `.env` or real Postmark
credentials. Install the matching browser with `npx playwright install chromium`
before the first run and after upgrading Playwright.

```sh
npm run check
npm run build
npm test
```

`check` runs the frontend, backend, and test TypeScript checks and validates the
journey catalogue against discovered Playwright test titles. It does not execute
the tests. `npm test` builds the production app and starts a fresh test backend
on `127.0.0.1:3001` with email delivery disabled.
To run one spec, use `npx playwright test tests/e2e/sheet.spec.ts`. Run
Playwright commands sequentially because they share the server and
`/tmp/kcal-e2e.db`, which is reset before each run.

## Project guidance

- [Screen design, interaction patterns and UI examples](DESIGN.md)
- [Landing page demos, sample data and asset credits](docs/landing-media.md)
- [Repository conventions and invariants](AGENTS.md)
- [Test journeys](tests/JOURNEYS.md)
- [MCP setup and contracts](docs/mcp.md)
- [Themes](docs/themes.md)
- [Dependency maintenance](docs/dependency-upgrade.md)
- [Security controls](docs/security-hardening.md)
- [Production hosting and rollback checklist](docs/security-deployment.md)
- [Refactoring history](docs/refactoring.md)

`src/` contains the app, `server/` the backend, and `shared/` the contracts and
calculations used by both. See the repository guidelines for module ownership.

## License

KCAL is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).
