import { E2E_DATABASE_PATH, E2E_HOST, E2E_ORIGIN, E2E_PORT, E2E_USER_STATE } from './tests/e2e/test-config';
import { serverFixtureEnvironment } from './tests/e2e/server-fixture';
import { defineConfig, devices } from '@playwright/test';

// Prod topology: one Express process on :3001 serves both dist/ and the API.
// Invoke tsx directly to skip .env. Playwright inherits the shell environment,
// so explicitly pin the optional server settings too. Test login is loopback-only.

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: E2E_ORIGIN,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'setup-user2', testMatch: /auth\.setup2\.ts/ },
    {
      name: 'mobile',
      // Match both setup files: `setup2?` makes the '2' optional, so the
      // regex matches auth.setup.ts and auth.setup2.ts.
      testIgnore: /auth\.setup2?\.ts/,
      use: {
        ...devices['Pixel 7'],
        storageState: E2E_USER_STATE,
      },
      dependencies: ['setup', 'setup-user2'],
    },
  ],
  webServer: {
    // Playwright launches webServer before globalSetup hooks. Reset before
    // Express opens SQLite, otherwise cleanup unlinks its live DB and WAL.
    command: 'npm run build && npx tsx tests/e2e/global-setup.ts && npx tsx server/index.ts',
    url: E2E_ORIGIN,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: serverFixtureEnvironment(E2E_DATABASE_PATH, {
      PORT: E2E_PORT,
      BIND_HOST: E2E_HOST,
      CSP_MODE: 'enforce',
      DEBUG_ALLOW_IPS: '',
      TRUST_PROXY: 'loopback',
      LOG_LEVEL: 'warn',
      PUBLIC_ORIGIN: E2E_ORIGIN,
    }),
  },
});
