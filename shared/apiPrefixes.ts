// Single source of truth for API path prefixes. Consumers:
//   - server/index.ts — SPA fallback must not swallow unknown API paths
//   - server/log.ts and server/http-security.ts — logs and API response headers
//   - vite.config.ts  — dev proxy forwards these from :5173 to :3000

export const API_PREFIXES = [
  '/auth',
  '/settings',
  '/products',
  '/entries',
  '/weights',
  '/debug',
  '/mcp',
  '/authorize',
  '/token',
  '/register',
  '/revoke',
  '/oauth',
  '/.well-known',
] as const;

export function apiPathPrefix(pathname: string): string | undefined {
  // Express routing is case-insensitive. Return the canonical family for logs.
  const path = pathname.toLowerCase();
  return API_PREFIXES.find(prefix => path === prefix || path.startsWith(prefix + '/'));
}

export function isApiPath(pathname: string): boolean {
  return apiPathPrefix(pathname) !== undefined;
}
