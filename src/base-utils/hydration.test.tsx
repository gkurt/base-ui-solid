// Port of packages/utils/src/hydration.test.tsx
// Solid: the probes are in hydration.fixtures.tsx, so they can be rendered on the server. The
// 'React 17 paths' cases are dropped (React-only), and one case checks the switch after hydration.
import { describe, expect, it } from 'vitest';
import { render, renderToString, screen, waitFor } from 'test-utils';
import { HydratedProbe, HydratingProbe } from './hydration.fixtures';

describe('hydration', () => {
  describe('useIsHydrated', () => {
    it('reports hydrated once mounted on the client', () => {
      render(() => <HydratedProbe />);

      expect(screen.getByTestId('hydrated')).toHaveTextContent('yes');
    });

    it('does not report hydrated while rendering on the server', async () => {
      await renderToString(HydratedProbe);

      expect(screen.getByTestId('hydrated')).toHaveTextContent('no');
    });

    it('reports hydrated once hydration is over', async () => {
      const { hydrate } = await renderToString(HydratedProbe);
      hydrate();

      await waitFor(() => {
        expect(screen.getByTestId('hydrated')).toHaveTextContent('yes');
      });
    });
  });

  describe('useIsHydrating', () => {
    it('does not report hydrating for a client-only mount', () => {
      render(() => <HydratingProbe />);

      expect(screen.getByTestId('hydrating')).toHaveTextContent('no');
    });

    it('reports hydrating while rendering on the server', async () => {
      const { warnings } = await renderToString(HydratingProbe);

      expect(screen.getByTestId('hydrating')).toHaveTextContent('yes');
      expect(warnings).toEqual([]);
    });
  });
});
