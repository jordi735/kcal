import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { freshUser, MCP_HEADERS } from './mcp-helpers';
import { beginOAuth, clientForm, consentCode, CALLBACK, FULL_SCOPE, ORIGIN, RESOURCE } from './oauth-helpers';
import { withTestDb } from './test-db';

test.use({ storageState: { cookies: [], origins: [] } });

test('[J-566] consent requires a boolean decision and binds both permissions to the code and tokens', async ({ page, request }) => {
  const { token } = await freshUser(page, request, 'consent-choice');
  const oauth = await beginOAuth(page);
  await expect(page.getByRole('button', { name: 'Allow read and write', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Allow read access only', exact: true })).toHaveCount(0);
  const id = new URL(page.url()).searchParams.get('oauth_request');
  const decide = (allow: string | boolean) => page.request.post('/oauth/consent', {
    headers: { Authorization: `Bearer ${token}`, Origin: ORIGIN },
    data: { request: id, allow },
  });
  // An old open tab must never turn a narrower choice into full approval.
  for (const allow of ['read', 'write', 'true']) {
    const response = await decide(allow);
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_request' });
  }

  const code = await consentCode(page, oauth);
  expect((await decide(true)).status()).toBe(400);
  expect(withTestDb(db => db.prepare('SELECT scopes FROM oauth_requests WHERE code_hash = ?')
    .get(createHash('sha256').update(code).digest('hex')))).toEqual({ scopes: FULL_SCOPE });
  expect(await auth(oauth, { serverUrl: RESOURCE, authorizationCode: code })).toBe('AUTHORIZED');
  const tokens = oauth.savedTokens!;
  expect(tokens.scope).toBe(FULL_SCOPE);
  expect(withTestDb(db => db.prepare(`
    SELECT g.scopes AS approved, t.kind, t.scopes FROM oauth_grants g
    JOIN oauth_tokens t ON t.grant_id = g.id WHERE g.client_id = ? ORDER BY t.kind
  `).all(oauth.info!.client_id))).toEqual([
    { approved: FULL_SCOPE, kind: 'access', scopes: FULL_SCOPE },
    { approved: FULL_SCOPE, kind: 'refresh', scopes: FULL_SCOPE },
  ]);
  const list = await request.post('/mcp', {
    headers: { ...MCP_HEADERS, Authorization: `Bearer ${tokens.access_token}` },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  });
  expect(list.status()).toBe(200);
  const { result } = await list.json() as { result: { tools: { name: string }[] } };
  expect(result.tools.map(tool => tool.name)).toEqual(expect.arrayContaining(['get_day', 'create_entries']));
});

test('[J-624] pending read-only requests and approved codes require a fresh connection after deployment', async ({ page, request }) => {
  const { token } = await freshUser(page, request, 'consent-restart');
  const headers = { Authorization: `Bearer ${token}`, Origin: ORIGIN };
  const pending = await beginOAuth(page);
  const allow = page.getByRole('button', { name: 'Allow read and write', exact: true });
  await expect(allow).toBeVisible();
  const id = new URL(page.url()).searchParams.get('oauth_request')!;
  const url = `/oauth/consent?request=${id}`;
  const consent = await page.request.get(url, { headers });
  expect(consent.status()).toBe(200);
  // During a rolling release, the new SPA could still receive an old server's response.
  const legacy = { ...await consent.json(), scopes: ['kcal:read'] };
  await page.route('**/oauth/consent?*', route => route.fulfill({ json: legacy }), { times: 1 });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Start again');
  await expect(allow).toHaveCount(0);

  await page.reload();
  await expect(allow).toBeVisible();
  // Preserve the real cookie and PKCE binding. Only the stored scopes predate deployment.
  const markLegacy = (clientId: string) => {
    expect(withTestDb(db => db.prepare("UPDATE oauth_requests SET scopes = 'kcal:read' WHERE client_id = ?")
      .run(clientId).changes)).toBe(1);
  };
  markLegacy(pending.info!.client_id);
  const decision = page.waitForResponse(response => response.url() === `${ORIGIN}/oauth/consent`
    && response.request().method() === 'POST');
  await allow.tap();
  expect((await decision).status()).toBe(400);
  await expect(page.getByRole('alert')).toContainText('requires read and write access');
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to KCAL' })).toHaveAttribute('href', '/');
  expect(withTestDb(db => db.prepare('SELECT code_hash, user_id FROM oauth_requests WHERE client_id = ?')
    .get(pending.info!.client_id))).toEqual({ code_hash: null, user_id: null });
  const stale = await page.request.get(url, { headers });
  expect(stale.status()).toBe(400);
  expect((await stale.json()).error).toContain('requires read and write access');
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Start again');
  await expect(allow).toHaveCount(0);

  const approved = await beginOAuth(page);
  const code = await consentCode(page, approved);
  markLegacy(approved.info!.client_id);
  const response = await request.post('/token', { form: {
    ...clientForm(approved), grant_type: 'authorization_code', code, code_verifier: approved.verifier,
    redirect_uri: CALLBACK, resource: RESOURCE, scope: FULL_SCOPE,
  } });
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toBe('invalid_grant');
  expect(withTestDb(db => db.prepare('SELECT 1 FROM oauth_grants WHERE client_id IN (?, ?)')
    .all(pending.info!.client_id, approved.info!.client_id))).toEqual([]);
  const retry = await beginOAuth(page);
  const freshCode = await consentCode(page, retry);
  expect(await auth(retry, { serverUrl: RESOURCE, authorizationCode: freshCode })).toBe('AUTHORIZED');
  expect(retry.savedTokens?.scope).toBe(FULL_SCOPE);
});
