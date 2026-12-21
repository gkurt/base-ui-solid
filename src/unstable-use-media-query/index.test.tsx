// Port of packages/react/src/unstable-use-media-query/index.test.tsx
// Solid: the server-rendered cases use index.fixtures.tsx, where the `ssrMatchMedia`/`matchMedia`
// stand-ins live (functions can't be passed to the server render). One case checks that hydration
// starts from the server snapshot and then follows the client's `matchMedia`.
import { expect, describe, it, vi } from 'vitest';
import { render, renderToString, screen, flush, waitFor } from 'test-utils';
import { NoSsrProbe, SsrMatchMediaProbe } from './index.fixtures';
import { useMediaQuery } from '.';

function createMatchMedia(initialMatches: boolean) {
  const listeners = new Set<() => void>();
  const mediaQueryList = {
    matches: initialMatches,
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.delete(listener);
    }),
  };
  const matchMedia = vi.fn(() => mediaQueryList) as unknown as typeof window.matchMedia;

  return {
    matchMedia,
    listeners,
    setMatches(matches: boolean) {
      mediaQueryList.matches = matches;
      listeners.forEach((listener) => listener());
    },
  };
}

describe('useMediaQuery', () => {
  function Test(props: { query: string; options: useMediaQuery.Options }) {
    const matches = useMediaQuery(() => props.query, props.options);
    return <span data-testid="result">{String(matches())}</span>;
  }

  it('returns defaultMatches when matchMedia is unavailable', () => {
    render(() => <Test query="(min-width: 600px)" options={{ matchMedia: null! }} />);

    expect(screen.getByTestId('result')).toHaveTextContent('false');

    render(() => (
      <Test query="(min-width: 600px)" options={{ matchMedia: null!, defaultMatches: true }} />
    ));

    expect(screen.getAllByTestId('result')[1]).toHaveTextContent('true');
  });

  it('subscribes to the provided matchMedia and updates on change', () => {
    const media = createMatchMedia(false);

    const { unmount } = render(() => (
      <Test query="@media (min-width: 600px)" options={{ matchMedia: media.matchMedia }} />
    ));

    expect(media.matchMedia).toHaveBeenCalledWith('(min-width: 600px)');
    expect(screen.getByTestId('result')).toHaveTextContent('false');

    media.setMatches(true);
    flush();

    expect(screen.getByTestId('result')).toHaveTextContent('true');

    unmount();

    expect(media.listeners.size).toBe(0);
  });

  it('uses ssrMatchMedia for the server snapshot', async () => {
    await renderToString(SsrMatchMediaProbe, { query: '(min-width: 600px)' });

    expect(screen.getByTestId('ssr-query')).toHaveTextContent('(min-width: 600px)');
    expect(screen.getByTestId('result')).toHaveTextContent('true');
  });

  it('uses the client matchMedia result as the server snapshot when noSsr is set', async () => {
    const { container: withNoSsr } = await renderToString(NoSsrProbe, {
      query: '(min-width: 600px)',
      noSsr: true,
    });

    expect(withNoSsr.firstElementChild).toHaveTextContent('true');

    const { container: withoutNoSsr } = await renderToString(NoSsrProbe, {
      query: '(min-width: 600px)',
    });

    expect(withoutNoSsr.firstElementChild).toHaveTextContent('false');
  });

  it('hydrates with the server snapshot, then follows matchMedia', async () => {
    const { container, hydrate } = await renderToString(NoSsrProbe, {
      query: '(min-width: 600px)',
    });
    expect(container.firstElementChild).toHaveTextContent('false');

    hydrate();

    await waitFor(() => {
      expect(container.firstElementChild).toHaveTextContent('true');
    });
  });
});
