import { E2E_ORIGIN } from './test-config';
import { expect, type Page } from '@playwright/test';
import { auth, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import { createHash, randomBytes } from 'node:crypto';
import { withTestDb } from './test-db';

export const ORIGIN = E2E_ORIGIN;
export const RESOURCE = `${ORIGIN}/mcp`;
export const CALLBACK = `${ORIGIN}/oauth-callback`;
export const FULL_SCOPE = 'kcal:read kcal:write';

// Exercise the real SDK's discovery, DCR, PKCE, code exchange and token usage.
export class BrowserOAuth implements OAuthClientProvider {
  redirectUrl = CALLBACK;
  clientMetadata: OAuthClientMetadata;
  info: OAuthClientInformationMixed | undefined;
  savedTokens: OAuthTokens | undefined;
  authorizationUrl: URL | undefined;
  verifier = '';
  stateValue = randomBytes(16).toString('hex');
  constructor(method: 'none' | 'client_secret_post' = 'none', public requestedScope = FULL_SCOPE) {
    this.clientMetadata = {
      client_name: 'KCAL test connector', redirect_uris: [CALLBACK],
      token_endpoint_auth_method: method, scope: requestedScope,
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
    };
  }
  state() { return this.stateValue; }
  clientInformation() { return this.info; }
  saveClientInformation(info: OAuthClientInformationMixed) { this.info = info; }
  tokens() { return this.savedTokens; }
  saveTokens(tokens: OAuthTokens) { this.savedTokens = tokens; }
  redirectToAuthorization(url: URL) { this.authorizationUrl = url; }
  saveCodeVerifier(verifier: string) { this.verifier = verifier; }
  codeVerifier() { return this.verifier; }
}

export async function beginOAuth(page: Page, oauth = new BrowserOAuth(),
  challenge?: { scope?: string; resourceMetadataUrl?: URL }) {
  const options = challenge ?? { scope: oauth.requestedScope };
  expect(await auth(oauth, { serverUrl: RESOURCE, ...options })).toBe('REDIRECT');
  await page.route(`${CALLBACK}?**`, (route) => route.fulfill({ contentType: 'text/html', body: 'Connected' }));
  await page.goto(oauth.authorizationUrl!.href);
  return oauth;
}

export async function consentCode(page: Page, oauth: BrowserOAuth) {
  await expect(page.getByRole('heading', { name: 'Connect to KCAL' })).toBeVisible();
  await page.getByRole('button', { name: 'Allow read and write', exact: true }).tap();
  await page.waitForURL((url) => url.pathname === '/oauth-callback');
  const callback = new URL(page.url());
  expect(callback.searchParams.get('state')).toBe(oauth.stateValue);
  return callback.searchParams.get('code')!;
}

export async function approveOAuth(page: Page, oauth: BrowserOAuth) {
  const code = await consentCode(page, oauth);
  expect(await auth(oauth, { serverUrl: RESOURCE, authorizationCode: code, scope: oauth.requestedScope })).toBe('AUTHORIZED');
  return code;
}

async function openMcp(oauth: BrowserOAuth) {
  const mcp = new Client({ name: 'kcal-e2e', version: '1.0.0' });
  // The SDK's optional Transport fields conflict under exactOptionalPropertyTypes.
  await mcp.connect(new StreamableHTTPClientTransport(new URL(RESOURCE), { authProvider: oauth }) as Transport);
  // Cache advertised output schemas so the SDK validates subsequent tool results.
  await mcp.listTools();
  return mcp;
}

export async function connectMcp(page: Page, oauth = new BrowserOAuth()) {
  await beginOAuth(page, oauth);
  const code = await approveOAuth(page, oauth);
  return { mcp: await openMcp(oauth), oauth, code };
}

// Model a client and grant already on disk before KCAL required both permissions.
// Make all MCP calls and token exchanges through the normal HTTP endpoints.
export function legacyOAuth(userId: number) {
  const oauth = new BrowserOAuth('none', 'kcal:read');
  const nonce = () => randomBytes(32).toString('base64url');
  const now = Date.now();
  const expiresAt = now + 86_400_000;
  const client = { ...oauth.clientMetadata, client_id: nonce(), client_id_issued_at: Math.floor(now / 1000) };
  const grantId = nonce();
  const access = nonce();
  const refresh = nonce();
  withTestDb(db => db.transaction(() => {
    db.prepare('INSERT INTO oauth_clients (id, metadata) VALUES (?, ?)').run(client.client_id, JSON.stringify(client));
    db.prepare(`INSERT INTO oauth_grants (id, user_id, client_id, resource, expires_at, scopes)
      VALUES (?, ?, ?, ?, ?, 'kcal:read')`).run(grantId, userId, client.client_id, RESOURCE, expiresAt);
    const insert = db.prepare(`INSERT INTO oauth_tokens (hash, grant_id, kind, expires_at, scopes)
      VALUES (?, ?, ?, ?, 'kcal:read')`);
    insert.run(createHash('sha256').update(access).digest('hex'), grantId, 'access', now + 3_600_000);
    insert.run(createHash('sha256').update(refresh).digest('hex'), grantId, 'refresh', expiresAt);
  })());
  oauth.info = client;
  oauth.savedTokens = { access_token: access, refresh_token: refresh, token_type: 'Bearer', scope: 'kcal:read' };
  return { oauth, expiresAt };
}

export async function connectLegacyMcp(userId: number) {
  const { oauth } = legacyOAuth(userId);
  return { mcp: await openMcp(oauth), oauth };
}

export function clientForm(oauth: BrowserOAuth): Record<string, string> {
  return {
    client_id: oauth.info!.client_id,
    ...(oauth.info?.client_secret ? { client_secret: oauth.info.client_secret } : {}),
  };
}
