import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { API_PREFIXES } from './shared/apiPrefixes.js';

// Vite matches the raw URL, including its query. Plain prefix keys also
// forward unrelated pages such as /oauth-callback and /settings-old.
// Match Express's case-insensitive first segment.
const apiRequest = `^(?i:${API_PREFIXES.map(RegExp.escape).join('|')})(?:[/?]|$)`;

export default defineConfig({
  plugins: [preact()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { [apiRequest]: 'http://localhost:3000' },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    license: { fileName: 'licenses/dependencies.txt' },
  },
});
