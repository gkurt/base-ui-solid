import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  root: 'playground',
  plugins: [solid()],
  server: { port: 5199 },
  resolve: { conditions: ['development', 'browser'] },
  test: {
    root: '.',
    environment: 'jsdom',
    include: ['src/**/*.test.tsx'],
    setupFiles: ['./test/setup.ts'],
    server: { deps: { inline: [/solid-js/] } },
  },
} as any);
