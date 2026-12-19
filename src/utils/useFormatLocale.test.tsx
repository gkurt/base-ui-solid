// Port of packages/react/src/utils/useFormatLocale.test.tsx
// Dropped: 'returns en-US until hydrated without a locale' and 'returns the passed locale while
// hydrating' (`renderToString` + `hydrate`: SSR and React hydration; the port has no hydration
// hook, see useFormatLocale.ts).
import { expect, describe, it } from 'vitest';
import { render } from 'test-utils';
import { useFormatLocale } from './useFormatLocale';

describe('useFormatLocale', () => {
  it('returns the runtime locale on the first client-only render', () => {
    const locales: Array<Intl.LocalesArgument | undefined> = [];

    function TestComponent() {
      locales.push(useFormatLocale(undefined));
      return null;
    }

    render(() => <TestComponent />);

    expect(locales).toEqual([undefined]);
  });
});
