// Finite startup probe: invalid CSP settings must fail before opening SQLite.
// No .env, HTTP listener, browser, mail delivery or production database.
export type CspModeResult = { appEnv: string; mode: string };
const { env } = await import('../../../server/env.js');
const { db } = await import('../../../server/db.js');
db.close();
const result: CspModeResult = { appEnv: env.APP_ENV, mode: env.CSP_MODE };
process.stdout.write('CSP_MODE_RESULT ' + JSON.stringify(result) + '\n');
