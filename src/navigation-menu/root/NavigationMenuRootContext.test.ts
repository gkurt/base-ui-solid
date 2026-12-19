// Port of packages/react/src/navigation-menu/root/NavigationMenuRootContext.test.ts
//
// Solid: a context has no `displayName`; its debug name is the `name` option of `createContext`,
// read back as the description of the context's `id` symbol (empty when no name is given).
import { afterEach, expect, vi, describe, it } from 'vitest';
import { isJSDOM } from '../../base-utils/testUtils';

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

  it.skipIf(!isJSDOM)('omits the display name in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();

    const { NavigationMenuRootContext } = await import('./NavigationMenuRootContext');
    expect(NavigationMenuRootContext.id.description).toBe('');
  });
});
