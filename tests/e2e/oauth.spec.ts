import { E2E_DATABASE_PATH } from './test-config';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { extractWWWAuthenticateParams } from '@modelcontextprotocol/sdk/client/auth.js';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { requestSignInCode, submitSignInCode } from './auth-helpers';
import { signInFresh, swipe } from './helpers';
import { runServerFixture } from './server-fixture';
import { freshUser } from './mcp-helpers';
import { withTestDb } from './test-db';
import {
  beginOAuth, approveOAuth, consentCode, connectMcp, BrowserOAuth, clientForm, legacyOAuth,
  ORIGIN, RESOURCE, CALLBACK, FULL_SCOPE,
} from './oauth-helpers';

test.use({ storageState: { cookies: [], origins: [] } });
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

async function loginHere(page: Page, request: APIRequestContext, email: string) {
  await requestSignInCode(page, email, 'tap');
  await submitSignInCode(page, request, email);
  await expect(page.getByRole('button', { name: 'Allow read and write', exact: true })).toBeVisible();
}

async function accessStatus(request: APIRequestContext, token: string) {
  return (await request.post('/mcp', {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  })).status();
}

async function writeToolsVisible(request: APIRequestContext, token: string) {
  const response = await request.post('/mcp', {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  });
  expect(response.status()).toBe(200);
  const { result } = await response.json() as { result: { tools: { annotations?: { readOnlyHint?: boolean } }[] } };
  return result.tools.some((tool) => tool.annotations?.readOnlyHint === false);
}

test('[J-194] OAuth connects public and confidential clients through email login and keeps tokens separate', async ({ browser, request }) => {
  const metadata = await (await request.get('/.well-known/oauth-authorization-server')).json();
  expect(metadata.code_challenge_methods_supported).toEqual(['S256']);
  expect(metadata.token_endpoint_auth_methods_supported).toEqual(['client_secret_post', 'none']);
  const resource = await (await request.get('/.well-known/oauth-protected-resource/mcp')).json();
  expect(resource.resource).toBe(RESOURCE);
  expect(resource.authorization_servers).toEqual([metadata.issuer]);
  for (const method of ['none', 'client_secret_post'] as const) {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const page = await context.newPage();
      const oauth = new BrowserOAuth(method);
      // Client names are untrusted display text, never HTML.
      oauth.clientMetadata.client_name = '<img src=x onerror=alert(1)>';
      await beginOAuth(page, oauth);
      const pendingUrl = page.url();
      await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Get started' })).toHaveCount(0);
      const email = `oauth-${method}-${Date.now()}@test.local`;
      await loginHere(page, request, email);
      expect(page.url()).toBe(pendingUrl);
      await expect(page.getByText(email, { exact: true })).toBeVisible();
      await expect(page.getByText(oauth.clientMetadata.client_name!, { exact: true })).toBeVisible();
      await expect(page.locator('img')).toHaveCount(0);
      await expect(page.getByText('Read', { exact: true })).toBeVisible();
      await expect(page.getByText('Write', { exact: true })).toBeVisible();
      await approveOAuth(page, oauth);
      expect(oauth.savedTokens?.scope).toBe(FULL_SCOPE);
      expect(oauth.savedTokens?.refresh_token).toBeTruthy();
      expect(oauth.info?.client_secret_expires_at).toBe(method === 'none' ? undefined : 0);
      expect(await accessStatus(request, oauth.savedTokens!.access_token)).toBe(200);
      // Connector credentials cannot be used to write to app endpoints.
      const response = await request.put('/settings', {
        headers: { Authorization: `Bearer ${oauth.savedTokens!.access_token}` },
        data: { kcal: 100, protein: 10, carbs: 10, fat: 10 },
      });
      expect(response.status()).toBe(401);
      const session = await page.evaluate(() => localStorage.getItem('kcal_session_token'));
      expect(session).not.toBe(oauth.savedTokens!.access_token);
      expect(await accessStatus(request, session!)).toBe(401);
      const storage = await page.evaluate(() => JSON.stringify(localStorage));
      expect(storage).not.toContain(oauth.savedTokens!.access_token);
      expect(storage).not.toContain(oauth.savedTokens!.refresh_token!);
    } finally { await context.close(); }
  }
});

