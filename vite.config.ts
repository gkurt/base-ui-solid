import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import solid from '@solidjs/vite-plugin';
import { playwright } from '@vitest/browser-playwright';
import { renderOnServerCommand, ssrFixturesPlugin } from './test/ssr/ssrFixturesPlugin.ts';

// Port of vitest.shared.mts `getBrowserConfig`: `VITEST_ENV=chromium|firefox|webkit|all-browsers`
// runs the unit suite in a real browser (upstream's default `pnpm test`); unset runs jsdom.
const supportedBrowsers = ['chromium', 'webkit', 'firefox'] as const;
function getBrowserConfig() {
  const environment = process.env.VITEST_ENV;
  let instances;
  if (environment === 'all-browsers') {
    instances = supportedBrowsers.map((browser) => ({ browser }));
  } else if (environment && (supportedBrowsers as readonly string[]).includes(environment)) {
    instances = [{ browser: environment as (typeof supportedBrowsers)[number] }];
  } else {
    return undefined;
  }
  return {
    enabled: true,
    provider: playwright({ contextOptions: { timezoneId: 'UTC' } }),
    screenshotFailures: false,
    headless: true,
    instances,
    // `renderToString` (test/utils.ts) renders `*.fixtures.tsx` components on the server.
    commands: { renderOnServer: renderOnServerCommand },
  };
}

export default defineConfig(({ mode }) => ({
  root: 'playground',
  // Upstream's dev-only checks read process.env.NODE_ENV. Tests use 'test', as upstream's
  // packages/*/vitest.config.mts do; in jsdom `vi.stubEnv` can still change it at runtime.
  define: {
    'process.env.NODE_ENV': JSON.stringify(
      mode === 'production' ? 'production' : mode === 'test' ? 'test' : 'development',
    ),
  },
  // Tests compile the client hydratable, so `renderToString(...).hydrate()` can hydrate what
  // `*.fixtures.tsx` components rendered on the server (test/ssr/ssrFixturesPlugin.ts).
  plugins:
    mode === 'test'
      ? [
          solid({ solid: { hydratable: true } }),
          ssrFixturesPlugin(fileURLToPath(new URL('.', import.meta.url))),
        ]
      : [solid()],
  server: { port: 5199 },
  resolve: {
    conditions: ['development', 'browser'],
    alias: { 'test-utils': fileURLToPath(new URL('./test/utils.ts', import.meta.url)) },
  },
  test: {
    root: '.',
    environment: 'jsdom',
    environmentOptions: { jsdom: { pretendToBeVisual: true, url: 'http://localhost' } },
    browser: getBrowserConfig(),
    // As upstream's vitest.shared.mts: avoid committing tests that influence their own retry.
    retry: process.env.CI ? 1 : 0,
    // Upstream runs unit tests with `TZ=UTC` (root package.json `test:_unit`).
    env: { TZ: 'UTC' },
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    // The browser suites under test/ run on their own configs against a served fixtures app
    // (upstream keeps them in separate vitest projects: `pnpm test:e2e`, `pnpm test:regressions`).
    exclude: [...configDefaults.exclude, 'test/e2e/**', 'test/regressions/**', 'test/screen-reader/**'],
    setupFiles: ['./test/setup.ts'],
    server: { deps: { inline: [/solid-js/, /@solidjs/] } },
  },
}) as any);
