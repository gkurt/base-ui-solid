// Port of packages/react/src/popover/popup/PopoverPopup.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`, `setProps` and component
// state become signals, `clock.tick` becomes `vi.advanceTimersByTime` + `flush()`. The
// `toBeVisible()` checks wait for positioning (Floating UI settles over more microtasks than
// `flushMicrotasks` drains here). The 'conformance' block (element, ref, class, style, render
// function) stays alongside `describeConformance`. `popupFocusConformanceTests` (shared suite in
// `test/`) runs under 'non-modal' / 'modal' at the end of the top-level describe.
// Dropped:
// - 'focuses the popup when the active element becomes display:none' (`skipIf(isJSDOM)`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect, Errored } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor, within } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Toolbar } from '../../toolbar';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { popupFocusConformanceTests } from '../../../test/popupFocusConformanceTests';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

// user-event dispatches native events; Solid's writes become visible after a flush.
function setupUser(options?: Parameters<typeof userEvent.setup>[0]) {
  const user = userEvent.setup(options);
  return {
    async click(element: Element) {
      await user.click(element);
      flush();
    },
    async keyboard(keys: string) {
      await user.keyboard(keys);
      flush();
    },
    async tab(options?: { shift?: boolean }) {
      await user.tab(options);
      flush();
    },
  };
}

