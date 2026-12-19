import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

export default defineConfig(({ mode }) => ({
  root: 'playground',
  // Upstream's dev-only checks read process.env.NODE_ENV.
  define: { 'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development') },
  plugins: [solid()],
  server: { port: 5199 },
  resolve: {
    conditions: ['development', 'browser'],
    alias: { 'test-utils': fileURLToPath(new URL('./test/utils.ts', import.meta.url)) },
  },
  test: {
    root: '.',
    environment: 'jsdom',
    // Upstream runs unit tests with `TZ=UTC` (root package.json `test:_unit`).
    env: { TZ: 'UTC' },
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/setup.ts'],
    server: { deps: { inline: [/solid-js/, /@solidjs/] } },
  },
}) as any);
