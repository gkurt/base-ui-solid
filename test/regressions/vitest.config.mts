// Port of test/regressions/vitest.config.mts
//
// Upstream registers this file as the `regressions` project of the root vitest.config.mts and merges it
// with vitest.shared.mts. This repo's unit suite is the single config in vite.config.ts (it must
// stay green on a bare `vitest run`, which would otherwise also run this suite without its server),
// so this config stands alone and `test:regressions:run` passes it with `--config` instead of
// `--project regressions`. Of the shared config it keeps what a node-environment Playwright suite uses.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

export default defineConfig({
  root: dirname(fileURLToPath(import.meta.url)),
  test: {
    sequence: {
      hooks: 'list',
    },
    exclude: ['node_modules', 'build', '**/*.spec.*'],
    globals: true,
    environment: 'node',
    testTimeout: (process.env.CIRCLECI === 'true' ? 4 : 2) * 1000, // Circle CI has low-performance CPUs.
    browser: {
      provider: playwright(),
      enabled: false,
      instances: [{ browser: 'chromium' }],
    },
    env: {
      VITEST: 'true',
      VITEST_ENV: 'node',
    },
    // Avoid committing tests that influence their own retry
    retry: process.env.CI ? 1 : 0,
  },
});
