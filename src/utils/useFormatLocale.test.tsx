// Port of packages/react/src/utils/useFormatLocale.test.tsx
// Solid: the hook returns an accessor; the server render runs in another process, so the cases
// read the rendered locale instead of collecting every render's value.
import { expect, describe, it } from 'vitest';
import { render, renderToString, screen, waitFor } from 'test-utils';
import { FormatLocaleProbe } from './useFormatLocale.fixtures';

describe('useFormatLocale', () => {
  it('returns the runtime locale on the first client-only render', () => {
    render(() => <FormatLocaleProbe />);

    expect(screen.getByTestId('locale')).toHaveTextContent('undefined');
  });

  it.each([
    { name: 'en-US until hydrated without a locale', locale: undefined, hydrated: 'undefined' },
    { name: 'the passed locale while hydrating', locale: 'fr-FR', hydrated: 'fr-FR' },
  ])('returns $name', async ({ locale, hydrated }) => {
    const hydrating = locale ?? 'en-US';

    const { hydrate } = await renderToString(FormatLocaleProbe, locale ? { locale } : {});
    expect(screen.getByTestId('locale')).toHaveTextContent(hydrating);

    hydrate();
    await waitFor(() => {
      expect(screen.getByTestId('locale')).toHaveTextContent(hydrated);
    });
  });
});
