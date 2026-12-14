import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { E2E_ORIGIN } from './test-config';
import { runServerFixture, serverFixtureEnvironment } from './server-fixture';
import type { BindingResult } from './fixtures/security-binding';

type HttpResult = { status: number; headers: Record<string, string>; body: string };
type RuntimeResult = {
  debug: HttpResult;
  errors: Record<string, HttpResult>;
  sensitive: Record<string, HttpResult>;
  static: { html: HttpResult; asset: HttpResult; worker: HttpResult };
  unexpected: HttpResult;
  recovered: HttpResult;
  externalRequests: number;
};

// One disposable real application process per worker, shared only as immutable
// result data. It never reads .env, suite auth state, or the shared test database.
let runtime: RuntimeResult | undefined;
let runtimeDiagnostics = '';
function productionRuntime(): RuntimeResult {
  if (runtime !== undefined) return runtime;
  const child = runServerFixture(new URL('./fixtures/security-production-http.ts', import.meta.url), ':memory:', {
    APP_ENV: 'production', TEST_MODE: 'false', LOG_LEVEL: 'debug',
    DEBUG_ALLOW_IPS: '127.0.0.1,::1', TRUST_PROXY: 'loopback',
    SECURITY_DETAIL: 'private-diagnostic-marker-7f91',
  }, { timeoutMs: 20_000 });
  expect(child.status, child.stderr || child.stdout).toBe(0);
  const line = child.stdout.split('\n').find((value) => value.startsWith('SECURITY_RESULT '));
  expect(line, child.stdout).toBeDefined();
  runtimeDiagnostics = child.stdout.split('\n').filter((value) => !value.startsWith('SECURITY_RESULT ')).join('\n') + child.stderr;
  runtime = JSON.parse(line!.slice('SECURITY_RESULT '.length)) as RuntimeResult;
  expect(runtime.externalRequests).toBe(0);
  return runtime;
}

