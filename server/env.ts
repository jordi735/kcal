// Required-env gate: validates every expected variable is set before any
// other server module reads `process.env`. Imported first in index.ts.
// Missing/empty keys → log + exit(1), so the server refuses to boot silently.

import { isIP } from 'node:net';
import type { LogLevel } from './types.js';

// Omit the host when unset so Node retains its default listening interfaces.
const BIND_HOST = process.env.BIND_HOST?.trim() || undefined;
if (BIND_HOST !== undefined && isIP(BIND_HOST) === 0) {
  console.error('[kcal] BIND_HOST must be an IPv4 or IPv6 address, or blank');
  process.exit(1);
}

function readChoice<T extends string>(key: string, choices: readonly T[], fallback?: T): T {
  const raw = process.env[key]?.trim().toLowerCase() || fallback;
  const value = choices.find(choice => choice === raw);
  if (value === undefined) {
    console.error(`[kcal] ${key} must be one of: ${choices.join(', ')}`);
    process.exit(1);
  }
  return value;
}

const APP_ENV = readChoice('APP_ENV', ['production', 'development', 'test'], 'production');
const TEST_MODE = process.env.TEST_MODE === 'true';
if (APP_ENV !== 'test' && TEST_MODE) {
  console.error('[kcal] TEST_MODE is only allowed when APP_ENV is test');
  process.exit(1);
}

const CSP_MODE = readChoice('CSP_MODE', ['off', 'report-only', 'enforce'],
  APP_ENV === 'development' ? 'off' : 'enforce');
if (APP_ENV === 'production' && CSP_MODE === 'off') {
  console.error('[kcal] CSP_MODE cannot be off when APP_ENV is production');
  process.exit(1);
}

const REQUIRED = [
  'PORT',
  'DATABASE_PATH',
  'POSTMARK_SERVER_TOKEN',
  'POSTMARK_FROM',
  'SESSION_EXPIRY_DAYS',
  'LOGIN_CODE_EXPIRY_MINUTES',
  'LOG_LEVEL',
] as const;

const missing = REQUIRED.filter((k) => {
  const v = process.env[k];
  return v === undefined || v.trim() === '';
});

if (missing.length > 0) {
  console.error(`[kcal] missing required env vars: ${missing.join(', ')}`);
  console.error('[kcal] fill every key in .env — refer to .env.example.');
  process.exit(1);
}

const LOG_LEVEL = readChoice<LogLevel>('LOG_LEVEL', ['debug', 'info', 'warn', 'error']);

function toPositiveInt(key: string): number {
  const raw = process.env[key];
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    console.error(`[kcal] ${key} must be a positive integer`);
    process.exit(1);
  }
  return n;
}

const PORT = toPositiveInt('PORT');
if (PORT > 65535) {
  console.error('[kcal] PORT must be between 1 and 65535');
  process.exit(1);
}

// Optional comma-separated IP allowlist for /debug. Unset/empty → empty set
// → every caller is denied. Code stays IP-agnostic; rotate via .env.
function parseDebugAllowIps(): ReadonlySet<string> {
  const raw = process.env.DEBUG_ALLOW_IPS;
  if (APP_ENV === 'production') {
    if (raw?.trim()) console.warn('[kcal] DEBUG_ALLOW_IPS is ignored in production');
    return new Set();
  }
  if (raw === undefined) return new Set();
  return new Set(
    raw.split(',').map((s) => s.trim()).filter((s) => s.length > 0),
  );
}

// A configured origin enables OAuth/MCP. Never trust a request Host as issuer.
let PUBLIC_ORIGIN = '';
const rawOrigin = process.env.PUBLIC_ORIGIN?.trim();
if (rawOrigin) {
  try {
    const url = new URL(rawOrigin);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
      || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error();
    PUBLIC_ORIGIN = url.origin;
  } catch {
    console.error('[kcal] PUBLIC_ORIGIN must be an HTTPS origin (local HTTP is allowed), or blank to disable OAuth/MCP');
    process.exit(1);
  }
}

// Optional — tests only. Never set in production. See .env.example.
if (TEST_MODE) {
  console.warn('[kcal] ============================================================');
  console.warn('[kcal] TEST_MODE ON — emails disabled, test auth endpoint open');
  console.warn('[kcal] never use TEST_MODE in production');
  console.warn('[kcal] ============================================================');
}

export const env = {
  APP_ENV,
  CSP_MODE,
  PORT,
  BIND_HOST,
  DATABASE_PATH: process.env.DATABASE_PATH!,
  POSTMARK_SERVER_TOKEN: process.env.POSTMARK_SERVER_TOKEN!,
  POSTMARK_FROM: process.env.POSTMARK_FROM!,
  SESSION_EXPIRY_DAYS: toPositiveInt('SESSION_EXPIRY_DAYS'),
  LOGIN_CODE_EXPIRY_MINUTES: toPositiveInt('LOGIN_CODE_EXPIRY_MINUTES'),
  LOG_LEVEL,
  PUBLIC_ORIGIN,
  TEST_MODE,
  // Empty set when DEBUG_ALLOW_IPS unset → /debug is fully denied (fail-closed).
  DEBUG_ALLOW_IPS: parseDebugAllowIps(),
  // Express `trust proxy` setting. Default 'loopback' is safe for local dev;
  // set trusted proxy addresses/subnets behind a reverse proxy. This string
  // parser does not interpret '1' as Express's numeric one-hop setting.
  TRUST_PROXY: process.env.TRUST_PROXY?.trim() || 'loopback',
} as const;
