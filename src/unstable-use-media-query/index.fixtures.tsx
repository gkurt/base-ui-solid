// Solid-only: server-rendered components for index.test.tsx (see test/ssr/ssrFixturesPlugin.ts).
// Functions can't be passed to the server render, so the `ssrMatchMedia`/`matchMedia` stand-ins
// live here; the first one renders the query it was called with.
import { useMediaQuery } from '.';

export function SsrMatchMediaProbe(props: { query: string }) {
  let calledWith: string | undefined;
  const matches = useMediaQuery(() => props.query, {
    ssrMatchMedia: (query) => {
      calledWith = query;
      return { matches: true };
    },
  });
  return (
    <div>
      <span data-testid="result">{String(matches())}</span>
      <span data-testid="ssr-query">{calledWith}</span>
    </div>
  );
}

export function NoSsrProbe(props: { query: string; noSsr?: boolean }) {
  const matches = useMediaQuery(() => props.query, {
    matchMedia: (() => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia,
    defaultMatches: false,
    get noSsr() {
      return props.noSsr;
    },
  });
  return <span data-testid="result">{String(matches())}</span>;
}