async function rejectedEnvironment(overrides: Record<string, string>, expectedDiagnostic: RegExp): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'kcal-production-guard-'));
  const database = join(directory, 'not-created', 'app.db');
  try {
    const child = runServerFixture(new URL('./fixtures/security-production-env.ts', import.meta.url), database,
      overrides, { timeoutMs: 8000 });
    expect(child.status, child.stderr || child.stdout).toBe(1);
    expect(child.stderr).toMatch(expectedDiagnostic);
    expect(existsSync(join(directory, 'not-created'))).toBe(false);
    expect(existsSync(database)).toBe(false);
    expect(child.stdout).not.toContain('SECURITY_DB_OPENED');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function privateHeaders(response: HttpResult, label: string): void {
  expect(response.headers['cache-control'], label).toMatch(/(?:^|[,\s])no-store(?:$|[,\s])/);
  expect(response.headers['x-content-type-options'], label).toBe('nosniff');
  expect(response.headers['x-frame-options'], label).toBe('DENY');
  expect(response.headers['referrer-policy'], label).toBe('strict-origin-when-cross-origin');
}

test('[J-523] production and development test mode are rejected before creating the database', async () => {
  await rejectedEnvironment({ APP_ENV: 'production', TEST_MODE: 'true' }, /TEST_MODE/);
  await rejectedEnvironment({ APP_ENV: 'development', TEST_MODE: 'true' }, /TEST_MODE/);
});

test('[J-524] missing or blank app mode fails closed and unknown modes are rejected', async () => {
  await rejectedEnvironment({ SECURITY_OMIT_APP_ENV: 'true', TEST_MODE: 'true' }, /TEST_MODE/);
  await rejectedEnvironment({ APP_ENV: '', TEST_MODE: 'true' }, /TEST_MODE/);
  await rejectedEnvironment({ APP_ENV: 'produciton', TEST_MODE: 'false' }, /APP_ENV/);
});

test('[J-545] bind addresses accept IP literals and reject invalid values before database creation', async () => {
  for (const value of ['localhost', '127.0.0.1:4201', '[::1]', 'https://127.0.0.1', '127.0.0.1/8', '999.1.1.1']) {
    await rejectedEnvironment({ BIND_HOST: value }, /BIND_HOST/);
  }
  for (const value of [undefined, '', '   ', '127.0.0.1', ' 127.0.0.1 ', '0.0.0.0', '::1', '::', '2001:db8::1']) {
    const child = runServerFixture(new URL('./fixtures/security-production-env.ts', import.meta.url), ':memory:',
      value === undefined ? {} : { BIND_HOST: value }, { timeoutMs: 8000 });
    expect(child.status, child.stderr || child.stdout).toBe(0);
    expect(child.stdout).toContain('SECURITY_BIND_HOST ' + JSON.stringify(value?.trim() || null));
    expect(child.stdout).toContain('SECURITY_DB_OPENED');
  }
});

test('[J-546] configured loopback binding is used while unset and blank retain Node defaults', () => {
  const bind = (host?: string): BindingResult => {
    const child = runServerFixture(new URL('./fixtures/security-binding.ts', import.meta.url), ':memory:', {
      APP_ENV: 'production', TEST_MODE: 'false', ...(host === undefined ? {} : { BIND_HOST: host }),
    }, { timeoutMs: 8000 });
    expect(child.status, child.stderr || child.stdout).toBe(0);
    const line = child.stdout.split('\n').find(value => value.startsWith('SECURITY_BINDING '));
    expect(line, child.stdout).toBeDefined();
    const result = JSON.parse(line!.slice('SECURITY_BINDING '.length)) as BindingResult;
    expect(result.status).toBe(401);
    return result;
  };
  expect(bind('127.0.0.1')).toMatchObject({ address: '127.0.0.1', family: 'IPv4' });
  const defaultBinding = bind();
  expect(['::', '0.0.0.0']).toContain(defaultBinding.address);
  expect(bind('  ')).toEqual(defaultBinding);
  // IPv6 may be disabled by the host. Its literal is validated independently;
  // exercise its actual loopback socket when Node's default confirms support.
  if (defaultBinding.family === 'IPv6') {
    expect(bind('::1')).toMatchObject({ address: '::1', family: 'IPv6' });
  }
});

test('[J-525] production debug is unavailable even to an explicitly allowlisted caller', () => {
  const { debug } = productionRuntime();
  expect(debug.status).toBe(404);
  expect(debug.body).not.toContain('private-debug-user@example.test');
  expect(debug.body).not.toContain('<table');
  privateHeaders(debug, 'debug');
});

test('[J-526] production debug-level email logs never contain the live sign-in code', () => {
  const child = runServerFixture(new URL('./fixtures/security-production-email.ts', import.meta.url), ':memory:', {
    APP_ENV: 'production', TEST_MODE: 'false', LOG_LEVEL: 'debug',
  }, { timeoutMs: 10_000 });
  expect(child.status, child.stderr || child.stdout).toBe(0);
  expect(child.stdout).toContain('SECURITY_EMAIL_DELIVERED');
  expect(child.stdout + child.stderr).not.toContain('726495');
});

test('[J-527] parser authorization and unknown-API errors retain privacy and security headers', () => {
  const { errors } = productionRuntime();
  expect(errors['json']!.status).toBe(400);
  expect(JSON.parse(errors['json']!.body)).toEqual({ error: 'invalid_json' });
  expect(errors['oversized']!.status).toBe(413);
  expect(errors['unauthorized']!.status).toBe(401);
  expect(errors['missing']!.status).toBe(404);
  expect(errors['mixedCaseMissing']!.status).toBe(404);
  for (const [name, response] of Object.entries(errors)) privateHeaders(response, name);
});

test('[J-528] authenticated and credential responses are not stored while static assets stay cacheable', () => {
  const result = productionRuntime();
  for (const [name, response] of Object.entries(result.sensitive)) {
    expect(response.status, name).toBe(200);
    privateHeaders(response, name);
  }
  expect(result.static.html.status).toBe(200);
  expect(result.static.asset.status).toBe(200);
  expect(result.static.asset.headers['cache-control']).toMatch(/\bimmutable\b/);
  expect(result.static.asset.headers['cache-control']).not.toMatch(/\bno-store\b/);
  expect(result.static.worker.status).toBe(200);
  expect(result.static.worker.headers['cache-control']).toMatch(/\bno-cache\b/);
});

test('[J-529] unexpected server errors expose only a generic failure and preserve later requests', () => {
  const { unexpected, recovered } = productionRuntime();
  expect(unexpected.status).toBe(500);
  expect(JSON.parse(unexpected.body)).toEqual({ error: 'internal_error' });
  expect(unexpected.body).not.toContain('private-diagnostic-marker-7f91');
  expect(unexpected.body).not.toMatch(/Error:|at .*\.ts|SELECT|credential=/);
  privateHeaders(unexpected, 'unexpected error');
  for (const detail of ['private-diagnostic-marker-7f91', 'private-parser-marker',
    'private-path-marker', 'private-query-marker', 'private-header-marker']) {
    expect(runtimeDiagnostics).not.toContain(detail);
  }
  expect(recovered.status).toBe(200);
  privateHeaders(recovered, 'recovered settings');
});

test('[J-594] the shared test server stays on loopback with explicit test settings', async ({ request }, testInfo) => {
  const { webServer } = testInfo.config;
  expect(webServer?.env).toMatchObject({
    BIND_HOST: '127.0.0.1', PUBLIC_ORIGIN: E2E_ORIGIN, TEST_MODE: 'true',
    TRUST_PROXY: 'loopback', DEBUG_ALLOW_IPS: '', CSP_MODE: 'enforce',
  });
  expect(new URL(E2E_ORIGIN).hostname).toBe(webServer?.env?.BIND_HOST);
  const response = await request.get('/');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
});

test('[J-596] reject an out-of-range listener port before opening the database', async () => {
  await rejectedEnvironment({ PORT: '65536' }, /PORT/);
  const child = runServerFixture(new URL('./fixtures/security-production-env.ts', import.meta.url), ':memory:', {
    PORT: '65535',
  });
  expect(child.status, child.stdout + child.stderr).toBe(0);
});

test('[J-594] isolated fixtures do not inherit application configuration from the shell', () => {
  const previous = process.env;
  const exported = {
    BIND_HOST: '::1', CSP_MODE: 'report-only', TRUST_PROXY: 'uniquelocal', DEBUG_ALLOW_IPS: '::1',
  };
  try {
    process.env = { ...previous, ...exported };
    const environment = serverFixtureEnvironment(':memory:');
    for (const key of Object.keys(exported)) expect(environment[key], key).toBeUndefined();
  } finally {
    process.env = previous;
  }
});
