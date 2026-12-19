// Port of packages/react/src/toast/positioner/ToastPositioner.test.tsx
//
// Solid: rewritten against `test-utils`; lists are keyed `<For>`.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { For } from 'solid-js';
import { isJSDOM, render, screen, waitFor } from 'test-utils';
import { Toast } from '..';
import type { ToastManagerAddOptions } from '../useToastManager';
import { clock } from '../utils/test-utils';
import { describeConformance } from '../../../test/describeConformance';

const toast: Toast.Root.ToastObject = {
  id: 'test',
  title: 'Toast title',
};

describe('<Toast.Positioner />', () => {
  describeConformance((props) => <Toast.Positioner toast={toast} {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Toast.Provider>{node()}</Toast.Provider>);
    },
  }));

  function AnchoredList() {
    const { toasts } = Toast.useToastManager();
    return (
      <For each={toasts()} keyed={(toastItem) => toastItem.id}>
        {(toastItem) => (
          <Toast.Positioner toast={toastItem()} data-testid={toastItem().id}>
            <Toast.Root toast={toastItem()}>
              <Toast.Title />
            </Toast.Root>
          </Toast.Positioner>
        )}
      </For>
    );
  }

  function AddButton(props: { options?: Partial<ToastManagerAddOptions<any>> }) {
    const { add } = Toast.useToastManager();
    return (
      <button type="button" onClick={() => add({ title: 'title', ...props.options })}>
        add
      </button>
    );
  }

  it.skipIf(isJSDOM)('positions an anchored toast against its anchor element', async () => {
    function App() {
      let anchorRef: HTMLButtonElement | null = null;
      const { add } = Toast.useToastManager();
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
                id: 'anchored',
                title: 'title',
                positionerProps: { anchor: anchorRef, side: 'bottom', sideOffset: 8 },
              })
            }
          >
            anchor
          </button>
          <Toast.Viewport>
            <AnchoredList />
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

    const anchor = screen.getByRole('button', { name: 'anchor' });
    await user.click(anchor);

    const positioner = screen.getByTestId('anchored');
    await waitFor(() => expect(positioner).toHaveAttribute('data-side', 'bottom'));

    const anchorRect = anchor.getBoundingClientRect();
    await waitFor(() => {
      expect(positioner.getBoundingClientRect().top).toBeCloseTo(anchorRect.bottom + 8, 0);
    });
  });

  it('falls back to the viewport when no anchor is provided', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <AnchoredList />
        </Toast.Viewport>
        <AddButton options={{ id: 'unanchored' }} />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'add' }));

    const positioner = screen.getByTestId('unanchored');
    // An unanchored positioner still renders, with the defaults applied.
    expect(positioner).toHaveAttribute('data-side', 'top');
    expect(positioner).toHaveAttribute('data-align', 'center');
    expect(positioner).toHaveTextContent('title');
  });

  it('lets positioner props override the ones carried on the toast', async () => {
    function OverridingList() {
      const { toasts } = Toast.useToastManager();
      return (
        <For each={toasts()} keyed={(toastItem) => toastItem.id}>
          {(toastItem) => (
            <Toast.Positioner toast={toastItem()} data-testid="positioner" side="left">
              <Toast.Root toast={toastItem()}>
                <Toast.Title />
              </Toast.Root>
            </Toast.Positioner>
          )}
        </For>
      );
    }

    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <OverridingList />
        </Toast.Viewport>
        <AddButton options={{ positionerProps: { side: 'bottom', align: 'end' } }} />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'add' }));

    const positioner = screen.getByTestId('positioner');
    expect(positioner).toHaveAttribute('data-side', 'left');
    // Props not set on the element still come from the toast.
    expect(positioner).toHaveAttribute('data-align', 'end');
  });

  describe('--toast-index', () => {
    clock.withFakeTimers();

    it('keeps the DOM index while a toast animates out', async () => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport>
            <AnchoredList />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      manager.add({ id: 'oldest', title: 'oldest' });
      await clock.tickAsync(0);
      manager.add({ id: 'newest', title: 'newest' });
      await clock.tickAsync(0);

      const newest = screen.getByTestId('newest');
      const oldest = screen.getByTestId('oldest');

      expect(newest.style.getPropertyValue('--toast-index')).toBe('0');
      expect(oldest.style.getPropertyValue('--toast-index')).toBe('1');

      manager.close('newest');
      await clock.tickAsync(0);

      // The closing toast is excluded from the visible stack, but it must keep a
      // real index while it animates out rather than collapsing to `-1`.
      expect(newest.style.getPropertyValue('--toast-index')).toBe('0');
      expect(oldest.style.getPropertyValue('--toast-index')).toBe('0');
    });
  });

  it('throws a descriptive error when rendered outside <Toast.Provider>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Toast.Positioner toast={toast} />)).toThrow(
        'useToastManager must be used within <Toast.Provider>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
