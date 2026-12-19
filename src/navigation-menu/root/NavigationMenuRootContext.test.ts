// Port of packages/react/src/navigation-menu/root/NavigationMenuRootContext.test.ts
//
// Solid: a context has no `displayName`; its debug name is the `name` option of `createContext`,
// read back as the description of the context's `id` symbol (empty when no name is given).
// 'omits the display name in production' is `skipIf(!isJSDOM)` upstream (the browser build
// replaces `process.env.NODE_ENV` at build time). Here vite.config.ts `define`s it for jsdom too
// (see src/env.d.ts), so `vi.stubEnv` cannot reach it and the case is skipped in both
// environments, as in src/base-utils/formatErrorMessage.test.ts.
import { afterEach, expect, vi, describe, it } from 'vitest';

describe('NavigationMenuRootContext', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('sets a development display name', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.resetModules();

    const { NavigationMenuRootContext } = await import('./NavigationMenuRootContext');
    expect(NavigationMenuRootContext.id.description).toBe('NavigationMenuRootContext');
  });

  it.skip('omits the display name in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();

    const { NavigationMenuRootContext } = await import('./NavigationMenuRootContext');
    expect(NavigationMenuRootContext.id.description).toBe('');
  });
});
