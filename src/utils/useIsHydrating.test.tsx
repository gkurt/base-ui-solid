// Port of packages/react/src/utils/useIsHydrating.test.tsx
// Solid: `TestComponent` is in useIsHydrating.fixtures.tsx, so it can be rendered on the server.
import { expect, describe, it } from 'vitest';
import { render, renderToString, screen, waitFor } from 'test-utils';
import { TestComponent } from './useIsHydrating.fixtures';

describe('useIsHydrating', () => {
  it('returns false for client-only mounts', () => {
    render(() => <TestComponent />);

    expect(screen.getByTestId('value')).toHaveTextContent('false');
  });

  it('returns true before hydration for server-rendered markup', async () => {
    await renderToString(TestComponent);

    expect(screen.getByTestId('value')).toHaveTextContent('true');
  });

  it('switches to false after hydration completes', async () => {
    const { hydrate } = await renderToString(TestComponent);

    expect(screen.getByTestId('value')).toHaveTextContent('true');

    hydrate();

    await waitFor(() => {
      expect(screen.getByTestId('value')).toHaveTextContent('false');
    });
  });
});
