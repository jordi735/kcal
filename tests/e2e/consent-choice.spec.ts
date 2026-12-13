import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import { expect, test } from '@playwright/test';
import { freshUser, MCP_HEADERS } from './mcp-helpers';
import { approveOAuth, beginOAuth, BrowserOAuth, clientForm, ORIGIN, RESOURCE } from './oauth-helpers';
import { withTestDb } from './test-db';

test.use({ storageState: { cookies: [], origins: [] } });

test('[J-566] a user can grant read access only when a chat app requests both permissions', async ({ page, request }) => {
  const { token } = await freshUser(page, request, 'consent-choice');
  const oauth = await beginOAuth(page, new BrowserOAuth('none', 'kcal:read kcal:write'));
  const readOnly = page.getByRole('button', { name: 'Allow read access only', exact: true });
  await expect(readOnly).toBeVisible();
  const id = new URL(page.url()).searchParams.get('oauth_request');
  const decide = (allow: string | boolean) => page.request.post('/oauth/consent', {
    headers: { Authorization: `Bearer ${token}`, Origin: ORIGIN },
    data: { request: id, allow },
  });
  expect((await decide('write')).status()).toBe(400);

  await readOnly.tap();
  await page.waitForURL((url) => url.pathname === '/oauth-callback');
  const callback = new URL(page.url());
  expect(callback.searchParams.get('state')).toBe(oauth.stateValue);
  // The pending request was consumed. A second click cannot change the approved scope.
  expect((await decide(true)).status()).toBe(400);
  expect(await auth(oauth, {
    serverUrl: RESOURCE, authorizationCode: callback.searchParams.get('code')!, scope: oauth.requestedScope,
  })).toBe('AUTHORIZED');
  const tokens = oauth.savedTokens!;
  expect(tokens.scope).toBe('kcal:read');
  expect(withTestDb(db => db.prepare(`
    SELECT g.scopes AS approved, t.kind, t.scopes FROM oauth_grants g
    JOIN oauth_tokens t ON t.grant_id = g.id WHERE g.client_id = ? ORDER BY t.kind
  `).all(oauth.info!.client_id))).toEqual([
    { approved: 'kcal:read', kind: 'access', scopes: 'kcal:read' },
    { approved: 'kcal:read', kind: 'refresh', scopes: 'kcal:read' },
  ]);
  const list = await request.post('/mcp', {
    headers: { ...MCP_HEADERS, Authorization: `Bearer ${tokens.access_token}` },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  });
  expect(list.status()).toBe(200);
  const { result } = await list.json() as { result: { tools: { name: string }[] } };
  const names = result.tools.map(tool => tool.name);
  expect(names).toContain('get_day');
  expect(names).not.toContain('create_entries');

  const form = { ...clientForm(oauth), grant_type: 'refresh_token', refresh_token: tokens.refresh_token! };
  const escalation = await request.post('/token', { form: { ...form, scope: oauth.requestedScope } });
  expect(escalation.status()).toBe(400);
  expect((await escalation.json()).error).toBe('invalid_scope');
  const refreshed = await request.post('/token', { form });
  expect(refreshed.status()).toBe(200);
  expect((await refreshed.json()).scope).toBe('kcal:read');

  const read = await beginOAuth(page);
  await expect(page.getByRole('button', { name: 'Allow access', exact: true })).toBeVisible();
  await expect(readOnly).toHaveCount(0);
  await approveOAuth(page, read);
  expect(read.savedTokens?.scope).toBe('kcal:read');
});
