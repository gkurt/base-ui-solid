import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

export default defineConfig({
  root: 'playground',
  plugins: [solid()],
  server: { port: 5199 },
  resolve: {
    conditions: ['development', 'browser'],
    alias: { 'test-utils': fileURLToPath(new URL('./test/utils.ts', import.meta.url)) },
  },
  test: {
    root: '.',
    environment: 'jsdom',
    include: ['src/**/*.test.tsx'],
    setupFiles: ['./test/setup.ts'],
    server: { deps: { inline: [/solid-js/, /@solidjs/] } },
  },
} as any);