test('[J-195] OAuth consent binds the browser, supports denial and preserves login context after session expiry', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-consent');
  const session = await page.evaluate(() => localStorage.getItem('kcal_session_token')!);
  const oauth = await beginOAuth(page);
  await expect(page.getByRole('button', { name: 'Allow read and write', exact: true })).toBeVisible();
  const id = new URL(page.url()).searchParams.get('oauth_request')!;
  const headers = { Authorization: `Bearer ${session}`, Origin: ORIGIN };
  // API fixture has no browser-binding cookie, even with the correct app session.
  expect((await request.get(`/oauth/consent?request=${id}`, { headers })).status()).toBe(400);
  expect((await page.request.post('/oauth/consent', {
    headers: { ...headers, Origin: 'https://untrusted.example' }, data: { request: id, allow: true },
  })).status()).toBe(403);
  expect((await page.request.post('/oauth/consent', {
    headers, data: { request: id, allow: 'yes' },
  })).status()).toBe(400);
  const deny = page.getByRole('button', { name: 'Deny', exact: true });
  await page.route('**/oauth/consent', route => route.fulfill({
    status: 503, json: { error: 'Temporarily unavailable. Try again.' },
  }), { times: 1 });
  await deny.tap();
  await expect(page.getByRole('alert')).toContainText('Try again');
  await expect(page.getByRole('button', { name: 'Allow read and write', exact: true })).toBeEnabled();
  await deny.tap();
  await page.waitForURL((url) => url.pathname === '/oauth-callback');
  expect(new URL(page.url()).searchParams.get('error')).toBe('access_denied');
  expect(new URL(page.url()).searchParams.get('state')).toBe(oauth.stateValue);
  expect((await page.request.post('/oauth/consent', { headers, data: { request: id, allow: true } })).status()).toBe(400);

  const next = await beginOAuth(page);
  await expect(page.getByRole('button', { name: 'Allow read and write', exact: true })).toBeVisible();
  const pendingUrl = page.url();
  await page.evaluate(() => localStorage.setItem('kcal_session_token', 'expired-session'));
  await page.reload();
  await expect(page.getByPlaceholder('you@example.com')).toBeVisible();
  expect(page.url()).toBe(pendingUrl);
  await loginHere(page, request, `oauth-relogin-${Date.now()}@test.local`);
  await approveOAuth(page, next);
  expect(await accessStatus(request, next.savedTokens!.access_token)).toBe(200);

  await beginOAuth(page);
  await expect(page.getByRole('button', { name: 'Allow read and write', exact: true })).toBeVisible();
  const expiredId = new URL(page.url()).searchParams.get('oauth_request')!;
  const db = new Database(E2E_DATABASE_PATH);
  try { db.prepare('UPDATE oauth_requests SET expires_at = 0 WHERE id_hash = ?').run(digest(expiredId)); }
  finally { db.close(); }
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('expired');
  await expect(page.getByRole('button', { name: 'Allow read and write', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to KCAL' })).toHaveAttribute('href', '/');
});

test('[J-196] OAuth rejects unsafe registrations, mismatched PKCE, callbacks and resources, and reused codes', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-validation');
  const oauth = await beginOAuth(page);
  for (const changes of [
    { token_endpoint_auth_method: 'client_secret_basic' },
    { token_endpoint_auth_method: undefined },
    { redirect_uris: ['https://example.com/callback#fragment'] },
    { redirect_uris: ['http://example.com/callback'] },
    { grant_types: ['client_credentials'] },
  ]) {
    const response = await request.post('/register', { data: { ...oauth.clientMetadata, ...changes } });
    expect(response.status()).toBe(400);
  }
  for (const [key, value] of [
    ['redirect_uri', 'https://untrusted.example/callback'],
    ['resource', 'https://untrusted.example/mcp'],
    ['code_challenge_method', 'plain'],
    ['code_challenge', ''],
  ]) {
    const url = new URL(oauth.authorizationUrl!);
    url.searchParams.set(key!, value!);
    const response = await request.get(url.href, { maxRedirects: 0 });
    expect([400, 302]).toContain(response.status());
    if (response.status() === 302) {
      const callback = new URL(response.headers()['location']!);
      expect(callback.origin).toBe(ORIGIN);
      expect(callback.pathname).toBe('/oauth-callback');
      expect(callback.searchParams.get('error')).toBeTruthy();
    }
  }
  const code = await consentCode(page, oauth);
  const form = {
    ...clientForm(oauth), grant_type: 'authorization_code', code,
    code_verifier: oauth.verifier, redirect_uri: CALLBACK, resource: RESOURCE,
  };
  const other = await (await request.post('/register', { data: oauth.clientMetadata })).json();
  for (const changes of [
    { code_verifier: 'x'.repeat(43) }, { code_verifier: '' },
    { redirect_uri: `${CALLBACK}/other` }, { resource: 'https://untrusted.example/mcp' },
    { client_id: other.client_id },
  ]) {
    expect((await request.post('/token', { form: { ...form, ...changes } })).status()).toBe(400);
  }
  const attempts = await Promise.all([request.post('/token', { form }), request.post('/token', { form })]);
  expect(attempts.map((response) => response.status()).sort()).toEqual([200, 400]);
  const exchanged = attempts.find((response) => response.status() === 200)!;
  expect((await request.post('/token', { form })).status()).toBe(400);
  expect(await accessStatus(request, (await exchanged.json()).access_token)).toBe(200);
  const malformed = await request.post('/token', {
    headers: { 'Content-Type': 'application/json' }, data: '{"client_secret":"do-not-echo",broken}',
  });
  expect(malformed.status()).toBe(400);
  expect(await malformed.json()).toEqual({ error: 'invalid_json' });

  const expired = await beginOAuth(page);
  const expiredCode = await consentCode(page, expired);
  const db = new Database(E2E_DATABASE_PATH);
  try { db.prepare('UPDATE oauth_requests SET expires_at = 0 WHERE code_hash = ?').run(digest(expiredCode)); }
  finally { db.close(); }
  expect((await request.post('/token', { form: {
    ...clientForm(expired), grant_type: 'authorization_code', code: expiredCode,
    code_verifier: expired.verifier, redirect_uri: CALLBACK, resource: RESOURCE,
  } })).status()).toBe(400);
});

test('[J-623] registration and authorization require both scopes and omission prompts for both', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-scope');
  const oauth = await beginOAuth(page);
  const register = (scope?: string) => request.post('/register', { data: { ...oauth.clientMetadata, scope } });
  const authorization = new URL(oauth.authorizationUrl!);
  for (const scope of ['', 'kcal:read', 'kcal:write', 'kcal:read unsupported', FULL_SCOPE + ' extra']) {
    const registration = await register(scope);
    expect(registration.status()).toBe(400);
    expect((await registration.json()).error).toBe('invalid_client_metadata');
    authorization.searchParams.set('scope', scope);
    const response = await request.get(authorization.href, { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    const callback = new URL(response.headers()['location']!);
    expect(callback.origin + callback.pathname).toBe(CALLBACK);
    expect(callback.searchParams.get('state')).toBe(oauth.stateValue);
    expect(callback.searchParams.get('error')).toBe('invalid_scope');
    expect(callback.searchParams.has('code')).toBe(false);
  }

  for (const scope of [undefined, 'kcal:write kcal:read kcal:write']) {
    const registration = await register(scope);
    expect(registration.status()).toBe(201);
    oauth.info = await registration.json();
    expect(oauth.info).toMatchObject({ scope: FULL_SCOPE });
    authorization.searchParams.set('client_id', oauth.info!.client_id);
    if (scope === undefined) authorization.searchParams.delete('scope');
    else authorization.searchParams.set('scope', scope);
    await page.goto(authorization.href);
    await expect(page.getByText('requires read and write access.', { exact: false })).toBeVisible();
    await expect(page.getByText('Write', { exact: true })).toBeVisible();
    await approveOAuth(page, oauth);
    expect(oauth.savedTokens!.scope).toBe(FULL_SCOPE);
    expect(await writeToolsVisible(request, oauth.savedTokens!.access_token)).toBe(true);
  }
});

test('[J-197] OAuth rotates refresh tokens, revokes replayed grants and rejects expired credentials', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-refresh');
  const oauth = await beginOAuth(page, new BrowserOAuth('client_secret_post'));
  await approveOAuth(page, oauth);
  const original = oauth.savedTokens!;
  const form = { ...clientForm(oauth), grant_type: 'refresh_token', refresh_token: original.refresh_token! };
  for (const changes of [{ scope: 'kcal:write' }, { scope: 'kcal:read' }, { resource: 'https://untrusted.example/mcp' }, { client_secret: 'wrong' }]) {
    expect((await request.post('/token', { form: { ...form, ...changes } })).status()).toBe(400);
  }
  const response = await request.post('/token', { form });
  expect(response.status()).toBe(200);
  const rotated = await response.json();
  expect(rotated.refresh_token).not.toBe(original.refresh_token);
  expect(await accessStatus(request, rotated.access_token)).toBe(200);
  expect((await request.post('/token', { form })).status()).toBe(400);
  expect(await accessStatus(request, rotated.access_token)).toBe(401);
  expect(await accessStatus(request, original.access_token)).toBe(401);

  const next = await beginOAuth(page);
  await approveOAuth(page, next);
  const token = next.savedTokens!.access_token;
  const other = await (await request.post('/register', { data: next.clientMetadata })).json();
  expect((await request.post('/revoke', { form: { client_id: other.client_id, token } })).status()).toBe(200);
  expect(await accessStatus(request, token)).toBe(200);
  expect((await request.post('/revoke', { form: { ...clientForm(next), token: 'unknown' } })).status()).toBe(200);
  expect((await request.post('/revoke', { form: { ...clientForm(next), token } })).status()).toBe(200);
  expect(await accessStatus(request, token)).toBe(401);
  expect((await request.post('/token', { form: {
    ...clientForm(next), grant_type: 'refresh_token', refresh_token: next.savedTokens!.refresh_token!,
  } })).status()).toBe(400);

  const expired = await beginOAuth(page);
  await approveOAuth(page, expired);
  const db = new Database(E2E_DATABASE_PATH);
  try {
    db.prepare('UPDATE oauth_tokens SET expires_at = 0 WHERE hash = ?').run(digest(expired.savedTokens!.access_token));
    expect(await accessStatus(request, expired.savedTokens!.access_token)).toBe(401);
    db.prepare('UPDATE oauth_grants SET expires_at = 0 WHERE id = (SELECT grant_id FROM oauth_tokens WHERE hash = ?)')
      .run(digest(expired.savedTokens!.refresh_token!));
  } finally { db.close(); }
  expect((await request.post('/token', { form: {
    ...clientForm(expired), grant_type: 'refresh_token', refresh_token: expired.savedTokens!.refresh_token!,
  } })).status()).toBe(400);
});

test('[J-198] OAuth clients and hashed credentials survive a backend restart', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-restart');
  const connection = await connectMcp(page, new BrowserOAuth('client_secret_post'));
  await connection.mcp.close();
  const tokens = connection.oauth.savedTokens!;
  const directory = await mkdtemp(path.join(tmpdir(), 'kcal-oauth-restart-'));
  const dbPath = path.join(directory, 'app.db');
  const db = new Database(E2E_DATABASE_PATH, { readonly: true });
  try {
    const rows = JSON.stringify(db.prepare('SELECT * FROM oauth_tokens').all());
    expect(rows).not.toContain(tokens.access_token);
    expect(rows).not.toContain(tokens.refresh_token!);
    await db.backup(dbPath);
  } finally { db.close(); }
  try {
    const child = runServerFixture(new URL('./fixtures/oauth-restart.ts', import.meta.url), dbPath, {
      PUBLIC_ORIGIN: ORIGIN, LOG_LEVEL: 'warn',
      TEST_CLIENT_ID: connection.oauth.info!.client_id,
      TEST_ACCESS_TOKEN: tokens.access_token, TEST_REFRESH_TOKEN: tokens.refresh_token!,
    });
    expect(child.status, child.stderr).toBe(0);
    expect(JSON.parse(child.stdout)).toEqual({ registered: true, sameUser: true,
      beforeScopes: ['kcal:read', 'kcal:write'], afterScopes: ['kcal:read', 'kcal:write'] });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('[J-211] OAuth advertises both scopes and requires explicit read and write consent', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-write-consent');
  // Claude and other discovery clients prefer the initial challenge's scope over metadata.
  const challenge = await request.post('/mcp');
  expect(challenge.status()).toBe(401);
  const params = extractWWWAuthenticateParams(new Response(null, { headers: challenge.headers() }));
  expect(params.resourceMetadataUrl?.href).toBe(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`);
  const metadata = await (await request.get('/.well-known/oauth-authorization-server')).json();
  const resource = await (await request.get('/.well-known/oauth-protected-resource/mcp')).json();
  expect(metadata.scopes_supported).toEqual(['kcal:read', 'kcal:write']);
  expect(resource.scopes_supported).toEqual(['kcal:read', 'kcal:write']);
  for (const method of ['none', 'client_secret_post'] as const) {
    // Discovery must override an older client's read-only fallback for DCR and authorization.
    const oauth = await beginOAuth(page, new BrowserOAuth(method, 'kcal:read'), params);
    expect(oauth.info).toMatchObject({ scope: FULL_SCOPE });
    expect(oauth.authorizationUrl?.searchParams.get('scope')).toBe(FULL_SCOPE);
    await expect(page.getByText('to KCAL requires read and write access.', { exact: false })).toBeVisible();
    await expect(page.getByText('Read', { exact: true })).toBeVisible();
    await expect(page.getByText('Write', { exact: true })).toBeVisible();
    await expect(page.getByText(new URL(CALLBACK).host, { exact: true })).toBeVisible();
    await expect(page.getByText('weigh-ins, including notes and bathroom details.')).toBeVisible();
    await expect(page.getByText('Add, edit, and delete food entries, groups, and saved or temporary foods.', { exact: true })).toBeVisible();
    await expect(page.getByText('Changing a food’s nutrition updates past totals. Deleting a food or group also deletes its linked entries.', { exact: true })).toBeVisible();
    await expect(page.getByText('Your data cannot be changed through this connection.', { exact: true })).toHaveCount(0);
    const id = new URL(page.url()).searchParams.get('oauth_request')!;
    const session = await page.evaluate(() => localStorage.getItem('kcal_session_token')!);
    const consent = await page.request.get(`/oauth/consent?request=${id}`, {
      headers: { Authorization: `Bearer ${session}`, Origin: ORIGIN },
    });
    expect((await consent.json()).scopes).toEqual(['kcal:read', 'kcal:write']);
    await approveOAuth(page, oauth);
    expect(oauth.savedTokens!.scope).toBe(FULL_SCOPE);
    expect(await writeToolsVisible(request, oauth.savedTokens!.access_token)).toBe(true);
    // Even write-enabled connector credentials remain separate from app sessions.
    expect((await request.post('/products', {
      headers: { Authorization: `Bearer ${oauth.savedTokens!.access_token}` }, data: {},
    })).status()).toBe(401);
  }
});

test('[J-556] short screens can scroll to both OAuth decisions for read and write access', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-scroll');
  await page.setViewportSize({ width: 320, height: 568 });
  const allow = page.getByRole('button', { name: 'Allow read and write', exact: true });
  const deny = page.getByRole('button', { name: 'Deny', exact: true });

  for (const decision of ['deny', 'allow']) {
    const oauth = await beginOAuth(page);
    await expect(deny).toBeVisible();
    // A locator tap would scroll even an overflow-hidden ancestor into position.
    await swipe(page, page.locator('body'), -360);
    await expect(deny).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button')).toHaveCount(2);
    await expect(allow).toBeInViewport({ ratio: 1 });

    if (decision === 'deny') {
      await deny.tap();
      await page.waitForURL((url) => url.pathname === '/oauth-callback');
      expect(new URL(page.url()).searchParams.get('error')).toBe('access_denied');
    } else {
      await approveOAuth(page, oauth);
      expect(oauth.savedTokens?.scope).toBe(FULL_SCOPE);
    }
  }
});

test('[J-212] OAuth reconnects legacy clients without upgrading or extending existing credentials', async ({ page, request }) => {
  const { user } = await freshUser(page, request, 'oauth-reconnect');
  const { oauth: original, expiresAt } = legacyOAuth(user.id);
  const originalTokens = original.savedTokens!;
  expect(original.info).toMatchObject({ scope: 'kcal:read' });

  const reconnect = new BrowserOAuth();
  reconnect.info = original.info;
  await beginOAuth(page, reconnect);
  await expect(page.getByText('Add, edit, and delete food entries, groups, and saved or temporary foods.', { exact: true })).toBeVisible();
  await approveOAuth(page, reconnect);
  expect(reconnect.info!.client_id).toBe(original.info!.client_id);
  expect(reconnect.savedTokens!.scope).toBe(FULL_SCOPE);
  expect(await writeToolsVisible(request, reconnect.savedTokens!.access_token)).toBe(true);
  expect(await writeToolsVisible(request, originalTokens.access_token)).toBe(false);

  // An old registration's scope must not serve as the default for a fresh request.
  const omitted = new URL(reconnect.authorizationUrl!);
  omitted.searchParams.delete('scope');
  await page.goto(omitted.href);
  await expect(page.getByText('requires read and write access.')).toBeVisible();
  await page.getByRole('button', { name: 'Deny', exact: true }).tap();
  await page.waitForURL(url => url.pathname === '/oauth-callback');
  expect(new URL(page.url()).searchParams.get('error')).toBe('access_denied');

  const oldRefresh = { ...clientForm(original), grant_type: 'refresh_token', refresh_token: originalTokens.refresh_token! };
  const escalation = await request.post('/token', { form: { ...oldRefresh, scope: FULL_SCOPE } });
  expect(escalation.status()).toBe(400);
  expect((await escalation.json()).error).toBe('invalid_scope');
  const refreshed = await request.post('/token', { form: oldRefresh });
  expect(refreshed.status()).toBe(200);
  const readTokens = await refreshed.json();
  expect(readTokens.scope).toBe('kcal:read');
  expect(await writeToolsVisible(request, readTokens.access_token)).toBe(false);

  expect(withTestDb(db => db.prepare('SELECT expires_at FROM oauth_tokens WHERE hash = ?')
    .get(digest(readTokens.refresh_token)))).toEqual({ expires_at: expiresAt });
  const explicit = await request.post('/token', { form: {
    ...oldRefresh, refresh_token: readTokens.refresh_token, scope: 'kcal:read',
  } });
  expect(explicit.status()).toBe(200);
  expect((await explicit.json()).scope).toBe('kcal:read');
  expect(await writeToolsVisible(request, reconnect.savedTokens!.access_token)).toBe(true);
});

test('[J-213] OAuth refresh blocks narrowing and preserves previously narrowed tokens on full grants', async ({ page, request }) => {
  await signInFresh(page, request, 'oauth-narrow-scope');
  const oauth = await beginOAuth(page, new BrowserOAuth('client_secret_post'));
  await approveOAuth(page, oauth);
  const original = oauth.savedTokens!;
  const form = { ...clientForm(oauth), grant_type: 'refresh_token' };
  const refresh = async (refreshToken: string, scope?: string) => request.post('/token', {
    form: { ...form, refresh_token: refreshToken, ...(scope === undefined ? {} : { scope }) },
  });

  const unchanged = await refresh(original.refresh_token!);
  expect(unchanged.status()).toBe(200);
  const both = await unchanged.json();
  expect(both.scope).toBe(FULL_SCOPE);
  expect(await writeToolsVisible(request, both.access_token)).toBe(true);
  for (const scope of ['', 'kcal:read', 'kcal:write', 'kcal:read unsupported']) {
    const invalid = await refresh(both.refresh_token, scope);
    expect(invalid.status()).toBe(400);
    expect((await invalid.json()).error).toBe('invalid_scope');
  }
  const rotated = await refresh(both.refresh_token, 'kcal:write kcal:read');
  expect(rotated.status()).toBe(200);
  const read = await rotated.json();
  expect(read.scope).toBe(FULL_SCOPE);
  // Simulate a rotation that narrowed only these two tokens before deployment.
  expect(withTestDb(db => db.prepare("UPDATE oauth_tokens SET scopes = 'kcal:read' WHERE hash IN (?, ?)")
    .run(digest(read.access_token), digest(read.refresh_token)).changes)).toBe(2);
  expect(await writeToolsVisible(request, read.access_token)).toBe(false);
  expect(await writeToolsVisible(request, original.access_token)).toBe(true);
  expect(await writeToolsVisible(request, both.access_token)).toBe(true);

  const escalation = await refresh(read.refresh_token, FULL_SCOPE);
  expect(escalation.status()).toBe(400);
  expect((await escalation.json()).error).toBe('invalid_scope');
  const descendant = await refresh(read.refresh_token);
  expect(descendant.status()).toBe(200);
  const next = await descendant.json();
  expect(next.scope).toBe('kcal:read');
  expect(await writeToolsVisible(request, next.access_token)).toBe(false);
  const restored = await refresh(next.refresh_token, FULL_SCOPE);
  expect(restored.status()).toBe(400);
  expect((await restored.json()).error).toBe('invalid_scope');

  // Replay still revokes every access token, including earlier write tokens.
  expect((await refresh(read.refresh_token)).status()).toBe(400);
  for (const token of [original.access_token, both.access_token, read.access_token, next.access_token]) {
    expect(await accessStatus(request, token)).toBe(401);
  }
});

test('[J-625] tokens with more permissions than their grant fail access and refresh', async ({ page, request }) => {
  const { user } = await freshUser(page, request, 'oauth-grant-limit');
  const { oauth } = legacyOAuth(user.id);
  const { access_token, refresh_token } = oauth.savedTokens!;
  const refreshHash = digest(refresh_token!);
  // The schema constrains the two scope columns independently.
  const setScopes = (scopes: string) => withTestDb(db => db.prepare('UPDATE oauth_tokens SET scopes = ? WHERE hash IN (?, ?)')
    .run(scopes, digest(access_token), refreshHash).changes);
  const form = { ...clientForm(oauth), grant_type: 'refresh_token', refresh_token: refresh_token! };
  expect(setScopes(FULL_SCOPE)).toBe(2);
  expect(await accessStatus(request, access_token)).toBe(401);
  const response = await request.post('/token', { form });
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toBe('invalid_scope');
  expect(setScopes('kcal:read')).toBe(2);
  expect(await writeToolsVisible(request, access_token)).toBe(false);
  expect((await request.post('/token', { form })).status()).toBe(200);
});

test('[J-214] OAuth migration preserves legacy scopes and the server rejects preexisting read-only codes', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'kcal-oauth-scope-migration-'));
  const dbPath = path.join(directory, 'legacy.db');
  const migration = '006_add_oauth_scopes.sql';
  const clientId = 'legacy-scope-client';
  const access = 'legacy-scope-access';
  const refresh = 'legacy-scope-refresh';
  const code = 'legacy-scope-code';
  try {
    const legacy = new Database(dbPath);
    try {
      legacy.pragma('foreign_keys = ON');
      legacy.exec('CREATE TABLE schema_migrations (filename TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
      const previous = (await readdir('server/migrations')).filter((name) => name.endsWith('.sql') && name < migration).sort();
      for (const filename of previous) {
        legacy.exec(await readFile(path.join('server/migrations', filename), 'utf8'));
        legacy.prepare('INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)').run(filename, Date.now());
      }
      const user = Number(legacy.prepare('INSERT INTO users (email, created_at) VALUES (?, ?)')
        .run('legacy-scope@test.local', Date.now()).lastInsertRowid);
      const client = { ...new BrowserOAuth('none', 'kcal:read').clientMetadata, client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000) };
      legacy.prepare('INSERT INTO oauth_clients (id, metadata) VALUES (?, ?)').run(clientId, JSON.stringify(client));
      const expiry = Date.now() + 86_400_000;
      const insertRequest = legacy.prepare(`INSERT INTO oauth_requests
        (id_hash, browser_hash, client_id, redirect_uri, challenge, resource, expires_at, user_id, code_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      insertRequest.run('legacy-pending', 'browser', clientId, CALLBACK, 'challenge', RESOURCE, expiry, null, null);
      insertRequest.run('legacy-approved', 'browser', clientId, CALLBACK, 'challenge', RESOURCE, expiry, user, digest(code));
      legacy.prepare('INSERT INTO oauth_grants (id, user_id, client_id, resource, expires_at) VALUES (?, ?, ?, ?, ?)')
        .run('legacy-grant', user, clientId, RESOURCE, expiry);
      const insertToken = legacy.prepare('INSERT INTO oauth_tokens (hash, grant_id, kind, expires_at) VALUES (?, ?, ?, ?)');
      insertToken.run(digest(access), 'legacy-grant', 'access', expiry);
      insertToken.run(digest(refresh), 'legacy-grant', 'refresh', expiry);
    } finally { legacy.close(); }

    const child = runServerFixture(new URL('./fixtures/oauth-legacy-scopes.ts', import.meta.url), dbPath, {
      PUBLIC_ORIGIN: ORIGIN, LOG_LEVEL: 'warn',
      TEST_CLIENT_ID: clientId, TEST_ACCESS_TOKEN: access, TEST_REFRESH_TOKEN: refresh,
      TEST_CODE: code, TEST_CALLBACK: CALLBACK, TEST_RESOURCE: RESOURCE, TEST_MIGRATION: migration,
    });
    expect(child.status, child.stderr).toBe(0);
    expect(JSON.parse(child.stdout)).toEqual({
      clientScope: 'kcal:read', before: ['kcal:read'], after: ['kcal:read'], approved: 'kcal:read',
      pending: 'kcal:read', applied: true, sameUser: true, tokenScopes: ['kcal:read'], grantScopes: ['kcal:read'],
    });
  } finally { await rm(directory, { recursive: true, force: true }); }
});
