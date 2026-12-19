// Port of packages/react/src/unstable-use-media-query/index.test.tsx
//
// Dropped upstream cases:
// - 'uses ssrMatchMedia for the server snapshot' and 'uses the client matchMedia result as the
//   server snapshot when noSsr is set': they render with `renderToString`, which needs Solid's
//   server build; the jsdom suite runs the client build.
import { expect, describe, it, vi } from 'vitest';
import { render, screen, flush } from 'test-utils';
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
});