describe('<Popover.Popup />', () => {
  describeConformance((props) => <Popover.Popup {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>{node()}</Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('conformance', () => {
    function renderPopup(props: Popover.Popup.Props) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popup" {...props} />
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderPopup({ ref });
      const popup = screen.getByTestId('popup');
      expect(popup).toBeInstanceOf(window.HTMLDivElement);
      expect(ref).toHaveBeenCalledWith(popup);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderPopup({
        class: (state) => (state.open ? `is-open-${state.side}` : 'is-closed'),
        style: { color: 'red' },
      });
      const popup = screen.getByTestId('popup');
      expect(popup).toHaveClass('is-open-bottom');
      expect(popup.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderPopup({
        render: (props, state) => <section {...props} data-state-open={String(state.open)} />,
      });
      const popup = screen.getByTestId('popup');
      expect(popup.tagName).toBe('SECTION');
      expect(popup).toHaveAttribute('data-state-open', 'true');
    });
  });

  it('throws a descriptive error when rendered outside <Popover.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Popover.Popup />)).toThrow(
        'PopoverRootContext is missing. Popover parts must be placed within <Popover.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('throws a descriptive error when rendered outside <Popover.Positioner>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: the Root renders its children inside its own owner, so the error reaches the
      // nearest error boundary instead of escaping `render`.
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Popover.Root open>
            <Popover.Portal>
              <Popover.Popup />
            </Popover.Portal>
          </Popover.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'PopoverPositionerContext is missing. PopoverPositioner parts must be placed within <Popover.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('should render the children', () => {
    render(() => (
      <Popover.Root open>
        <Popover.Trigger>Trigger</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup>Content</Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    expect(screen.getByText('Content')).not.toBe(null);
  });

  describe('prop: id', () => {
    it('keeps the generated id when undefined', async () => {
      const user = setupUser();
      render(() => (
        <Popover.Root>
          <Popover.Trigger>Open</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup id={undefined} />
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await user.click(trigger);

      const popup = await screen.findByRole('dialog');
      expect(popup.id).not.toBe('');
      expect(trigger).toHaveAttribute('aria-controls', popup.id);
    });
  });

  describe('focus return', () => {
    it('shows the focus ring of the trigger after a keyboard close when a keepMounted popup reopens before focus returns', async () => {
      function App() {
        const [open, setOpen] = signal(false);
        const [reopenOnClose, setReopenOnClose] = signal(false);

        // React runs the parent's layout effect after the popup's own effects; Solid runs effects in
        // creation order, so the effect lives in a component rendered after the Root (PORTING.md).
        function ReopenOnClose() {
          createEffect(
            () => [open(), reopenOnClose()] as const,
            ([isOpen, reopen]) => {
              if (!isOpen && reopen) {
                setReopenOnClose(false);
                // React commits the close before this layout effect's update; Solid would apply both
                // writes in one flush, so the popup would never close. Reopen in the next flush.
                queueMicrotask(() => {
                  setOpen(true);
                  flush();
                });
              }
            },
          );
          return null;
        }

        return (
          <>
          <Popover.Root open={open()} onOpenChange={(next) => setOpen(next)}>
            <Popover.Trigger>Open</Popover.Trigger>
            <Popover.Portal keepMounted>
              <Popover.Positioner>
                <Popover.Popup>
                  <button onClick={() => setReopenOnClose(true)}>Reopen on close</button>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <ReopenOnClose />
          </>
        );
      }

      const user = setupUser();
      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Open' });
      await user.click(trigger);
      const reopen = await screen.findByRole('button', { name: 'Reopen on close' });
      await waitFor(() => {
        expect(reopen).toHaveFocus();
      });
      fireEvent.click(reopen);
      const focusSpy = vi.spyOn(trigger, 'focus');

      await user.keyboard('[Escape]');

      await waitFor(() => {
        expect(focusSpy).toHaveBeenCalledTimes(1);
      });
      expect((focusSpy.mock.lastCall?.[0] as any)?.focusVisible).toBe(true);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });
  });

  describe('Tab order', () => {
    it('skips the content of a closed keepMounted popup', async () => {
      function App() {
        const [container, setContainer] = signal<HTMLDivElement | null>(null);
        return (
          <div>
            <Popover.Root>
              <Popover.Trigger>Open</Popover.Trigger>
              <Popover.Portal keepMounted container={container()}>
                <Popover.Positioner>
                  <Popover.Popup>
                    <button>Inside</button>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
            {/* Puts the popup between the trigger and the next element in DOM order. */}
            <div ref={setContainer} />
            <button>After</button>
          </div>
        );
      }

      const user = setupUser();
      render(() => <App />);
      await flushMicrotasks();
      const trigger = screen.getByText('Open');

      trigger.focus();
      flush();
      await user.tab();
      expect(screen.getByText('After')).toHaveFocus();

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByText('Inside')).toHaveFocus();
      });
      // Tabbing out of a non-modal popover closes it.
      await user.tab();
      expect(screen.getByText('After')).toHaveFocus();
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
      });

      await user.tab({ shift: true });
      expect(trigger).toHaveFocus();
    });

    describe('inside an iframe', () => {
      it.each([
        {
          name: 'moves focus from the end of the popup to the element after the trigger on Tab',
          keys: '[Tab][Tab]',
          to: 'After',
        },
        {
          name: 'moves focus from the start of the popup back to the trigger on Shift+Tab',
          keys: '{Shift>}[Tab]{/Shift}',
          to: 'Open',
        },
      ])('$name', async ({ keys, to }) => {
        const iframe = document.createElement('iframe');
        document.body.append(iframe);
        const iframeDocument = iframe.contentDocument!;
        const container = iframeDocument.createElement('div');
        iframeDocument.body.append(container);

        try {
          render(
            () => (
              <div>
                <a href="#">Before</a>
                <Popover.Root>
                  <Popover.Trigger>Open</Popover.Trigger>
                  <Popover.Portal container={container}>
                    <Popover.Positioner>
                      <Popover.Popup>
                        <a href="#">First</a>
                        <a href="#">Last</a>
                      </Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
                <a href="#">After</a>
              </div>
            ),
            { container },
          );
          const view = within(iframeDocument.body);
          // The default `user` is bound to the top-level document.
          const user = setupUser({ document: iframeDocument });

          await user.click(view.getByText('Open'));
          // `toHaveFocus` reads the focus of the top-level document.
          await waitFor(() => {
            expect(iframeDocument.activeElement).toBe(view.getByText('First'));
          });
          await user.keyboard(keys);

          expect(iframeDocument.activeElement).toBe(view.getByText(to));
        } finally {
          iframe.remove();
        }
      });
    });
  });

  describe('openOnHover: delay + click', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(async () => {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });

    it('returns focus to the trigger if opened by click before the hover delay completes', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={300}>
            Open
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>
                <Popover.Close>Close</Popover.Close>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Open');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      vi.advanceTimersByTime(100);
      flush();

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByText('Close')).not.toBe(null);

      vi.advanceTimersByTime(1000);
      flush();
      await flushMicrotasks();

      fireEvent.click(screen.getByText('Close'));
      await flushMicrotasks();

      expect(trigger).toHaveFocus();
    });
  });

  describe('inside a toolbar', () => {
    function ToolbarPopover(props: { children: () => JSX.Element; portalInsideToolbar?: boolean }) {
      const [container, setContainer] = signal<HTMLDivElement | null>(null);
      return (
        <Toolbar.Root>
          <Toolbar.Button>First</Toolbar.Button>
          <Popover.Root>
            <Toolbar.Button render={(buttonProps) => <Popover.Trigger {...(buttonProps as any)} />}>
              Open
            </Toolbar.Button>
            <Popover.Portal container={props.portalInsideToolbar ? container() : undefined}>
              <Popover.Positioner>
                <Popover.Popup>{props.children()}</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Toolbar.Button>Last</Toolbar.Button>
          <div ref={setContainer} />
        </Toolbar.Root>
      );
    }

    // The popup still bubbles React events up to `Toolbar.Root`, whose composite handler would
    // move the roving highlight and pull focus out of the open popup. A portal container inside
    // the toolbar also puts the popup in its DOM.
    it.each([
      { name: 'portaled outside the toolbar', portalInsideToolbar: false },
      { name: 'portaled inside the toolbar', portalInsideToolbar: true },
    ])(
      'does not relay composite keys from the popup to the toolbar when $name',
      async ({ portalInsideToolbar }) => {
        const user = setupUser();
        render(() => (
          <ToolbarPopover portalInsideToolbar={portalInsideToolbar}>
            {() => <button type="button">Inside</button>}
          </ToolbarPopover>
        ));

        // The toolbar itself still navigates with the same key, so a passing assertion below can't
        // come from an inert toolbar.
        await user.keyboard('[Tab]');
        expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
        await user.keyboard('[ArrowRight]');
        await flushMicrotasks();
        const trigger = screen.getByRole('button', { name: 'Open' });
        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });

        await user.keyboard('[Enter]');
        const insideButton = await screen.findByRole('button', { name: 'Inside' });
        await waitFor(() => {
          expect(insideButton).toHaveFocus();
        });

        await user.keyboard('[ArrowRight]');
        await flushMicrotasks();

        expect(insideButton).toHaveFocus();
        expect(screen.getByRole('button', { name: 'Last' })).not.toHaveFocus();
      },
    );

    // Shielding the toolbar must not disable the keys inside the popup: only propagation is
    // stopped, so native caret movement in popup content keeps working.
    it('keeps composite keys working inside the popup content', async () => {
      const user = setupUser();
      render(() => <ToolbarPopover>{() => <input value="ab" />}</ToolbarPopover>);

      await user.click(screen.getByRole('button', { name: 'Open' }));

      const input = (await screen.findByRole('textbox')) as HTMLInputElement;
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      input.setSelectionRange(0, 0);
      flush();
      await user.keyboard('[ArrowRight]');

      expect(input.selectionStart).toBe(1);
      expect(screen.getByRole('button', { name: 'Last' })).not.toHaveFocus();
    });
  });
  describe.each([
    { name: 'non-modal', modal: false },
    { name: 'modal', modal: true },
  ])('$name', ({ modal }) => {
    popupFocusConformanceTests({
      focusTrap: modal,
      restoreFocus: 'popup',
      // The current trigger defers screen reader focus by one frame.
      immediateScreenReaderFocus: false,
      createComponent: (props) => (
        <Popover.Root
          open={props.open}
          onOpenChange={(open) => props.onOpenChange?.(open)}
          modal={modal}
        >
          <Popover.Trigger>Open</Popover.Trigger>
          <Popover.Portal keepMounted={props.keepMounted}>
            <Popover.Positioner>
              <Popover.Popup
                data-testid={props['data-testid']}
                initialFocus={props.initialFocus}
                finalFocus={props.finalFocus}
              >
                {props.children}
                <Popover.Close>Close</Popover.Close>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ),
    });
  });
});
