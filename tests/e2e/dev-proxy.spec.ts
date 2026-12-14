import { expect, test } from '@playwright/test';
import { API_PREFIXES, apiPathPrefix } from '../../shared/apiPrefixes';

test('[J-612] development proxy routes agree with production at API path boundaries', async () => {
  const { default: config } = await import('../../vite.config');
  const patterns = Object.keys(config.server?.proxy ?? {});
  for (const prefix of API_PREFIXES) {
    for (const url of [prefix, prefix + '?page=1', prefix + '/items?q=test', prefix.toUpperCase() + '/x']) {
      expect.soft(apiPathPrefix(new URL(url, 'http://localhost').pathname), url).toBe(prefix);
      expect.soft(forwarded(url), url).toBe(true);
    }
    for (const url of [prefix + '-old', prefix + 'ish']) {
      expect.soft(apiPathPrefix(url), url).toBeUndefined();
      expect.soft(forwarded(url), url).toBe(false);
    }
  }
  expect(forwarded('/xwell-known')).toBe(false);

  function forwarded(url: string) {
    // Vite tests the raw request URL including the query. Only keys that
    // start with ^ are regexes. Its other keys match any string prefix.
    return patterns.some(key => key.startsWith('^') ? new RegExp(key).test(url) : url.startsWith(key));
  }
});
