import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Fixtures receive only these settings and explicit scenario overrides. Tests
// of unset variables must behave the same with a developer's shell exports.
export function serverFixtureEnvironment(
  databasePath: string, envOverrides: Record<string, string> = {},
): Record<string, string> {
  return {
    APP_ENV: 'test',
    PORT: '3000',
    DATABASE_PATH: databasePath,
    TEST_MODE: 'true',
    POSTMARK_SERVER_TOKEN: 'unused',
    POSTMARK_FROM: 'test@test.local',
    SESSION_EXPIRY_DAYS: '7',
    LOGIN_CODE_EXPIRY_MINUTES: '10',
    LOG_LEVEL: 'error',
    PUBLIC_ORIGIN: '',
    ...envOverrides,
  };
}

export function runServerFixture(program: URL, databasePath: string, envOverrides: Record<string, string> = {},
  options: { timeoutMs?: number } = {}) {
  const child = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(program)], {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: options.timeoutMs ?? 20_000,
    env: serverFixtureEnvironment(databasePath, envOverrides),
  });
  if (child.error !== undefined) {
    throw new Error(`Server fixture ${program.pathname} failed to run.\n${child.stdout}\n${child.stderr}`, { cause: child.error });
  }
  return child;
}
