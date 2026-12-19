// Port of packages/react/src/toast/arrow/ToastArrow.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Errored, For } from 'solid-js';
import { isJSDOM, render, screen, waitFor } from 'test-utils';
import { Toast } from '..';
import { describeConformance } from '../../../test/describeConformance';

const toast: Toast.Root.ToastObject = {
  id: 'test',
  title: 'Toast title',
};

describe('<Toast.Arrow />', () => {
  describeConformance((props) => <Toast.Arrow {...props} />, () => ({
    refInstanceof: window.Element,
    render(node) {
      return render(() => (
        <Toast.Provider>
          <Toast.Positioner toast={toast}>{node()}</Toast.Positioner>
        </Toast.Provider>
      ));
    },
  }));

  it.skipIf(isJSDOM)('mirrors the resolved side of its positioner', async () => {
    function App() {
      let anchorRef: HTMLButtonElement | null = null;
      const { add, toasts } = Toast.useToastManager();
      return (
        <>
          <button
            type="button"
            ref={(element) => {
              anchorRef = element;
            }}
            style={{
              position: 'absolute',
              top: '200px',
              left: '100px',
              width: '80px',
              height: '20px',
            }}
            onClick={() =>
              add({
                title: 'title',
                positionerProps: { anchor: anchorRef, side: 'bottom' },
              })
            }
          >
            anchor
          </button>
          <Toast.Viewport>
            <For each={toasts()} keyed={(toastItem) => toastItem.id}>
              {(toastItem) => (
                <Toast.Positioner toast={toastItem()}>
                  <Toast.Root toast={toastItem()}>
                    <Toast.Arrow data-testid="arrow" />
                    <Toast.Title />
                  </Toast.Root>
                </Toast.Positioner>
              )}
            </For>
          </Toast.Viewport>
        </>
      );
    }

    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <App />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'anchor' }));

    const arrow = screen.getByTestId('arrow');
    await waitFor(() => expect(arrow).toHaveAttribute('data-side', 'bottom'));
    expect(arrow).toHaveAttribute('aria-hidden', 'true');
  });

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
  it('throws a descriptive error when rendered outside <Toast.Positioner>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Toast.Provider>
          <Errored
            fallback={(error) => (
              <span data-testid="error">
                {String(typeof error === 'function' ? error() : error)}
              </span>
            )}
          >
            <Toast.Arrow />
          </Errored>
        </Toast.Provider>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'ToastPositionerContext is missing. ToastPositioner parts must be placed within <Toast.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
