// Port of packages/react/src/dialog/portal/DialogPortal.test.tsx
// Solid: `React.Suspense`/`React.lazy` become `Loading`/`lazy`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Errored, lazy, Loading, type Component } from 'solid-js';
import { Dialog } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<Dialog.Portal />', () => {
  describeConformance((props) => <Dialog.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Dialog.Root open>{node()}</Dialog.Root>);
    },
  }));

  portalConformanceTests({
    render,
    exhaustive: true,
    createComponent: (props) => (
      <Dialog.Root open>
        <Dialog.Portal {...props.portal}>
          <Dialog.Popup data-testid="popup">{props.children}</Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ),
  });

  it('throws a descriptive error when a portaled part is rendered without <Dialog.Portal>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Dialog.Root open>
            <Dialog.Viewport />
          </Dialog.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('<Dialog.Portal> is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('Suspense integration', () => {
    // Issue #3695
    it('should not throw "Maximum update depth exceeded" when Suspense boundary is outside Portal', async () => {
      function createLazyComponent() {
        let resolvePromise: ((value: { default: Component }) => void) | null = null;
        const promise = new Promise<{ default: Component }>((resolve) => {
          resolvePromise = resolve;
        });

        return {
          LazyComponent: lazy(() => promise),
          resolve(value: { default: Component }) {
            if (!resolvePromise) {
              throw new Error('Lazy message resolver not initialized.');
            }
            resolvePromise(value);
          },
        };
      }

      const { LazyComponent, resolve } = createLazyComponent();

      render(() => (
        <Loading fallback="Loading…">
          <Dialog.Root open>
            <Dialog.Portal>
              <Dialog.Popup>
                <LazyComponent />
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </Loading>
      ));

      // Solid: a `Loading` boundary shows no fallback for content pending inside a `Portal` (the
      // pending DOM isn't the boundary's own output), so upstream's 'Loading…' check becomes the
      // popup content being absent until the lazy component resolves.
      expect(screen.queryByText('Greetings')).toBe(null);
      resolve({ default: () => <p>Greetings</p> });
      expect(await screen.findByText('Greetings')).not.toBe(null);
    });
  });
});
