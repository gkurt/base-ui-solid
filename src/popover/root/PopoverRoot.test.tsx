// Port of packages/react/src/popover/root/PopoverRoot.test.tsx
//
// Solid: rewritten against `test-utils`. `act(fn)` becomes `fn(); flush()`, `clock.tick` becomes
// `vi.advanceTimersByTime` + `flush()`, `React.useState` becomes a signal, layout effects become
// `onSettled` / `createEffect`, and `user-event` drives the cases upstream runs with `user`.
// Children passed through the test props (`popupProps.children`, ...) are thunks: a JSX element in
// a props object is created when the object is read, outside the parts' contexts.
// Handles are created in the component body (a JSX prop expression is a getter).
// Dropped:
// - The `{ strict: false }` render option (React StrictMode) of 'does not move back to a clicked
//   trigger when its pending hover delay elapses after another trigger takes over'.
// - `popupConformanceTests` / `popupDismissConformanceTests` run from `test/` (their headers list
//   what they drop).
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect, createSignal, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  cleanup,
  fireEvent,
  flush,
  isJSDOM,
  isScrollLocked,
  render,
  resetBrowserPointer,
  screen,
  waitFor,
} from 'test-utils';
import { Popover } from '..';
import { Combobox } from '../../combobox';
import { Dialog } from '../../dialog';
import { Menu } from '../../menu';
import { PreviewCard } from '../../preview-card';
import { Select } from '../../select';
import { Tooltip } from '../../tooltip';
import { OPEN_DELAY } from '../utils/constants';
import { PATIENT_CLICK_THRESHOLD } from '../../internals/constants';
import { REASONS } from '../../internals/reasons';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { PopupTreeRegistry } from '../../utils/popups/tree/PopupTreeRegistry';
import { createElementRef, signal } from '../../base-utils/signal';
import { usePopoverRootContext } from './PopoverRootContext';
import { popupConformanceTests } from '../../../test/popupConformanceTests';
import type { PopupTestConfig } from '../../../test/popupConformanceTests';
import { popupDismissConformanceTests } from '../../../test/popupDismissConformanceTests';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

async function wait(ms: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  flush();
}

const clock = {
  tick(ms: number) {
    vi.advanceTimersByTime(ms);
    flush();
  },
  withFakeTimers() {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(async () => {
      // Unmount while the fake clock is still installed, so the timers the popup schedules as it
      // unmounts run on it instead of being dropped when the real timers come back.
      cleanup();
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });
  },
};

// Port of packages/react/test/pointer.ts (`enterWithMouse`, `tapWithTouch`).
function enterWithMouse(element: HTMLElement, init?: MouseEventInit) {
  fireEvent.pointerEnter(element, { pointerType: 'mouse', ...init });
  fireEvent.mouseEnter(element, init);
  fireEvent.mouseMove(element, init);
}

function tapWithTouch(element: Element) {
  fireEvent.pointerDown(element, { pointerType: 'touch' });
  fireEvent.touchStart(element);
  fireEvent.pointerUp(element, { pointerType: 'touch' });
  fireEvent.touchEnd(element);
  fireEvent.mouseDown(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element, { detail: 1 });
}

function focus(element: HTMLElement) {
  element.focus();
  flush();
}

describe('<Popover.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });
  beforeEach(resetBrowserPointer);

  describe('closing before the popup attaches', () => {
    it.skipIf(isJSDOM)('waits for the closing animation once the popup attaches', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      onTestFinished(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });
      const onOpenChangeComplete = vi.fn();

      function App() {
        const [open, setOpen] = signal(true);
        onSettled(() => {
          setOpen(false);
        });
        return (
          <>
            <style>
              {`@keyframes popover-test-exit { from { opacity: 1; } to { opacity: 0; } }
                .popover-test-popup[data-ending-style] { animation: popover-test-exit 300ms; }`}
            </style>
            <Popover.Root
              open={open()}
              onOpenChange={setOpen}
              onOpenChangeComplete={onOpenChangeComplete}
            >
              <Popover.Trigger>Open</Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup class="popover-test-popup">Content</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </>
        );
      }

      render(() => <App />);

      const popup = await screen.findByRole('dialog', { hidden: true });
      expect(popup).toHaveAttribute('data-ending-style');
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);

      await waitFor(() => {
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });
      expect(screen.queryByRole('dialog', { hidden: true })).toBe(null);
    });

    it('unmounts the popup when a layout effect closes it on mount', async () => {
      const onOpenChangeComplete = vi.fn();

      function App() {
        const [open, setOpen] = signal(true);
        onSettled(() => {
          setOpen(false);
        });
        return (
          <Popover.Root
            open={open()}
            onOpenChange={setOpen}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <Popover.Trigger data-testid="trigger">Open</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup>Content</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        );
      }

      render(() => <App />);

      await waitFor(() => {
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });
      expect(screen.queryByRole('dialog', { hidden: true })).toBe(null);
    });

    it('unmounts the popup when a layout effect closes it right after a press opens it', async () => {
      const onOpenChangeComplete = vi.fn();

      function App() {
        const [open, setOpen] = signal(false);
        createEffect(
          () => open(),
          (isOpen) => {
            if (isOpen) {
              setOpen(false);
            }
          },
        );
        return (
          <Popover.Root
            open={open()}
            onOpenChange={setOpen}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <Popover.Trigger data-testid="trigger">Open</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup>Content</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        );
      }

      const user = userEvent.setup();
      render(() => <App />);
      await user.click(screen.getByTestId('trigger'));
      flush();

      await waitFor(() => {
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });
      expect(screen.queryByRole('dialog', { hidden: true })).toBe(null);
    });
  });

  describe('hover intent across opens', () => {
    clock.withFakeTimers();

    function App() {
      return (
        <Popover.Root modal={false}>
          <Popover.Trigger openOnHover delay={0} closeDelay={0}>
            Toggle
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner">
              <Popover.Popup>
                <button type="button" aria-haspopup="menu">
                  More
                </button>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    function hoverOpen(trigger: HTMLElement) {
      fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
    }

    function leave(trigger: HTMLElement) {
      fireEvent.pointerLeave(trigger, { pointerType: 'mouse' });
      fireEvent.mouseLeave(trigger, { relatedTarget: document.body });
      fireEvent.mouseMove(document.body);
    }

    it('closes a later hover open on leave after a press inside an earlier one', async () => {
      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Toggle' });

      hoverOpen(trigger);
      await flushMicrotasks();
      expect(screen.queryByRole('dialog')).not.toBe(null);

      fireEvent.pointerDown(screen.getByRole('button', { name: 'More' }), { pointerType: 'mouse' });
      leave(trigger);
      clock.tick(100);
      await flushMicrotasks();
      expect(screen.queryByRole('dialog')).not.toBe(null);

      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      clock.tick(100);
      await flushMicrotasks();
      expect(screen.queryByRole('dialog')).toBe(null);

      hoverOpen(trigger);
      await flushMicrotasks();
      expect(screen.queryByRole('dialog')).not.toBe(null);

      leave(trigger);
      clock.tick(100);
      await flushMicrotasks();

      expect(screen.queryByRole('dialog')).toBe(null);
    });

    describe('with multiple triggers', () => {
      function MultipleTriggersApp(props: {
        delay?: number;
        onOpenChange?: Popover.Root.Props<string>['onOpenChange'];
      }) {
        return (
          <Popover.Root<string> onOpenChange={props.onOpenChange}>
            {(arg: { payload: string | undefined }) => (
              <>
                <Popover.Trigger
                  payload="A"
                  openOnHover
                  delay={props.delay ?? 0}
                  closeDelay={0}
                >
                  A
                </Popover.Trigger>
                <Popover.Trigger
                  payload="B"
                  openOnHover
                  delay={props.delay ?? 0}
                  closeDelay={0}
                >
                  B
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner>
                    <Popover.Popup>Details for {arg.payload}</Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </>
            )}
          </Popover.Root>
        );
      }

      it('keeps a click-opened popup open when the pointer leaves its trigger', async () => {
        render(() => <MultipleTriggersApp />);
        const triggerA = screen.getByRole('button', { name: 'A' });

        fireEvent.pointerEnter(triggerA, { pointerType: 'mouse' });
        fireEvent.click(triggerA);
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toHaveTextContent('Details for A');

        leave(triggerA);
        clock.tick(100);
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).toHaveTextContent('Details for A');
      });

      it('closes on leave when hovering another trigger takes over a click-opened popup', async () => {
        render(() => <MultipleTriggersApp />);
        const triggerA = screen.getByRole('button', { name: 'A' });
        const triggerB = screen.getByRole('button', { name: 'B' });

        fireEvent.pointerEnter(triggerA, { pointerType: 'mouse' });
        fireEvent.click(triggerA);
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toHaveTextContent('Details for A');

        leave(triggerA);
        hoverOpen(triggerB);
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toHaveTextContent('Details for B');

        leave(triggerB);
        clock.tick(100);
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).toBe(null);
      });

      it('does not move back to a clicked trigger when its pending hover delay elapses after another trigger takes over', async () => {
        const onOpenChange = vi.fn();
        render(() => <MultipleTriggersApp delay={300} onOpenChange={onOpenChange} />);
        const triggerA = screen.getByRole('button', { name: 'A' });
        const triggerB = screen.getByRole('button', { name: 'B' });

        hoverOpen(triggerA);
        clock.tick(100);
        fireEvent.click(triggerA);
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toHaveTextContent('Details for A');

        leave(triggerA);
        hoverOpen(triggerB);
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toHaveTextContent('Details for B');
        onOpenChange.mockClear();

        // Past trigger A's original 300ms hover deadline, while the pointer is still over B.
        clock.tick(300);
        await flushMicrotasks();

        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).toHaveTextContent('Details for B');
      });
    });
  });

  const popupConfig: PopupTestConfig = {
    createComponent: (props) => (
      <Popover.Root {...props.root}>
        <Popover.Trigger {...props.trigger}>Open menu</Popover.Trigger>
        <Popover.Portal {...props.portal}>
          <Popover.Positioner>
            <Popover.Popup {...props.popup}>Content</Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ),
    render,
    triggerMouseAction: 'click',
    expectedPopupRole: 'dialog',
  };

  popupConformanceTests(popupConfig);

  popupDismissConformanceTests({
    ...popupConfig,
    outsidePressEvent: { mouse: 'intentional', touch: 'sloppy' },
    ignoresElementsAddedWhileOpen: true,
  });

  describe('focus after an outside press', () => {
    it.each([
      { name: 'returns focus to the trigger', supported: true },
      { name: 'leaves focus where the press put it', supported: false },
    ])(
      '$name when the browser supports focus({ preventScroll }): $supported',
      async ({ supported }) => {
        const originalFocus = HTMLElement.prototype.focus;
        // Support is detected by whether `focus()` reads the `preventScroll` option.
        const focus = vi
          .spyOn(HTMLElement.prototype, 'focus')
          .mockImplementation(function mockFocus(this: HTMLElement, options?: FocusOptions) {
            if (supported) {
              return originalFocus.call(this, { preventScroll: options?.preventScroll });
            }
            return originalFocus.call(this);
          });
        onTestFinished(() => focus.mockRestore());

        const user = userEvent.setup();
        render(() => (
          <div>
            <Popover.Root>
              <Popover.Trigger>Open</Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup data-testid="popup">Content</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
            {/* Not focusable, so the press itself moves focus to the body. */}
            <div data-testid="outside">Outside</div>
          </div>
        ));
        const trigger = screen.getByRole('button', { name: 'Open' });

        await user.click(trigger);
        flush();
        await waitFor(() => {
          expect(screen.getByTestId('popup')).toContainElement(
            document.activeElement as HTMLElement,
          );
        });

        await user.click(screen.getByTestId('outside'));
        flush();
        await waitFor(() => {
          expect(screen.queryByTestId('popup')).toBe(null);
        });
        await flushMicrotasks();

        expect(document.activeElement === trigger).toBe(supported);
      },
    );
  });

  describe('dismissal across open sessions', () => {
    it.each([
      { name: 'controlled updates', controlled: true, batched: false },
      { name: 'separate handle actions', controlled: false, batched: false },
      { name: 'batched handle actions', controlled: false, batched: true },
    ])(
      'ignores a mouse press from before a close and reopen through $name',
      async ({ controlled, batched }) => {
        const handle = Popover.createHandle();
        const onOpenChange = vi.fn();
        const [open, setOpen] = createSignal(true);

        function Test() {
          return (
            <>
              <Popover.Trigger handle={handle} id="trigger">
                Open
              </Popover.Trigger>
              <Popover.Root
                handle={handle}
                open={controlled ? open() : undefined}
                defaultOpen={!controlled}
                onOpenChange={(nextOpen, details) => {
                  onOpenChange(nextOpen, details);
                  setOpen(nextOpen);
                }}
              >
                <Popover.Portal keepMounted>
                  <Popover.Positioner>
                    <Popover.Popup initialFocus={false} data-testid="popup">
                      Content
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            </>
          );
        }

        render(() => <Test />);
        await waitFor(() => {
          expect(screen.getByTestId('popup')).toBeVisible();
        });
        fireEvent.pointerDown(document.body, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseDown(document.body);
        expect(onOpenChange).not.toHaveBeenCalled();

        if (batched) {
          handle.close();
          handle.open('trigger');
          flush();
          await flushMicrotasks();
        } else {
          if (controlled) {
            setOpen(false);
          } else {
            handle.close();
          }
          flush();
          await flushMicrotasks();
          if (controlled) {
            setOpen(true);
          } else {
            handle.open('trigger');
          }
          flush();
          await flushMicrotasks();
        }
        await waitFor(() => {
          expect(screen.getByTestId('popup')).toBeVisible();
        });
        onOpenChange.mockClear();

        fireEvent.mouseUp(document.body);
        fireEvent.click(document.body, { detail: 1 });
        await flushMicrotasks();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.getByTestId('popup')).toBeVisible();

        fireEvent.pointerDown(document.body, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseDown(document.body);
        fireEvent.mouseUp(document.body);
        fireEvent.click(document.body, { detail: 1 });

        expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(
          false,
          expect.objectContaining({ reason: REASONS.outsidePress }),
        );
      },
    );

    it('keeps a mouse press across an open call while already open', async () => {
      const handle = Popover.createHandle();
      const onOpenChange = vi.fn();

      render(() => (
        <>
          <Popover.Trigger handle={handle} id="trigger">
            Open
          </Popover.Trigger>
          <Popover.Root handle={handle} defaultOpen onOpenChange={onOpenChange}>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup initialFocus={false} data-testid="popup">
                  Content
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </>
      ));
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toBeVisible();
      });
      fireEvent.pointerDown(document.body, { pointerType: 'mouse', button: 0 });
      fireEvent.mouseDown(document.body);

      // As hovering another trigger of an open popup does, this doesn't start a new session.
      handle.open('trigger');
      flush();
      await flushMicrotasks();
      expect(screen.getByTestId('popup')).toBeVisible();
      onOpenChange.mockClear();

      fireEvent.mouseUp(document.body);
      fireEvent.click(document.body, { detail: 1 });

      expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(
        false,
        expect.objectContaining({ reason: REASONS.outsidePress }),
      );
    });
  });

  describe.for([
    { name: 'contained triggers', Component: ContainedTriggerPopover },
    { name: 'detached triggers', Component: DetachedTriggerPopover },
    { name: 'multiple detached triggers', Component: MultipleDetachedTriggersPopover },
  ])('when using $name', ({ name, Component: TestPopover }) => {
    it('should render the children', async () => {
      render(() => <TestPopover />);

      expect(screen.getByText('Toggle')).not.toBe(null);
    });

    describe('uncontrolled open', () => {
      it('should close when the anchor is clicked twice', async () => {
        render(() => <TestPopover />);

        const anchor = screen.getByRole('button', { name: 'Toggle' });

        fireEvent.click(anchor);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);

        fireEvent.click(anchor);

        expect(screen.queryByText('Content')).toBe(null);
      });

      it('rewires dismiss interactions after closing and reopening', async () => {
        const user = userEvent.setup();
        render(() => (
          <TestPopover
            rootProps={{ modal: false }}
            popupProps={{ children: () => <Popover.Close>Close</Popover.Close> }}
          />
        ));

        const trigger = screen.getByTestId('trigger');

        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        await user.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });

        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        fireEvent.click(document.body);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });
    });

    describe('controlled open', () => {
      it('should call onChange when the open state changes', async () => {
        const handleChange = vi.fn();

        function App() {
          const [open, setOpen] = createSignal(false);

          return (
            <TestPopover
              rootProps={{
                open: open(),
                onOpenChange: (nextOpen) => {
                  handleChange(open());
                  setOpen(nextOpen);
                },
              }}
            />
          );
        }

        render(() => <App />);

        expect(screen.queryByText('Content')).toBe(null);

        const anchor = screen.getByRole('button', { name: 'Toggle' });

        fireEvent.click(anchor);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);

        fireEvent.click(anchor);

        expect(screen.queryByText('Content')).toBe(null);
        expect(handleChange.mock.calls.length).toBe(2);
        expect(handleChange.mock.calls[0][0]).toBe(false);
        expect(handleChange.mock.calls[1][0]).toBe(true);
      });

      it('unmounts on a normal close after preventUnmountOnClose and external reopen', async () => {
        function App() {
          const [open, setOpen] = createSignal(false);
          const preventNextUnmountRef = { current: true };

          return (
            <>
              <button type="button" onClick={() => setOpen(true)}>
                Open externally
              </button>
              <TestPopover
                rootProps={{
                  open: open(),
                  onOpenChange(nextOpen, details) {
                    if (!nextOpen && preventNextUnmountRef.current) {
                      preventNextUnmountRef.current = false;
                      details.preventUnmountOnClose();
                    }

                    setOpen(nextOpen);
                  },
                }}
              />
            </>
          );
        }

        const user = userEvent.setup();
        render(() => <App />);
        const trigger = screen.getByRole('button', { name: 'Toggle' });

        await user.click(trigger);
        await waitFor(() => {
          expect(trigger).toHaveAttribute('data-popup-open');
        });
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        await user.click(trigger);
        await waitFor(() => {
          expect(trigger).not.toHaveAttribute('data-popup-open');
        });
        expect(screen.queryByText('Content')).not.toBe(null);

        await user.click(screen.getByRole('button', { name: 'Open externally' }));
        await waitFor(() => {
          expect(trigger).toHaveAttribute('data-popup-open');
        });

        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByText('Content')).toBe(null);
        });
      });

      it('does not close after hovering out of a popup opened externally', async () => {
        function App() {
          const [open, setOpen] = createSignal(false);

          return (
            <>
              <button type="button" onClick={() => setOpen(true)}>
                Show
              </button>
              <TestPopover
                rootProps={{ open: open(), onOpenChange: setOpen }}
                triggerProps={{ openOnHover: true, delay: 0 }}
              />
            </>
          );
        }

        const user = userEvent.setup();
        render(() => <App />);

        await user.click(screen.getByRole('button', { name: 'Show' }));

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const positioner = screen.getByTestId('positioner');

        fireEvent.mouseEnter(positioner);
        fireEvent.mouseLeave(positioner);

        expect(screen.queryByRole('dialog')).not.toBe(null);
      });

      it('closes after hovering out of a popup opened by its trigger', async () => {
        function App() {
          const [open, setOpen] = createSignal(false);

          return (
            <TestPopover
              rootProps={{ open: open(), onOpenChange: setOpen }}
              triggerProps={{ openOnHover: true, delay: 0 }}
            />
          );
        }

        render(() => <App />);

        const trigger = screen.getByRole('button', { name: 'Toggle' });

        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        expect(screen.queryByRole('dialog')).not.toBe(null);

        const positioner = screen.getByTestId('positioner');

        fireEvent.mouseEnter(positioner);
        fireEvent.mouseLeave(positioner);

        expect(screen.queryByRole('dialog')).toBe(null);
      });

      it('cleans up the safe polygon handler after a hover-opened popup becomes click-sticky', async () => {
        const addEventListenerSpy = vi.spyOn(document, 'addEventListener');
        const removeEventListenerSpy = vi.spyOn(document, 'removeEventListener');

        try {
          render(() => (
            <TestPopover
              rootProps={{ modal: false }}
              triggerProps={{ openOnHover: true, delay: 0, closeDelay: 0 }}
            />
          ));

          const trigger = screen.getByRole('button', { name: 'Toggle' });

          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);

          expect(screen.queryByRole('dialog')).not.toBe(null);

          const positioner = screen.getByTestId('positioner');

          fireEvent.mouseLeave(trigger, { relatedTarget: positioner });
          fireEvent.mouseEnter(positioner);

          let documentMouseMoveHandler: EventListenerOrEventListenerObject | undefined;
          for (let i = addEventListenerSpy.mock.calls.length - 1; i >= 0; i -= 1) {
            const [eventName, listener] = addEventListenerSpy.mock.calls[i];
            if (eventName === 'mousemove') {
              documentMouseMoveHandler = listener;
              break;
            }
          }

          expect(documentMouseMoveHandler).toEqual(expect.any(Function));

          fireEvent.click(trigger);
          await flushMicrotasks();

          fireEvent.mouseLeave(positioner);

          expect(screen.queryByRole('dialog')).not.toBe(null);
          expect(removeEventListenerSpy).toHaveBeenCalledWith(
            'mousemove',
            documentMouseMoveHandler,
          );
        } finally {
          addEventListenerSpy.mockRestore();
          removeEventListenerSpy.mockRestore();
        }
      });
    });

    describe('nested menu interactions', () => {
      it('keeps the popover open when a nested menu opens via Enter using a shared container', async () => {
        function Test() {
          const dialog = createElementRef<HTMLDialogElement>();

          return (
            <dialog open ref={dialog.ref}>
              <TestPopover
                portalProps={{ container: dialog.el() ?? undefined }}
                popupProps={{
                  children: () => (
                    <Menu.Root>
                      <Menu.Trigger>Open nested</Menu.Trigger>
                      <Menu.Portal container={dialog.el() ?? undefined}>
                        <Menu.Positioner>
                          <Menu.Popup data-testid="menu-popup">Nested Menu</Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.Root>
                  ),
                }}
              />
            </dialog>
          );
        }

        const user = userEvent.setup();
        render(() => <Test />);

        const popoverTrigger = screen.getByRole('button', { name: 'Toggle' });

        popoverTrigger.focus();
        flush();

        await user.keyboard('{Enter}');
        await screen.findByTestId('popover-popup');

        const nestedTrigger = await screen.findByRole('button', { name: 'Open nested' });

        nestedTrigger.focus();
        flush();

        await user.keyboard('{Enter}');
        await screen.findByTestId('menu-popup');

        expect(screen.getByTestId('popover-popup')).not.toBe(null);
      });

      it('keeps the popover open when a nested menu opens via pointer using a shared container', async () => {
        function Test() {
          const dialog = createElementRef<HTMLDialogElement>();

          return (
            <dialog open ref={dialog.ref}>
              <TestPopover
                portalProps={{ container: dialog.el() ?? undefined }}
                popupProps={{
                  children: () => (
                    <Menu.Root>
                      <Menu.Trigger>Open nested</Menu.Trigger>
                      <Menu.Portal container={dialog.el() ?? undefined}>
                        <Menu.Positioner>
                          <Menu.Popup data-testid="menu-popup">
                            <Menu.Item closeOnClick={false}>Item</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.Root>
                  ),
                }}
              />
            </dialog>
          );
        }

        const user = userEvent.setup();
        render(() => <Test />);

        const popoverTrigger = screen.getByRole('button', { name: 'Toggle' });
        await user.click(popoverTrigger);
        await screen.findByTestId('popover-popup');

        const nestedTrigger = await screen.findByRole('button', { name: 'Open nested' });
        await user.click(nestedTrigger);
        await screen.findByTestId('menu-popup');

        const item = await screen.findByText('Item');
        await user.click(item);

        await waitFor(() => {
          expect(screen.getByTestId('popover-popup')).not.toBe(null);
        });
      });

      it.each([
        { name: 'Escape', closeKey: '{Escape}' },
        { name: 'choosing an item', closeKey: '{Enter}' },
      ])(
        'keeps the popover content tabbable after closing a nested menu with $name using a shared container',
        async ({ closeKey }) => {
          function Test() {
            const dialog = createElementRef<HTMLDialogElement>();

            return (
              <dialog open ref={dialog.ref}>
                <button>Before</button>
                <TestPopover
                  portalProps={{ container: dialog.el() ?? undefined }}
                  afterTrigger={<button data-testid="focus-target">Save</button>}
                  popupProps={{
                    children: () => (
                      <Menu.Root>
                        <Menu.Trigger>Open nested</Menu.Trigger>
                        <Menu.Portal container={dialog.el() ?? undefined}>
                          <Menu.Positioner>
                            <Menu.Popup data-testid="menu-popup">
                              <Menu.Item data-testid="menu-item">Item</Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.Root>
                    ),
                  }}
                />
                <button>After</button>
              </dialog>
            );
          }

          const user = userEvent.setup();
          render(() => <Test />);

          screen.getByRole('button', { name: 'Toggle' }).focus();
          flush();
          await user.keyboard('{Enter}');
          await screen.findByTestId('popover-popup');

          const nestedTrigger = await screen.findByRole('button', { name: 'Open nested' });
          nestedTrigger.focus();
          flush();
          await user.keyboard('{Enter}');

          const item = await screen.findByTestId('menu-item');
          await waitFor(() => {
            expect(item).toHaveFocus();
          });

          await user.keyboard(closeKey);

          await waitFor(() => {
            expect(screen.queryByTestId('menu-popup')).toBe(null);
          });
          await waitFor(() => {
            expect(nestedTrigger).toHaveFocus();
          });
          expect(nestedTrigger).not.toHaveAttribute('tabindex', '-1');

          await user.tab();

          expect(screen.getByTestId('focus-target')).toHaveFocus();
        },
      );
    });

    describe('prop: defaultOpen', () => {
      it('remains uncontrolled, so a trigger click closes it', async () => {
        const user = userEvent.setup();
        render(() => <TestPopover rootProps={{ defaultOpen: true }} />);

        expect(screen.getByText('Content')).not.toBe(null);

        await user.click(screen.getByTestId('trigger'));

        await waitFor(() => {
          expect(screen.queryByText('Content')).toBe(null);
        });
      });

      it('does not close after hovering out of a popup opened without trigger hover', async () => {
        render(() => (
          <TestPopover rootProps={{ defaultOpen: true }} triggerProps={{ openOnHover: true }} />
        ));

        expect(screen.getByText('Content')).not.toBe(null);

        const positioner = screen.getByTestId('positioner');

        fireEvent.mouseEnter(positioner);
        fireEvent.mouseLeave(positioner);

        expect(screen.getByText('Content')).not.toBe(null);
      });
    });

    describe('prop: delay', () => {
      clock.withFakeTimers();

      it('should open after delay with rest type by default', async () => {
        render(() => <TestPopover triggerProps={{ openOnHover: true, delay: 100 }} />);

        const anchor = screen.getByRole('button', { name: 'Toggle' });

        fireEvent.mouseEnter(anchor);
        fireEvent.mouseMove(anchor);

        await flushMicrotasks();

        expect(screen.queryByText('Content')).toBe(null);

        clock.tick(100);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
      });
    });

    describe('prop: closeDelay', () => {
      clock.withFakeTimers();

      it('should close after delay', async () => {
        render(() => <TestPopover triggerProps={{ openOnHover: true, closeDelay: 100 }} />);

        const anchor = screen.getByRole('button', { name: 'Toggle' });

        fireEvent.mouseEnter(anchor);
        fireEvent.mouseMove(anchor);

        clock.tick(OPEN_DELAY);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);

        fireEvent.mouseLeave(anchor);

        clock.tick(50);

        expect(screen.getByText('Content')).not.toBe(null);

        clock.tick(50);

        expect(screen.queryByText('Content')).toBe(null);
      });
    });

    describe('hover close transitions', () => {
      it.skipIf(isJSDOM)(
        'reopens immediately when re-hovering the trigger during a hover close transition',
        async () => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

          // Long enough that a slow run can't finish the close before the re-enter.
          const closeTransitionMs = 10_000;
          const style = `
            @keyframes popover-reopen-during-close {
              from {
                opacity: 1;
              }
              to {
                opacity: 0.01;
              }
            }

            .animation-test-indicator[data-ending-style] {
              animation: popover-reopen-during-close ${closeTransitionMs}ms linear forwards;
            }
          `;

          const user = userEvent.setup();
          render(() => (
            <>
              <style>{style}</style>
              <TestPopover
                portalProps={{ keepMounted: true }}
                // Popover.Trigger uses `delay` as `restMs`, so this remains a
                // rest-only hover reopen case with no fallback open delay.
                triggerProps={{ openOnHover: true, delay: 1 }}
                popupProps={{ class: 'animation-test-indicator' }}
              />
            </>
          ));

          const trigger = screen.getByRole('button', { name: 'Toggle' });

          await user.hover(trigger);
          await waitFor(() => {
            expect(screen.getByTestId('popover-popup')).toHaveAttribute('data-open');
          });

          await user.unhover(trigger);
          await waitFor(() => {
            expect(screen.getByTestId('popover-popup')).toHaveAttribute('data-ending-style');
          });

          // Re-enter without a follow-up mousemove so this only passes if the
          // close-transition fast path runs from `onMouseEnter`.
          fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
          fireEvent.mouseEnter(trigger);

          await waitFor(() => {
            expect(screen.getByTestId('popover-popup')).toHaveAttribute('data-open');
          });
          expect(screen.getByTestId('popover-popup')).not.toHaveAttribute('data-closed');
        },
      );
    });

    describe('BaseUIChangeEventDetails', () => {
      it('onOpenChange cancel() prevents closing from a close press without changing the trigger', async () => {
        let closePressTriggerId: string | undefined;

        render(() => (
          <TestPopover
            triggerProps={{ id: 'trigger-1' }}
            rootProps={{
              onOpenChange: (nextOpen, eventDetails) => {
                if (!nextOpen && eventDetails.reason === REASONS.closePress) {
                  closePressTriggerId = eventDetails.trigger?.id;
                  eventDetails.cancel();
                }
              },
            }}
            popupProps={{
              children: () => (
                <Popover.Close data-testid="close" id="close-button">
                  Close
                </Popover.Close>
              ),
            }}
          />
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        fireEvent.click(trigger);
        await flushMicrotasks();

        fireEvent.click(screen.getByTestId('close'));

        expect(closePressTriggerId).toBe('trigger-1');
        expect(screen.queryByTestId('close')).not.toBe(null);
      });

      it('unmounts on a later normal close after a preventUnmountOnClose cycle and reopen', async () => {
        let preventNextUnmount = true;
        const user = userEvent.setup();
        render(() => (
          <TestPopover
            rootProps={{
              onOpenChange: (open, details) => {
                if (!open && preventNextUnmount) {
                  preventNextUnmount = false;
                  details.preventUnmountOnClose();
                }
              },
            }}
          />
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });

        await user.click(trigger);
        await waitFor(() => {
          expect(trigger).toHaveAttribute('data-popup-open');
        });
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        await user.click(trigger);
        await waitFor(() => {
          expect(trigger).not.toHaveAttribute('data-popup-open');
        });
        expect(screen.queryByText('Content')).not.toBe(null);

        await user.click(trigger);
        await waitFor(() => {
          expect(trigger).toHaveAttribute('data-popup-open');
        });

        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByText('Content')).toBe(null);
        });
      });
    });

    describe('focus management', () => {
      it('focuses the trigger after the popover is closed but not unmounted', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <input type="text" />
            <TestPopover
              portalProps={{ keepMounted: true }}
              popupProps={{ children: () => <Popover.Close>Close</Popover.Close> }}
            />
            <input type="text" />
          </div>
        ));

        const toggle = screen.getByRole('button', { name: 'Toggle' });

        await user.click(toggle);
        await flushMicrotasks();

        const close = screen.getByRole('button', { name: 'Close' });

        await user.click(close);

        await waitFor(
          () => {
            expect(toggle).toHaveFocus();
          },
          { timeout: 1500 },
        );
      });

      it('restores temporarily disabled focus before focusing a reopened keepMounted popover', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <input />
            <TestPopover
              portalProps={{ keepMounted: true }}
              popupProps={{ children: () => <button data-testid="inside">Inside</button> }}
              afterTrigger={<input data-testid="after" />}
            />
          </div>
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });

        await user.click(trigger);

        const inside = await screen.findByTestId('inside');
        await waitFor(() => {
          expect(inside).toHaveFocus();
        });

        await user.tab();

        expect(screen.getByTestId('after')).toHaveFocus();
        await waitFor(() => {
          expect(screen.getByTestId('popover-popup')).not.toHaveAttribute('data-open');
        });

        await user.click(trigger);

        await waitFor(() => {
          expect(inside).toHaveFocus();
        });
      });

      it('does not move focus to the popover when opened with hover', async () => {
        const user = userEvent.setup();
        render(() => (
          <TestPopover
            triggerProps={{ openOnHover: true, delay: 0 }}
            popupProps={{ children: () => <Popover.Close>Close</Popover.Close> }}
          />
        ));

        const toggle = screen.getByRole('button', { name: 'Toggle' });

        toggle.focus();
        flush();

        await user.hover(toggle);
        await flushMicrotasks();

        const close = screen.getByRole('button', { name: 'Close' });

        expect(close).not.toBe(null);
        expect(close).not.toHaveFocus();
      });

      it('does not change focus when opened with hover and closed', async () => {
        const style = `
        .popup {
          width: 100px;
          height: 100px;
          background-color: red;
          opacity: 1;
          transition: opacity 1ms;
        }

        .popup[data-ending-style] {
          opacity: 0;
        }
      `;

        const user = userEvent.setup();
        render(() => (
          <div>
            <style>{style}</style>
            <input type="text" data-testid="first-input" />
            <TestPopover
              triggerProps={{ openOnHover: true, delay: 0, closeDelay: 0 }}
              popupProps={{ class: 'popup', children: null }}
            />
            <input type="text" data-testid="last-input" />
          </div>
        ));

        const toggle = screen.getByRole('button', { name: 'Toggle' });
        const firstInput = screen.getByTestId('first-input');
        const lastInput = screen.getByTestId('last-input');

        lastInput.focus();
        flush();

        await user.hover(toggle);
        await flushMicrotasks();

        await user.hover(firstInput);
        await flushMicrotasks();

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });

        expect(lastInput).toHaveFocus();
      });

      describe('with the popup following immediately the only trigger', () => {
        it('moves focus to the element following the trigger, excluding the popup, when tabbing forward from the open popup', async () => {
          const user = userEvent.setup();
          render(() => (
            <div>
              <input />
              <TestPopover
                rootProps={{ defaultOpen: true }}
                popupProps={{ children: () => <input data-testid="input-inside" /> }}
                afterTrigger={<input data-testid="focus-target" />}
              />
              <input />
            </div>
          ));

          const inputInside = screen.getByTestId('input-inside');
          inputInside.focus();
          flush();
          await flushMicrotasks();

          await user.tab();

          expect(screen.getByTestId('focus-target')).toHaveFocus();

          await waitFor(() => {
            expect(screen.queryByTestId('popover-popup')).toBe(null);
          });
        });

        it('closes a nested combobox popup when tabbing out of the popover', async () => {
          const user = userEvent.setup();
          render(() => (
            <div>
              <TestPopover
                rootProps={{ defaultOpen: true }}
                portalProps={{ keepMounted: true }}
                popupProps={{
                  children: () => (
                    <Combobox.Root items={['a', 'b']}>
                      <Combobox.Input data-testid="combobox-input" />
                      <Combobox.Portal>
                        <Combobox.Positioner>
                          <Combobox.Popup>
                            <Combobox.List>
                              <Combobox.Item value="a">a</Combobox.Item>
                              <Combobox.Item value="b">b</Combobox.Item>
                            </Combobox.List>
                          </Combobox.Popup>
                        </Combobox.Positioner>
                      </Combobox.Portal>
                    </Combobox.Root>
                  ),
                }}
                afterTrigger={<input data-testid="focus-target" />}
              />
            </div>
          ));

          const comboboxInput = screen.getByTestId('combobox-input');
          await waitFor(() => {
            expect(comboboxInput).toHaveFocus();
          });

          await user.click(comboboxInput);
          await flushMicrotasks();

          await waitFor(() => {
            expect(screen.getByRole('listbox')).toBeVisible();
          });

          await user.tab();

          expect(screen.getByTestId('focus-target')).toHaveFocus();

          await waitFor(() => {
            expect(screen.getByTestId('popover-popup')).toHaveAttribute('data-closed');
          });

          await waitFor(() => {
            expect(screen.queryByRole('listbox')).toBe(null);
          });
        });

        it('closes a nested combobox popup when tabbing backward to the trigger', async () => {
          const user = userEvent.setup();
          render(() => (
            <div>
              <TestPopover
                rootProps={{ defaultOpen: true }}
                portalProps={{ keepMounted: true }}
                popupProps={{
                  children: () => (
                    <Combobox.Root items={['a', 'b']}>
                      <Combobox.Input data-testid="combobox-input" />
                      <Combobox.Portal>
                        <Combobox.Positioner>
                          <Combobox.Popup>
                            <Combobox.List>
                              <Combobox.Item value="a">a</Combobox.Item>
                              <Combobox.Item value="b">b</Combobox.Item>
                            </Combobox.List>
                          </Combobox.Popup>
                        </Combobox.Positioner>
                      </Combobox.Portal>
                    </Combobox.Root>
                  ),
                }}
              />
            </div>
          ));

          const comboboxInput = screen.getByTestId('combobox-input');
          await waitFor(() => {
            expect(comboboxInput).toHaveFocus();
          });

          await user.click(comboboxInput);
          await flushMicrotasks();

          await waitFor(() => {
            expect(screen.getByRole('listbox')).toBeVisible();
          });

          const trigger = screen.getByTestId('trigger');
          expect(trigger).not.toHaveAttribute('aria-hidden', 'true');

          await user.tab({ shift: true });

          expect(trigger).toHaveFocus();

          await waitFor(() => {
            expect(screen.queryByRole('listbox')).toBe(null);
          });
        });

        it.skipIf(isJSDOM)(
          'moves focus to the trigger when tabbing backward from the open popup then to the popup when tabbing forward',
          async () => {
            const user = userEvent.setup();
            render(() => (
              <div>
                <input />
                <TestPopover
                  rootProps={{ defaultOpen: true }}
                  popupProps={{ children: () => <input data-testid="input-inside" /> }}
                />
                <input />
              </div>
            ));

            const inputInside = screen.getByTestId('input-inside');
            inputInside.focus();
            flush();
            await flushMicrotasks();

            await wait(50);
            await user.tab({ shift: true });

            await waitFor(() => {
              expect(screen.getByRole('button', { name: 'Toggle' })).toHaveFocus();
            });

            await waitFor(() => {
              expect(screen.queryByTestId('popover-popup')).toBeVisible();
            });

            await wait(50);
            await user.keyboard('{Tab}');
            await waitFor(() => {
              expect(screen.getByTestId('input-inside')).toHaveFocus();
            });
          },
        );
      });

      describe('with focusable elements between the trigger and the popup', () => {
        it('closes and moves focus before the trigger when tabbing backward from the focused trigger', async () => {
          const user = userEvent.setup();
          render(() => (
            <div>
              <input data-testid="before" />
              <TestPopover
                rootProps={{ defaultOpen: true }}
                popupProps={{ children: () => <input data-testid="input-inside" /> }}
              />
              <input />
            </div>
          ));

          // Solid: wait for the popup's initial focus, which upstream's `render` flushes in `act`;
          // otherwise it lands after the trigger is focused.
          await waitFor(() => {
            expect(screen.getByTestId('input-inside')).toHaveFocus();
          });

          const trigger = screen.getByTestId('trigger');
          trigger.focus();
          flush();
          await flushMicrotasks();

          await user.tab({ shift: true });

          await waitFor(() => {
            expect(screen.getByTestId('before')).toHaveFocus();
          });

          await waitFor(() => {
            expect(screen.queryByTestId('popover-popup')).toBe(null);
          });
        });

        it('moves focus to the element following the trigger when tabbing forward from the open popup', async () => {
          const user = userEvent.setup();
          render(() => (
            <div>
              <input />
              <TestPopover
                rootProps={{ defaultOpen: true }}
                afterTrigger={<input data-testid="focus-target" />}
                popupProps={{ children: () => <input data-testid="input-inside" /> }}
              />
              <input />
            </div>
          ));

          const inputInside = screen.getByTestId('input-inside');
          inputInside.focus();
          flush();
          await flushMicrotasks();

          await user.tab();

          await waitFor(() => {
            expect(screen.getByTestId('focus-target')).toHaveFocus();
          });

          await waitFor(() => {
            expect(screen.queryByTestId('popover-popup')).toBe(null);
          });
        });

        it.skipIf(isJSDOM)(
          'moves focus to the trigger when tabbing backward from the open popup then to the popup when tabbing forward',
          async () => {
            const user = userEvent.setup();
            render(() => (
              <div>
                <input />
                <TestPopover
                  rootProps={{ defaultOpen: true }}
                  afterTrigger={<input />}
                  popupProps={{ children: () => <input data-testid="input-inside" /> }}
                />
                <input />
              </div>
            ));

            await waitFor(() => {
              expect(screen.getByTestId('input-inside')).toHaveFocus();
            });

            await user.tab({ shift: true });

            await waitFor(() => {
              expect(screen.getByRole('button', { name: 'Toggle' })).toHaveFocus();
            });

            await waitFor(() => {
              expect(screen.queryByTestId('popover-popup')).toBeVisible();
            });

            await wait(50);
            await user.tab();
            await wait(50);
            await waitFor(() => {
              expect(screen.getByTestId('input-inside')).toHaveFocus();
            });
          },
        );

        it.skipIf(isJSDOM)(
          'moves focus to the element preceding the trigger when tabbing backward from the trigger while open',
          async () => {
            // Native Tab runs a microtask checkpoint between the trigger's blur and the guard's focus.
            const { userEvent: user } = await import('vitest/browser');
            globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

            render(() => (
              <div>
                <input data-testid="focus-target" />
                <TestPopover
                  rootProps={{ defaultOpen: true }}
                  afterTrigger={<input />}
                  popupProps={{ children: () => <input data-testid="input-inside" /> }}
                />
                <input />
              </div>
            ));

            await waitFor(() => {
              expect(screen.getByTestId('input-inside')).toHaveFocus();
            });

            await user.tab({ shift: true });
            await waitFor(() => {
              expect(screen.getByRole('button', { name: 'Toggle' })).toHaveFocus();
            });

            await user.tab({ shift: true });

            await waitFor(() => {
              expect(screen.getByTestId('focus-target')).toHaveFocus();
            });
            await waitFor(() => {
              expect(screen.queryByTestId('popover-popup')).toBe(null);
            });
          },
        );
      });

      describe('with the popup preceding immediately the only trigger', () => {
        it('moves focus to the element following the trigger, excluding the popup, when tabbing forward from the open popup', async () => {
          const user = userEvent.setup();
          render(() => (
            <div>
              <input />
              <TestPopover
                rootProps={{ defaultOpen: true }}
                triggerPlacement="after-content"
                popupProps={{ children: () => <input data-testid="input-inside" /> }}
                afterTrigger={<input data-testid="focus-target" />}
              />
              <input />
            </div>
          ));

          const inputInside = screen.getByTestId('input-inside');
          inputInside.focus();
          flush();
          await flushMicrotasks();

          await user.tab();

          expect(screen.getByTestId('focus-target')).toHaveFocus();

          await waitFor(() => {
            expect(screen.queryByTestId('popover-popup')).toBe(null);
          });
        });

        it.skipIf(isJSDOM)(
          'moves focus to the trigger when tabbing backward from the open popup then to the popup when tabbing forward',
          async () => {
            const user = userEvent.setup();
            render(() => (
              <div>
                <input />
                <TestPopover
                  rootProps={{ defaultOpen: true }}
                  triggerPlacement="after-content"
                  popupProps={{ children: () => <input data-testid="input-inside" /> }}
                />
                <input />
              </div>
            ));

            const inputInside = screen.getByTestId('input-inside');
            inputInside.focus();
            flush();
            await flushMicrotasks();

            await wait(50);
            await user.tab({ shift: true });

            await waitFor(() => {
              expect(screen.getByRole('button', { name: 'Toggle' })).toHaveFocus();
            });

            await waitFor(() => {
              expect(screen.queryByTestId('popover-popup')).toBeVisible();
            });

            await wait(50);
            await user.keyboard('{Tab}');

            await waitFor(() => {
              expect(screen.getByTestId('input-inside')).toHaveFocus();
            });
          },
        );
      });
    });

    describe('outside press event with backdrops', () => {
      it('uses intentional outside press with user backdrop (mouse): closes on click, not on mousedown', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestPopover
            rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange }}
            portalProps={{ children: () => <Popover.Backdrop data-testid="backdrop" /> }}
          />
        ));

        const backdrop = screen.getByTestId('backdrop');

        fireEvent.mouseDown(backdrop);
        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(handleOpenChange.mock.calls.length).toBe(0);

        fireEvent.click(backdrop);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        expect(handleOpenChange.mock.calls.length).toBe(1);
      });

      it('uses intentional outside press with internal backdrop (modal=true): closes on click, not on mousedown', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestPopover
            rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: true }}
          />
        ));

        const internalBackdrop = document.querySelector('[role="presentation"]') as HTMLElement;

        fireEvent.mouseDown(internalBackdrop);
        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(handleOpenChange.mock.calls.length).toBe(0);

        fireEvent.click(internalBackdrop);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        expect(handleOpenChange.mock.calls.length).toBe(1);
      });
    });

    describe('non-modal focus transitions', () => {
      it('closes as soon as focus leaves the popup on pointer down outside', async () => {
        function TestCase() {
          return (
            <>
              <TestPopover
                rootProps={{ defaultOpen: true }}
                popupProps={{ children: () => <button data-testid="inside">Inside</button> }}
              />
              <button data-testid="outside">Outside</button>
            </>
          );
        }

        render(() => <TestCase />);

        const inside = screen.getByTestId('inside');
        focus(inside);

        const outside = screen.getByTestId('outside');

        fireEvent.pointerDown(outside);
        focus(outside);
        fireEvent.focusOut(inside, { relatedTarget: outside });

        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).toBe(null);
      });

      it('closes as soon as focus leaves the popup on pointer down outside after a nested trigger was pressed', async () => {
        render(() => (
          <>
            <TestPopover
              rootProps={{ defaultOpen: true }}
              popupProps={{
                children: () => (
                  <Popover.Root>
                    <Popover.Trigger data-testid="nested-trigger">Nested</Popover.Trigger>
                  </Popover.Root>
                ),
              }}
            />
            <button data-testid="outside">Outside</button>
          </>
        ));

        const nestedTrigger = screen.getByTestId('nested-trigger');
        focus(nestedTrigger);
        // Pressing a trigger holds off closing on focus out only until the next task.
        fireEvent.pointerDown(nestedTrigger);
        await wait(0);

        const outside = screen.getByTestId('outside');
        fireEvent.pointerDown(outside);
        focus(outside);
        fireEvent.focusOut(nestedTrigger, { relatedTarget: outside });

        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).toBe(null);
      });

      it.skipIf(isJSDOM)(
        'moves focus to the next element when tabbing out of a nested menu inside the popover',
        async () => {
          const user = userEvent.setup();
          render(() => (
            <div>
              <TestPopover
                rootProps={{ defaultOpen: true }}
                portalProps={{ keepMounted: true }}
                popupProps={{
                  children: () => (
                    <>
                      <button type="button" data-testid="before">
                        Before
                      </button>
                      <Menu.Root>
                        <Menu.Trigger>Menu</Menu.Trigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Item>Item</Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.Root>
                      <button type="button" data-testid="after">
                        After
                      </button>
                    </>
                  ),
                }}
              />
            </div>
          ));

          await user.click(screen.getByRole('button', { name: 'Menu' }));

          const menu = await screen.findByRole('menu');
          await waitFor(() => {
            expect(menu).toHaveFocus();
          });

          await user.tab();

          expect(screen.getByTestId('after')).toHaveFocus();
          expect(screen.queryByRole('menu')).toBe(null);
          expect(screen.getByTestId('popover-popup')).toBeVisible();
        },
      );

      describe.skipIf(isJSDOM)('during the exit animation', () => {
        beforeEach(() => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        });

        it('moves focus to the element following the trigger when tabbing forward from the trigger', async () => {
          const style = `
            .popup {
              transition: opacity 500ms;
            }

            .popup[data-ending-style] {
              opacity: 0;
            }
          `;

          const user = userEvent.setup();
          render(() => (
            <div>
              <style>{style}</style>
              <TestPopover
                afterTrigger={<input data-testid="focus-target" />}
                popupProps={{
                  class: 'popup',
                  children: () => <input data-testid="input-inside" />,
                }}
              />
            </div>
          ));

          const trigger = screen.getByTestId('trigger');
          await user.click(trigger);
          await screen.findByTestId('popover-popup');
          await user.click(trigger);
          flush();

          expect(screen.getByTestId('popover-popup')).toHaveAttribute('data-ending-style');
          expect(trigger).toHaveFocus();

          await user.tab();

          expect(screen.getByTestId('focus-target')).toHaveFocus();
          await waitFor(() => {
            expect(screen.queryByTestId('popover-popup')).toBe(null);
          });
          expect(screen.getByTestId('focus-target')).toHaveFocus();
        });
      });

      // The multiple-triggers variant has a second tabbable trigger.
      const multiTrigger = name === 'multiple detached triggers';
      describe.skipIf(isJSDOM || multiTrigger)('with no other tabbable element on the page', () => {
        // Records every focus guard that receives focus, so a test can tell "each guard handed
        // focus over once" from "the guards bounced focus back and forth".
        function trackFocusedGuards() {
          const focusedGuards: Element[] = [];
          function handleFocusIn(event: FocusEvent) {
            const target = event.target as Element;
            if (target.hasAttribute('data-base-ui-focus-guard')) {
              focusedGuards.push(target);
            }
          }
          document.addEventListener('focusin', handleFocusIn);
          return {
            focusedGuards,
            stop: () => document.removeEventListener('focusin', handleFocusIn),
          };
        }

        beforeEach(() => {
          // With animations enabled the popup stays mounted for a microtask after it closes.
          // Trigger guards that outlived `open` used to bounce focus between each other then.
          globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        });

        it('does not loop focus between guards when tabbing out of the popup', async () => {
          const user = userEvent.setup();
          render(() => <TestPopover />);

          await user.click(screen.getByTestId('trigger'));
          const popup = await screen.findByRole('dialog');
          await waitFor(() => {
            expect(popup).toHaveFocus();
          });

          const { focusedGuards, stop } = trackFocusedGuards();
          try {
            await user.tab();
          } finally {
            stop();
          }

          await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBe(null);
          });
          expect(new Set(focusedGuards).size).toBe(focusedGuards.length);
          expect(screen.getByTestId('trigger')).toHaveFocus();
        });

        it('does not loop focus between guards when shift-tabbing out of the trigger', async () => {
          const user = userEvent.setup();
          render(() => <TestPopover />);

          const trigger = screen.getByTestId('trigger');
          await user.click(trigger);
          const popup = await screen.findByRole('dialog');
          await waitFor(() => {
            expect(popup).toHaveFocus();
          });
          trigger.focus();
          flush();
          await flushMicrotasks();

          const { focusedGuards, stop } = trackFocusedGuards();
          try {
            await user.keyboard('{Shift>}{Tab}{/Shift}');
          } finally {
            stop();
          }

          await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBe(null);
          });
          expect(new Set(focusedGuards).size).toBe(focusedGuards.length);
          expect(screen.getByTestId('trigger')).toHaveFocus();
        });
      });
    });

    describe.skipIf(isJSDOM)('pointerdown removal', () => {
      it('moves focus to the popup when a focused child is removed on pointerdown and outside press still dismisses', async () => {
        function Test() {
          const [showButton, setShowButton] = signal(true);
          return (
            <TestPopover
              rootProps={{ defaultOpen: true, modal: 'trap-focus' }}
              popupProps={{
                children: () => (
                  <Show when={showButton()}>
                    <button data-testid="remove" onPointerDown={() => setShowButton(false)}>
                      Remove on pointer down
                    </button>
                  </Show>
                ),
              }}
            />
          );
        }

        const user = userEvent.setup();
        render(() => <Test />);

        const removeButton = screen.getByTestId('remove');
        await waitFor(() => {
          expect(removeButton).toHaveFocus();
        });
        fireEvent.pointerDown(removeButton);

        const popup = screen.getByTestId('popover-popup');
        await waitFor(() => {
          expect(popup).toHaveFocus();
        });

        await user.click(document.body);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });
    });

    describe('prop: actionsRef', () => {
      // Its effect runs before the Root's in the flush that renders the popup as closed.
      function UnmountOnClose(props: {
        open: boolean;
        actionsRef: { current: Popover.Root.Actions | null };
      }) {
        createEffect(
          () => props.open,
          (open) => {
            if (!open) {
              props.actionsRef.current!.unmount();
            }
          },
        );
        return null;
      }

      it('unmounts the popover when the `unmount` method is called', async () => {
        const actionsRef = {
          current: {
            unmount: vi.fn(),
            close: vi.fn(),
          },
        };

        const user = userEvent.setup();
        render(() => (
          <TestPopover
            rootProps={{
              actionsRef,
              onOpenChange: (open, details) => {
                details.preventUnmountOnClose();
              },
            }}
          />
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        await user.click(trigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        await user.click(trigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        actionsRef.current.unmount();
        flush();

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });

      it('does not repeat closing completion when `unmount` is called after the automatic unmount', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();

        const user = userEvent.setup();
        render(() => <TestPopover rootProps={{ actionsRef, onOpenChangeComplete }} />);

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);

        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
      });

      it('keeps the opt-out when a controlled close is applied in a transition', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();
        function App() {
          const [open, setOpen] = createSignal(true);
          return (
            <TestPopover
              rootProps={{
                open: open(),
                actionsRef,
                onOpenChangeComplete,
                onOpenChange: (nextOpen, details) => {
                  if (!nextOpen) {
                    details.preventUnmountOnClose();
                  }
                  // React.startTransition(() => setOpen(nextOpen))
                  setOpen(nextOpen);
                },
              }}
            />
          );
        }

        const user = userEvent.setup();
        render(() => <App />);
        const trigger = screen.getByRole('button', { name: 'Toggle' });
        await user.click(trigger);
        await waitFor(() => {
          expect(trigger).toHaveAttribute('aria-expanded', 'false');
        });
        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);

        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toBe(null);
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
      });

      it('ignores `unmount` while the popup is open', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();
        render(() => (
          <TestPopover rootProps={{ defaultOpen: true, actionsRef, onOpenChangeComplete }} />
        ));
        const popup = screen.getByRole('dialog');

        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();

        expect(screen.getByRole('dialog')).toBe(popup);
        expect(popup).not.toHaveAttribute('data-starting-style');
        expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      });

      it('unmounts when `close` and `unmount` are called in one batch', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();
        render(() => (
          <TestPopover
            rootProps={{
              defaultOpen: true,
              actionsRef,
              onOpenChangeComplete,
              onOpenChange: (open, details) => {
                if (!open) {
                  details.preventUnmountOnClose();
                }
              },
            }}
          />
        ));

        actionsRef.current!.close();
        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).toBe(null);
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
      });

      it('unmounts when `close` and `unmount` are called in one batch while controlled', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();

        function App() {
          const [open, setOpen] = createSignal(true);
          return (
            <TestPopover
              rootProps={{
                open: open(),
                actionsRef,
                onOpenChangeComplete,
                onOpenChange: (nextOpen, details) => {
                  if (!nextOpen) {
                    details.preventUnmountOnClose();
                  }
                  setOpen(nextOpen);
                },
              }}
            />
          );
        }

        render(() => <App />);

        actionsRef.current!.close();
        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).toBe(null);
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
      });

      it('still unmounts on a later close after `unmount` was called while open', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();
        const user = userEvent.setup();
        render(() => (
          <TestPopover rootProps={{ defaultOpen: true, actionsRef, onOpenChangeComplete }} />
        ));

        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).not.toBe(null);

        await user.click(screen.getByRole('button', { name: 'Toggle' }));
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });

      it('still unmounts on a later close after `unmount` and a reopen in one batch', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();
        let reopenOnComplete = true;
        let optOut = true;
        function App() {
          const [open, setOpen] = createSignal(true);
          return (
            <TestPopover
              rootProps={{
                open: open(),
                actionsRef,
                onOpenChange: (nextOpen, details) => {
                  if (!nextOpen && optOut) {
                    details.preventUnmountOnClose();
                  }
                  setOpen(nextOpen);
                },
                onOpenChangeComplete: (nextOpen) => {
                  onOpenChangeComplete(nextOpen);
                  // An exit-animation callback that reopens right after it unmounts.
                  if (!nextOpen && reopenOnComplete) {
                    reopenOnComplete = false;
                    setOpen(true);
                  }
                },
              }}
            />
          );
        }

        const user = userEvent.setup();
        render(() => <App />);
        actionsRef.current!.close();
        flush();
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).not.toBe(null);

        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);

        optOut = false;
        await user.click(screen.getByRole('button', { name: 'Toggle' }));
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(2);
      });

      it('completes closing once when `unmount` is called twice in one batch', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();
        const user = userEvent.setup();
        render(() => (
          <TestPopover
            rootProps={{
              defaultOpen: true,
              actionsRef,
              onOpenChangeComplete,
              onOpenChange: (open, details) => {
                if (!open) {
                  details.preventUnmountOnClose();
                }
              },
            }}
          />
        ));

        await user.click(screen.getByRole('button', { name: 'Toggle' }));
        expect(screen.queryByRole('dialog')).not.toBe(null);

        actionsRef.current!.unmount();
        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toBe(null);
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
      });

      it('completes closing once when a popup descendant calls `unmount` on a controlled close', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();

        function App() {
          const [open, setOpen] = createSignal(true);
          return (
            <>
              <button onClick={() => setOpen(false)}>Close</button>
              <TestPopover
                rootProps={{ open: open(), actionsRef, onOpenChangeComplete }}
                popupProps={{
                  render: (props, state) => (
                    <div {...props}>
                      <UnmountOnClose open={state.open} actionsRef={actionsRef} />
                    </div>
                  ),
                }}
              />
            </>
          );
        }

        const user = userEvent.setup();
        render(() => <App />);
        expect(screen.queryByRole('dialog')).not.toBe(null);

        await user.click(screen.getByRole('button', { name: 'Close' }));
        await flushMicrotasks();
        expect(screen.queryByRole('dialog')).toBe(null);
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
      });

      it('completes closing once when a popup descendant calls `unmount` in the commit that applies a pending `unmount`', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();

        render(() => (
          <TestPopover
            rootProps={{ defaultOpen: true, actionsRef, onOpenChangeComplete }}
            popupProps={{
              render: (props, state) => (
                <div {...props}>
                  <UnmountOnClose open={state.open} actionsRef={actionsRef} />
                </div>
              ),
            }}
          />
        ));

        actionsRef.current!.close();
        actionsRef.current!.unmount();
        flush();
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).toBe(null);
        expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
      });

      it('drops `unmount` when a controlled close is declined', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        const onOpenChangeComplete = vi.fn();
        render(() => (
          <TestPopover
            rootProps={{
              open: true,
              actionsRef,
              onOpenChangeComplete,
              onOpenChange: (nextOpen, details) => {
                if (!nextOpen) {
                  details.preventUnmountOnClose();
                  actionsRef.current!.unmount();
                }
              },
            }}
          />
        ));

        actionsRef.current!.close();
        flush();
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      });

      it('closes the popover when the `close` method is called', async () => {
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
        render(() => <TestPopover rootProps={{ defaultOpen: true, actionsRef }} />);

        actionsRef.current!.close();
        flush();

        await waitFor(() => {
          expect(screen.queryByText('Content')).toBe(null);
        });
      });

      it('clears the active trigger when `unmount` is called right after a controlled close', async () => {
        let setOpenExternal!: (open: boolean) => void;

        function App() {
          const [open, setOpen] = createSignal(false);
          setOpenExternal = setOpen;
          const actionsRef: { current: Popover.Root.Actions | null } = { current: null };

          // Runs before the Root re-renders with the synced `open` prop, so the unmount is deferred
          // to the closing commit.
          createEffect(open, (isOpen) => {
            if (!isOpen) {
              actionsRef.current?.unmount();
            }
          });

          return (
            <Popover.Root open={open()} onOpenChange={setOpen} actionsRef={actionsRef}>
              <Popover.Trigger>Trigger 1</Popover.Trigger>
              <Popover.Trigger>Trigger 2</Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup data-testid="popup">Content</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          );
        }

        const user = userEvent.setup();
        render(() => <App />);
        const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });

        await user.click(trigger1);
        await waitFor(() => {
          expect(trigger1).toHaveAttribute('aria-expanded', 'true');
        });

        setOpenExternal(false);
        flush();
        await waitFor(() => {
          expect(screen.queryByTestId('popup')).toBe(null);
        });

        setOpenExternal(true);
        flush();
        await waitFor(() => {
          expect(screen.queryByTestId('popup')).not.toBe(null);
        });

        expect(trigger1).toHaveAttribute('aria-expanded', 'false');
      });

      it('clears the active trigger when a popup part calls `unmount` as a controlled close renders', async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        let setOpenExternal!: (open: boolean) => void;
        const actionsRef: { current: Popover.Root.Actions | null } = { current: null };

        function App() {
          const [open, setOpen] = createSignal(false);
          setOpenExternal = setOpen;

          return (
            <Popover.Root open={open()} onOpenChange={setOpen} actionsRef={actionsRef}>
              <Popover.Trigger>Trigger 1</Popover.Trigger>
              <Popover.Trigger>Trigger 2</Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup
                    data-testid="popup"
                    render={(props, state) => (
                      <div {...props}>
                        <UnmountOnClose open={state.open} actionsRef={actionsRef} />
                      </div>
                    )}
                  />
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          );
        }

        const user = userEvent.setup();
        render(() => <App />);
        const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });

        await user.click(trigger1);
        await waitFor(() => {
          expect(trigger1).toHaveAttribute('aria-expanded', 'true');
        });

        // A pending exit animation leaves the part's `unmount` call as the only one.
        Object.defineProperty(screen.getByTestId('popup'), 'getAnimations', {
          value: () => [{ finished: new Promise(() => {}) }],
          configurable: true,
        });

        setOpenExternal(false);
        flush();
        await waitFor(() => {
          expect(screen.queryByTestId('popup')).toBe(null);
        });

        setOpenExternal(true);
        flush();
        await waitFor(() => {
          expect(screen.queryByTestId('popup')).not.toBe(null);
        });

        expect(trigger1).toHaveAttribute('aria-expanded', 'false');
      });
    });

    describe('prop: modal', () => {
      it.each([
        {
          name: 'a click',
          open: (user: MouseUser, trigger: HTMLElement) => user.click(trigger),
        },
        {
          name: 'a tap',
          open: async (_: MouseUser, trigger: HTMLElement) => tapWithTouch(trigger),
        },
      ])('renders an internal backdrop when `true` and opened by $name', async ({ open }) => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <TestPopover rootProps={{ modal: true }} />
            <button>Outside</button>
          </div>
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });

        await open(user, trigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const positioner = screen.getByTestId('positioner');

        expect(positioner.previousElementSibling).toHaveAttribute('role', 'presentation');
      });

      it('should only render focus guards inside the popup when `true`', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <TestPopover
              rootProps={{ modal: true }}
              popupProps={{ children: () => <Popover.Close>Close</Popover.Close> }}
            />
          </div>
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });

        await user.click(trigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        expect(
          trigger.previousElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false,
        ).toBe(false);
        expect(trigger.nextElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false).toBe(
          false,
        );
        expect(
          document.querySelectorAll('[data-base-ui-focus-guard][data-type="inside"]'),
        ).toHaveLength(2);
      });

      it('should keep trigger focus guards when `true` without a close part', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <TestPopover
              rootProps={{ defaultOpen: true, modal: true }}
              popupProps={{ children: () => <input data-testid="input-inside" /> }}
              afterTrigger={() => <input data-testid="focus-target" />}
            />
          </div>
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        expect(trigger.previousElementSibling).toHaveAttribute('data-base-ui-focus-guard');
        expect(trigger.nextElementSibling).toHaveAttribute('data-base-ui-focus-guard');

        focus(screen.getByTestId('input-inside'));

        await user.tab();

        expect(screen.getByTestId('focus-target')).toHaveFocus();

        await waitFor(() => {
          expect(screen.queryByTestId('popover-popup')).toBe(null);
        });
      });

      it('should add trigger focus guards when the last close part unmounts and remove them when one mounts', async () => {
        // Solid: upstream re-renders with `setProps`; a signal shows or hides each close part, so
        // the first one stays mounted throughout as upstream's keyed element does.
        const [closeParts, setCloseParts] = createSignal(2);
        render(() => (
          <TestPopover
            rootProps={{ defaultOpen: true, modal: true }}
            popupProps={{
              children: () => (
                <>
                  <Show when={closeParts() >= 1}>
                    <Popover.Close>Close</Popover.Close>
                  </Show>
                  <Show when={closeParts() >= 2}>
                    <Popover.Close>Close 2</Popover.Close>
                  </Show>
                </>
              ),
            }}
          />
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        expect(
          trigger.previousElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false,
        ).toBe(false);

        setCloseParts(1);
        flush();
        expect(
          trigger.previousElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false,
        ).toBe(false);

        setCloseParts(0);
        flush();
        expect(trigger.previousElementSibling).toHaveAttribute('data-base-ui-focus-guard');
        expect(trigger.nextElementSibling).toHaveAttribute('data-base-ui-focus-guard');

        setCloseParts(1);
        flush();
        expect(
          trigger.previousElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false,
        ).toBe(false);
        expect(trigger.nextElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false).toBe(
          false,
        );
      });

      it('should render trigger focus guards when reopened after its close part was removed while closed', async () => {
        const [withClose, setWithClose] = createSignal(true);
        const user = userEvent.setup();
        render(() => (
          <TestPopover
            rootProps={{ modal: true }}
            popupProps={{
              children: () => (
                <Show when={withClose()} fallback={<input data-testid="input-inside" />}>
                  <Popover.Close>Close</Popover.Close>
                </Show>
              ),
            }}
          />
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });
        expect(
          trigger.previousElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false,
        ).toBe(false);

        await user.keyboard('[Escape]');
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });

        setWithClose(false);
        flush();
        await user.click(trigger);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });
        expect(trigger.previousElementSibling).toHaveAttribute('data-base-ui-focus-guard');
        expect(trigger.nextElementSibling).toHaveAttribute('data-base-ui-focus-guard');
      });

      it('should not render trigger focus guards while the popup is replaced by a fallback', async () => {
        // Solid: upstream re-renders with `setProps`; signals switch the positioner's fallback and
        // the popup's content.
        const [loading, setLoading] = createSignal(false);
        const [withClose, setWithClose] = createSignal(true);
        const user = userEvent.setup();
        render(() => (
          <TestPopover
            rootProps={{ defaultOpen: true, modal: true }}
            positionerProps={{
              render: (props) => <div {...props}>{loading() ? 'Loading' : props.children}</div>,
            }}
            popupProps={{
              children: () => (
                <Show when={withClose()} fallback={<input />}>
                  <Popover.Close>Close</Popover.Close>
                </Show>
              ),
            }}
            afterTrigger={() => <button>After</button>}
          />
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        expect(screen.queryByRole('dialog')).not.toBe(null);

        setLoading(true);
        flush();
        expect(screen.queryByRole('dialog')).toBe(null);
        expect(screen.getByTestId('positioner')).toHaveTextContent('Loading');
        expect(
          trigger.previousElementSibling?.hasAttribute('data-base-ui-focus-guard') ?? false,
        ).toBe(false);

        focus(trigger);
        await user.tab();
        expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();

        setWithClose(false);
        setLoading(false);
        flush();
        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(trigger.previousElementSibling).toHaveAttribute('data-base-ui-focus-guard');
        expect(trigger.nextElementSibling).toHaveAttribute('data-base-ui-focus-guard');
      });

      it('should not render an internal backdrop when `false`', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <TestPopover rootProps={{ modal: false }} />
            <button>Outside</button>
          </div>
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });

        await user.click(trigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const positioner = screen.getByTestId('positioner');

        expect(positioner.previousElementSibling).toBe(null);
      });

      describe('with openOnHover', () => {
        clock.withFakeTimers();

        it('enables modal behavior after a hover-open is clicked', async () => {
          render(() => (
            <TestPopover
              rootProps={{ modal: true }}
              triggerProps={{ openOnHover: true, delay: 0 }}
            />
          ));

          const trigger = screen.getByRole('button', { name: 'Toggle' });

          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);

          await flushMicrotasks();
          expect(screen.queryByRole('dialog')).not.toBe(null);

          const positioner = screen.getByTestId('positioner');
          expect(positioner.previousElementSibling).toBe(null);

          clock.tick(PATIENT_CLICK_THRESHOLD - 1);
          fireEvent.click(trigger);

          await flushMicrotasks();

          expect(positioner.previousElementSibling).toHaveAttribute('role', 'presentation');
        });

        it('reopens on hover after an impatient click is followed by a close button press', async () => {
          render(() => (
            <TestPopover
              triggerProps={{ openOnHover: true, delay: 100 }}
              popupProps={{ children: () => <Popover.Close>Close</Popover.Close> }}
            />
          ));

          const trigger = screen.getByRole('button', { name: 'Toggle' });

          fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger, { movementX: 10, movementY: 0 });

          clock.tick(100);
          await flushMicrotasks();

          expect(screen.queryByRole('dialog')).not.toBe(null);

          clock.tick(PATIENT_CLICK_THRESHOLD - 1);
          fireEvent.click(trigger);
          await flushMicrotasks();

          fireEvent.click(screen.getByRole('button', { name: 'Close' }));
          await flushMicrotasks();

          expect(screen.queryByRole('dialog')).toBe(null);

          // Re-enter with mouse events only. A fresh pointerenter can be
          // missed after the click-driven close, but hover should still work.
          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger, { movementX: 10, movementY: 0 });

          clock.tick(100);
          await flushMicrotasks();

          expect(screen.queryByRole('dialog')).not.toBe(null);
        });
      });
    });

    describe.skipIf(isJSDOM)('scroll locking', () => {
      describe('touch scroll lock', () => {
        it.each([
          { name: 'unmounted while closed', keepMounted: false },
          { name: 'kept mounted while closed', keepMounted: true },
        ])(
          'applies scroll lock when a touch-opened popup $name covers the viewport width',
          async ({ keepMounted }) => {
            render(() => (
              <Popover.Root modal>
                <Popover.Trigger>Open</Popover.Trigger>
                <Popover.Portal keepMounted={keepMounted}>
                  <Popover.Positioner
                    data-testid="positioner"
                    style={{ width: 'calc(100vw - 10px)' }}
                  >
                    <Popover.Popup>Content</Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            ));

            const trigger = screen.getByRole('button', { name: 'Open' });

            fireEvent.pointerDown(trigger, { pointerType: 'touch' });
            fireEvent.mouseDown(trigger);
            fireEvent.click(trigger, { detail: 1 });

            const popup = await screen.findByRole('dialog');
            const doc = popup.ownerDocument;

            await waitFor(() => {
              expect(isScrollLocked(doc)).toBe(true);
            });
          },
        );

        it.each([
          { name: 'unmounted while closed', keepMounted: false },
          { name: 'kept mounted while closed', keepMounted: true },
        ])(
          'does not apply scroll lock when a touch-opened popup $name is narrower than the viewport',
          async ({ keepMounted }) => {
            render(() => (
              <Popover.Root modal>
                <Popover.Trigger>Open</Popover.Trigger>
                <Popover.Portal keepMounted={keepMounted}>
                  <Popover.Positioner data-testid="positioner" style={{ width: '240px' }}>
                    <Popover.Popup>Content</Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            ));

            const trigger = screen.getByRole('button', { name: 'Open' });

            fireEvent.pointerDown(trigger, { pointerType: 'touch' });
            fireEvent.mouseDown(trigger);
            fireEvent.click(trigger, { detail: 1 });

            const popup = await screen.findByRole('dialog');
            const doc = popup.ownerDocument;

            await new Promise<void>((resolve) => {
              requestAnimationFrame(() => resolve());
            });
            flush();

            expect(isScrollLocked(doc)).toBe(false);
          },
        );
      });
    });

    describe('nested popup interactions', () => {
      it('returns focus through nested programmatic popovers in close order', async () => {
        function Test() {
          const [childOpen, setChildOpen] = createSignal(false);

          return (
            <Popover.Root>
              <Popover.Trigger>Parent trigger</Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup data-testid="parent-popup">
                    <button type="button" onClick={() => setChildOpen(true)}>
                      Open child programmatically
                    </button>

                    <Popover.Root
                      open={childOpen()}
                      triggerId="child-reference"
                      onOpenChange={setChildOpen}
                    >
                      <Popover.Trigger id="child-reference">Child reference</Popover.Trigger>
                      <Popover.Portal>
                        <Popover.Positioner>
                          <Popover.Popup data-testid="child-popup">
                            <Popover.Close>Close child</Popover.Close>
                          </Popover.Popup>
                        </Popover.Positioner>
                      </Popover.Portal>
                    </Popover.Root>

                    <Popover.Close>Close parent</Popover.Close>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          );
        }

        const user = userEvent.setup();
        render(() => <Test />);

        const parentTrigger = screen.getByRole('button', { name: 'Parent trigger' });
        await user.click(parentTrigger);

        await waitFor(() => {
          expect(screen.queryByTestId('parent-popup')).not.toBe(null);
        });

        const childOpener = screen.getByRole('button', {
          name: 'Open child programmatically',
        });
        await user.click(childOpener);

        await waitFor(() => {
          expect(screen.queryByTestId('child-popup')).not.toBe(null);
        });

        await user.click(screen.getByRole('button', { name: 'Close child' }));

        await waitFor(() => {
          expect(screen.queryByTestId('child-popup')).toBe(null);
        });
        expect(childOpener).toHaveFocus();
        expect(screen.queryByTestId('parent-popup')).not.toBe(null);

        await user.click(screen.getByRole('button', { name: 'Close parent' }));

        await waitFor(() => {
          expect(screen.queryByTestId('parent-popup')).toBe(null);
        });
        expect(parentTrigger).toHaveFocus();
      });

      it('keeps the parent popover open when press starts in nested popover and ends outside', async () => {
        function Test() {
          return (
            <div>
              <button type="button" data-testid="outside">
                Outside
              </button>

              <Popover.Root defaultOpen>
                <Popover.Trigger>Parent</Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner>
                    <Popover.Popup data-testid="parent-popup">
                      <Popover.Root>
                        <Popover.Trigger>Child</Popover.Trigger>
                        <Popover.Portal>
                          <Popover.Positioner>
                            <Popover.Popup data-testid="child-popup">Child content</Popover.Popup>
                          </Popover.Positioner>
                        </Popover.Portal>
                      </Popover.Root>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            </div>
          );
        }

        render(() => <Test />);

        expect(screen.queryByTestId('parent-popup')).not.toBe(null);

        const childTrigger = screen.getByRole('button', { name: 'Child' });

        fireEvent.click(childTrigger);

        const childPopup = await screen.findByTestId('child-popup');
        const outside = screen.getByTestId('outside');

        fireEvent.pointerDown(childPopup, { pointerType: 'mouse', button: 0 });
        fireEvent.click(outside);

        await waitFor(() => {
          expect(screen.queryByTestId('parent-popup')).not.toBe(null);
        });
        expect(screen.queryByTestId('child-popup')).not.toBe(null);
      });

      it.skipIf(isJSDOM)(
        'should not close popover when scrolling nested popup on touch',
        async () => {
          const fruits = Array.from({ length: 50 }, (_, i) => i);
          render(() => (
            <TestPopover
              rootProps={{ defaultOpen: true }}
              popupProps={{
                children: () => (
                  <Combobox.Root items={fruits} defaultOpen>
                    <Combobox.Input placeholder="Choose a fruit" />
                    <Combobox.Portal>
                      <Combobox.Positioner>
                        <Combobox.Popup
                          data-testid="combobox-popup"
                          style={{ 'max-height': '200px', overflow: 'auto' }}
                        >
                          <Combobox.List>
                            {(item: number) => (
                              <Combobox.Item value={item} style={{ height: '100px' }}>
                                {item}
                              </Combobox.Item>
                            )}
                          </Combobox.List>
                        </Combobox.Popup>
                      </Combobox.Positioner>
                    </Combobox.Portal>
                  </Combobox.Root>
                ),
              }}
            />
          ));

          const popoverPopup = screen.getByTestId('popover-popup');
          expect(popoverPopup).not.toBe(null);

          await flushMicrotasks();

          const comboboxPopup = screen.getByTestId('combobox-popup');
          expect(comboboxPopup).not.toBe(null);

          // Simulate touch scroll: touchstart + touchmove on the scrollable list
          const touch1 = new Touch({
            identifier: 1,
            target: comboboxPopup,
            clientX: 100,
            clientY: 100,
          });

          fireEvent.touchStart(comboboxPopup, {
            touches: [touch1],
          });

          // Wait for the markInsideReactTree timeout to finish
          await new Promise((resolve) => {
            setTimeout(resolve);
          });

          const touch2 = new Touch({
            identifier: 1,
            target: comboboxPopup,
            clientX: 100,
            clientY: 50,
          });

          fireEvent.touchMove(comboboxPopup, {
            touches: [touch2],
          });

          fireEvent.touchEnd(comboboxPopup, {
            changedTouches: [touch2],
          });

          await flushMicrotasks();

          expect(screen.queryByTestId('popover-popup')).not.toBe(null);
          expect(screen.queryByTestId('combobox-popup')).not.toBe(null);
        },
      );

      it('should close child popover when clicking parent popover', async () => {
        const user = userEvent.setup();
        render(() => (
          <TestPopover
            triggerProps={{ 'data-testid': 'parent-trigger' } as Popover.Trigger.Props}
            popupProps={{
              'data-testid': 'parent-popup',
              children: () => (
                <ContainedTriggerPopover
                  triggerProps={{ 'data-testid': 'child-trigger' } as Popover.Trigger.Props}
                  popupProps={{ 'data-testid': 'child-popup', children: () => null }}
                />
              ),
            }}
          />
        ));

        expect(screen.queryByTestId('parent-popup')).toBe(null);
        expect(screen.queryByTestId('child-popup')).toBe(null);

        const parentTrigger = screen.getByTestId('parent-trigger');
        await user.click(parentTrigger);
        await flushMicrotasks();

        const parentPopup = screen.getByTestId('parent-popup');

        expect(parentPopup).not.toBe(null);
        expect(screen.queryByTestId('child-popup')).toBe(null);

        const childTrigger = screen.getByTestId('child-trigger');
        await user.click(childTrigger);
        await flushMicrotasks();

        expect(parentPopup).not.toBe(null);
        expect(screen.getByTestId('child-popup')).not.toBe(null);

        await user.click(parentPopup);
        await flushMicrotasks();

        expect(screen.queryByTestId('parent-popup')).not.toBe(null);
        expect(screen.queryByTestId('child-popup')).toBe(null);
      });
    });
  });

  it('keeps the popover open when Escape closes a nested dialog after a backdrop press', async () => {
    const onPopoverOpenChange = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <Popover.Root defaultOpen onOpenChange={onPopoverOpenChange}>
        <Popover.Trigger>Popover trigger</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup data-testid="popover">
              <Dialog.Root disablePointerDismissal>
                <Dialog.Trigger>Open dialog</Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Backdrop data-testid="backdrop" />
                  <Dialog.Popup data-testid="dialog">
                    <input data-testid="input" />
                  </Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    await user.click(screen.getByRole('button', { name: 'Open dialog' }));
    await waitFor(() => {
      expect(screen.getByTestId('input')).toHaveFocus();
    });

    // `disablePointerDismissal` keeps the dialog open, but the press still moves focus to the body.
    await user.click(screen.getByTestId('backdrop'));
    expect(document.activeElement).toBe(document.body);
    expect(screen.queryByTestId('dialog')).not.toBe(null);

    await user.keyboard('[Escape]');

    await waitFor(() => {
      expect(screen.queryByTestId('dialog')).toBe(null);
    });
    expect(screen.queryByTestId('popover')).not.toBe(null);
    expect(onPopoverOpenChange).not.toHaveBeenCalled();
  });

  describe('outside press in a dialog outside its React tree', () => {
    type User = ReturnType<typeof userEvent.setup>;
    it.each([
      {
        name: 'clicking a button',
        submits: false,
        press: async (user: User) => {
          await user.click(screen.getByRole('button', { name: 'Inside dialog' }));
        },
      },
      {
        // Implicit form submission dispatches a click on the submit button.
        name: 'pressing Enter in a form input',
        submits: true,
        press: async (user: User) => {
          await user.keyboard('[Enter]');
        },
      },
    ])(
      'stays open when $name inside a modal dialog opened after it',
      async ({ press, submits }) => {
        const dialogHandle = Dialog.createHandle();
        const onPopoverOpenChange = vi.fn();
        const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());

        const user = userEvent.setup();
        render(() => (
          <>
            <Popover.Root defaultOpen onOpenChange={onPopoverOpenChange}>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup data-testid="popover">
                    <Dialog.Trigger handle={dialogHandle}>Open dialog</Dialog.Trigger>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
            <Dialog.Root handle={dialogHandle}>
              <Dialog.Portal>
                <Dialog.Popup data-testid="dialog">
                  <form onSubmit={onSubmit}>
                    <input data-testid="input" />
                    <button type="submit">Submit</button>
                  </form>
                  <button type="button">Inside dialog</button>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        ));

        await user.click(screen.getByRole('button', { name: 'Open dialog' }));
        await waitFor(() => {
          expect(screen.queryByTestId('dialog')).not.toBe(null);
        });
        expect(screen.queryByTestId('popover')).not.toBe(null);
        await waitFor(() => {
          expect(screen.getByTestId('input')).toHaveFocus();
        });

        await press(user);
        flush();

        expect(onSubmit.mock.calls.length).toBe(submits ? 1 : 0);
        expect(screen.queryByTestId('dialog')).not.toBe(null);
        expect(screen.queryByTestId('popover')).not.toBe(null);
        expect(onPopoverOpenChange).not.toHaveBeenCalled();
      },
    );

    it('closes when pressing inside a modal dialog opened before it', async () => {
      const popoverHandle = Popover.createHandle();
      const onPopoverOpenChange = vi.fn();

      const user = userEvent.setup();
      render(() => (
        <>
          <Dialog.Root defaultOpen>
            <Dialog.Portal>
              <Dialog.Popup data-testid="dialog">
                <Popover.Trigger handle={popoverHandle}>Open popover</Popover.Trigger>
                {/* Keeps focus where it is, so only the outside press can close the popover. */}
                <button type="button" onMouseDown={(event) => event.preventDefault()}>
                  Inside dialog
                </button>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
          <Popover.Root handle={popoverHandle} onOpenChange={onPopoverOpenChange}>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popover" />
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </>
      ));

      await user.click(screen.getByRole('button', { name: 'Open popover' }));
      await waitFor(() => {
        expect(screen.queryByTestId('popover')).not.toBe(null);
      });
      onPopoverOpenChange.mockClear();

      await user.click(screen.getByRole('button', { name: 'Inside dialog' }));

      await waitFor(() => {
        expect(screen.queryByTestId('popover')).toBe(null);
      });
      expect(onPopoverOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
      expect(screen.queryByTestId('dialog')).not.toBe(null);
    });
  });

  describe('preventUnmountOnClose()', () => {
    it('does not close again on focus out after the popup closed', async () => {
      const onOpenChange = vi.fn();

      const user = userEvent.setup();
      render(() => (
        <>
          <Popover.Root
            onOpenChange={(open, details) => {
              onOpenChange(open, details.reason);
              details.preventUnmountOnClose();
            }}
          >
            <Popover.Trigger>Toggle</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popup" initialFocus={false}>
                  Content
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <button type="button">After</button>
        </>
      ));
      const trigger = screen.getByRole('button', { name: 'Toggle' });

      await user.click(trigger);
      expect(trigger).toHaveFocus();
      await user.keyboard('[Escape]');
      flush();
      expect(trigger).not.toHaveAttribute('data-popup-open');
      expect(screen.getByTestId('popup')).toBeInTheDocument();

      await user.tab();
      await flushMicrotasks();

      expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
      expect(onOpenChange.mock.calls).toEqual([
        [true, REASONS.triggerPress],
        [false, REASONS.escapeKey],
      ]);
    });

    it('does not leak from a canceled close into a synchronous second close', async () => {
      const popover = Popover.createHandle();

      function App() {
        const closeAttemptsRef = { current: 0 };

        return (
          <>
            <button type="button" onClick={() => popover.close()}>
              Close popover
            </button>
            <Popover.Root
              handle={popover}
              defaultOpen
              defaultTriggerId="trigger"
              onOpenChange={(open, details) => {
                if (open) {
                  return;
                }

                closeAttemptsRef.current += 1;

                if (closeAttemptsRef.current === 1) {
                  details.preventUnmountOnClose();
                  details.cancel();
                  popover.close();
                }
              }}
            >
              <Popover.Trigger handle={popover} id="trigger">
                Toggle
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup data-testid="popup">Content</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </>
        );
      }

      const user = userEvent.setup();
      render(() => <App />);

      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });

      await user.click(screen.getByRole('button', { name: 'Close popover' }));

      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    });

    it('unmounts on a normal close after a prevented close and initially open remount', async () => {
      const popover = Popover.createHandle();

      function App() {
        const [showRoot, setShowRoot] = createSignal(true);
        const [remountOpen, setRemountOpen] = createSignal(false);
        const preventNextUnmountRef = { current: true };

        return (
          <>
            <button type="button" onClick={() => setShowRoot(false)}>
              Unmount root
            </button>
            <button
              type="button"
              onClick={() => {
                setRemountOpen(true);
                setShowRoot(true);
              }}
            >
              Remount open
            </button>
            <Show when={showRoot()}>
              <Popover.Root
                handle={popover}
                defaultOpen={remountOpen()}
                defaultTriggerId="trigger"
                onOpenChange={(open, details) => {
                  if (!open && preventNextUnmountRef.current) {
                    preventNextUnmountRef.current = false;
                    details.preventUnmountOnClose();
                  }
                }}
              >
                <Popover.Trigger handle={popover} id="trigger">
                  Toggle
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner>
                    <Popover.Popup data-testid="popup">Content</Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            </Show>
          </>
        );
      }

      const user = userEvent.setup();
      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Toggle' });

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });

      await user.click(trigger);
      await waitFor(() => {
        expect(trigger).not.toHaveAttribute('data-popup-open');
      });
      expect(screen.queryByTestId('popup')).not.toBe(null);

      await user.click(screen.getByRole('button', { name: 'Unmount root' }));
      flush();
      expect(screen.queryByTestId('popup')).toBe(null);

      await user.click(screen.getByRole('button', { name: 'Remount open' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Toggle' })).toHaveAttribute('data-popup-open');
      });
      expect(screen.queryByTestId('popup')).not.toBe(null);

      await user.click(screen.getByRole('button', { name: 'Toggle' }));
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    });
  });
  describe('data-instant with a controlled `open` prop', () => {
    function ControlledPopover(props: { setOpenRef: { current: ((open: boolean) => void) | null } }) {
      const [open, setOpen] = createSignal(false);
      // React.useImperativeHandle(props.setOpenRef, () => setOpen, [])
      // eslint-disable-next-line solid/reactivity
      props.setOpenRef.current = setOpen;
      return (
        <Popover.Root open={open()} onOpenChange={setOpen}>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal keepMounted>
            <Popover.Positioner>
              <Popover.Popup data-testid="popup">Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    async function renderControlled() {
      const setOpenRef: { current: ((open: boolean) => void) | null } = { current: null };
      const user = userEvent.setup();
      render(() => <ControlledPopover setOpenRef={setOpenRef} />);
      const setOpen = async (open: boolean) => {
        setOpenRef.current?.(open);
        flush();
        await flushMicrotasks();
      };

      focus(screen.getByRole('button', { name: 'Trigger' }));
      await user.keyboard('[Enter]');
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'click');

      return { user, setOpen };
    }

    it('keeps the instant type of a close request the parent accepts', async () => {
      const { user } = await renderControlled();

      await user.keyboard('[Escape]');

      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'dismiss');
    });

    it('drops the instant type of the open request when the prop closes the popup', async () => {
      const { setOpen } = await renderControlled();

      await setOpen(false);

      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      });
      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-instant');
    });

    it('drops the instant type of a dismissal when the prop reopens the popup', async () => {
      const { user, setOpen } = await renderControlled();
      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      });

      await setOpen(true);

      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      });
      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-instant');
    });
  });

  describe('close requests', () => {
    it('reports the active trigger for an outside press close', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();
      render(() => (
        <div>
          <button type="button">Outside</button>
          <Popover.Root onOpenChange={onOpenChange}>
            <Popover.Trigger>Trigger A</Popover.Trigger>
            <Popover.Trigger>Trigger B</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup>Content</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      ));
      const triggerB = screen.getByRole('button', { name: 'Trigger B' });

      await user.click(triggerB);
      flush();
      expect(screen.queryByText('Content')).not.toBe(null);
      fireEvent.click(screen.getByRole('button', { name: 'Outside' }));
      await waitFor(() => {
        expect(screen.queryByText('Content')).toBe(null);
      });

      expect(onOpenChange).toHaveBeenCalledTimes(2);
      expect(onOpenChange.mock.calls[1][1].reason).toBe(REASONS.outsidePress);
      expect(onOpenChange.mock.calls[1][1].trigger).toBe(triggerB);
    });

    it('marks a close without a reason as a dismissal', async () => {
      const handle = Popover.createHandle();
      render(() => (
        <Popover.Root handle={handle} defaultOpen>
          <Popover.Trigger handle={handle}>Trigger</Popover.Trigger>
          <Popover.Portal keepMounted>
            <Popover.Positioner>
              <Popover.Popup data-testid="popup">Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
      expect(screen.getByTestId('popup')).toHaveAttribute('data-open');

      handle.store.setOpen(
        false,
        createChangeEventDetails(undefined as unknown as typeof REASONS.none),
      );
      flush();
      await flushMicrotasks();

      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'dismiss');
    });
  });

  describe('hover open after a dismissal', () => {
    it('renders the open popup without the dismissal instant type', async () => {
      const renders: { open: boolean; instant: string | undefined }[] = [];

      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={0}>
            Trigger
          </Popover.Trigger>
          <Popover.Portal keepMounted>
            <Popover.Positioner>
              <Popover.Popup
                data-testid="popup"
                class={(state) => {
                  renders.push({ open: state.open, instant: state.instant });
                  return undefined;
                }}
              >
                Content
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      });
      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'dismiss');
      await user.unhover(trigger);
      flush();
      renders.length = 0;

      fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      });

      expect(renders.find((entry) => entry.open)).toEqual({ open: true, instant: undefined });
    });

    it('cancels a pending hover open when the `close` action is called', async () => {
      const onOpenChange = vi.fn();
      const actionsRef: { current: Popover.Root.Actions | null } = { current: null };
      render(() => (
        <Popover.Root actionsRef={actionsRef} onOpenChange={onOpenChange}>
          <Popover.Trigger openOnHover delay={100}>
            Trigger
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popup">Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      enterWithMouse(screen.getByRole('button', { name: 'Trigger' }));
      actionsRef.current!.close();
      flush();
      await wait(200);

      expect(onOpenChange).not.toHaveBeenCalled();
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });
  describe('after a close from a trigger', () => {
    function App() {
      const [open, setOpen] = createSignal(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open externally
          </button>
          <Popover.Root open={open()} onOpenChange={setOpen}>
            <Popover.Trigger>Trigger A</Popover.Trigger>
            <Popover.Trigger>Trigger B</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popup">Content</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Popover.Root>
            <Popover.Trigger>Other popover</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="other-popup">Other content</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </>
      );
    }

    it('closes when that trigger is pressed after a controlled open without a trigger', async () => {
      const user = userEvent.setup();
      render(() => <App />);
      const triggerA = screen.getByRole('button', { name: 'Trigger A' });

      await user.click(triggerA);
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      await user.click(triggerA);
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      fireEvent.click(screen.getByRole('button', { name: 'Open externally' }));
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });

      await user.click(triggerA);
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    });

    it('returns focus to that trigger when a later open started from the body', async () => {
      const user = userEvent.setup();
      render(() => <App />);
      const triggerA = screen.getByRole('button', { name: 'Trigger A' });
      const otherTrigger = screen.getByRole('button', { name: 'Other popover' });

      await user.click(triggerA);
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      await user.click(triggerA);
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      // Another popover is the last one opened from a focused element.
      await user.click(otherTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('other-popup')).not.toBe(null);
      });
      await user.click(otherTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('other-popup')).toBe(null);
      });

      otherTrigger.blur();
      flush();
      expect(document.activeElement).toBe(document.body);

      fireEvent.click(screen.getByRole('button', { name: 'Open externally' }));
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveFocus();
      });

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
      await waitFor(() => {
        expect(triggerA).toHaveFocus();
      });
    });
  });

  describe('nested popups from other families', () => {
    function openPopoverOnHover() {
      const trigger = screen.getByRole('button', { name: 'Popover' });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      const positioner = screen.getByTestId('popover-positioner');
      fireEvent.mouseLeave(trigger, { relatedTarget: positioner });
      fireEvent.mouseEnter(positioner);
    }

    it('closes only a tooltip open inside it on the first Escape, and itself on the next', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger>Popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover-popup">
                <Tooltip.Root>
                  <Tooltip.Trigger delay={0}>Tooltip</Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Positioner>
                      <Tooltip.Popup data-testid="tooltip-popup">Hint</Tooltip.Popup>
                    </Tooltip.Positioner>
                  </Tooltip.Portal>
                </Tooltip.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      await user.click(screen.getByRole('button', { name: 'Popover' }));
      const tooltipTrigger = await screen.findByRole('button', { name: 'Tooltip' });
      await waitFor(() => {
        expect(tooltipTrigger).toHaveFocus();
      });
      fireEvent.mouseEnter(tooltipTrigger);
      fireEvent.mouseMove(tooltipTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('tooltip-popup')).not.toBe(null);
      });

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('tooltip-popup')).toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByTestId('popover-popup')).toBeVisible();
      });

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });

    // These pin current behavior, including limitations, so a change to it is a deliberate decision.
    it('currently closes the popover along with a hover-opened preview card inside it on Escape from the popover', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger>Popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover-popup">
                <button type="button">Inside</button>
                <PreviewCard.Root>
                  <PreviewCard.Trigger href="#" delay={0}>
                    Card
                  </PreviewCard.Trigger>
                  <PreviewCard.Portal>
                    <PreviewCard.Positioner>
                      <PreviewCard.Popup data-testid="card-popup">Card content</PreviewCard.Popup>
                    </PreviewCard.Positioner>
                  </PreviewCard.Portal>
                </PreviewCard.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      await user.click(screen.getByRole('button', { name: 'Popover' }));
      const inside = await screen.findByRole('button', { name: 'Inside' });
      focus(inside);

      const cardTrigger = screen.getByText('Card');
      fireEvent.mouseEnter(cardTrigger);
      fireEvent.mouseMove(cardTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('card-popup')).not.toBe(null);
      });
      // Focus stays in the popover, outside the preview card and its trigger.
      expect(inside).toHaveFocus();

      await user.keyboard('{Escape}');

      // Current behavior, not necessarily the desired one: the preview card is in another popup tree,
      // so it doesn't keep the Escape from the popover. Hover content would ideally close on its own.
      await waitFor(() => {
        expect(screen.queryByTestId('card-popup')).toBe(null);
      });
      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });

    it('currently closes a hover-opened popover when the pointer leaves it for a tooltip popup opened inside it', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={0} closeDelay={0}>
            Popover
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="popover-positioner">
              <Popover.Popup data-testid="popover-popup">
                <Tooltip.Root>
                  <Tooltip.Trigger delay={0}>Tooltip</Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Positioner>
                      <Tooltip.Popup data-testid="tooltip-popup">Hint</Tooltip.Popup>
                    </Tooltip.Positioner>
                  </Tooltip.Portal>
                </Tooltip.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      openPopoverOnHover();
      const tooltipTrigger = screen.getByRole('button', { name: 'Tooltip' });
      fireEvent.mouseEnter(tooltipTrigger);
      fireEvent.mouseMove(tooltipTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('tooltip-popup')).not.toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByTestId('popover-popup')).toBeVisible();
      });

      const tooltipPopup = screen.getByTestId('tooltip-popup');
      fireEvent.mouseLeave(tooltipTrigger, { relatedTarget: tooltipPopup });
      fireEvent.mouseLeave(screen.getByTestId('popover-positioner'), {
        relatedTarget: tooltipPopup,
      });
      fireEvent.mouseEnter(tooltipPopup);

      // A known limitation: a tooltip reads the popup tree but doesn't join it (joining changes other
      // behavior), so its popup doesn't count as part of the popover.
      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });

    it('currently closes a hover-opened popover when the pointer leaves it for a select popup opened inside it', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={0} closeDelay={0}>
            Popover
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="popover-positioner">
              <Popover.Popup data-testid="popover-popup">
                <Select.Root defaultValue="apple">
                  <Select.Trigger data-testid="select-trigger">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner>
                      <Select.Popup data-testid="select-popup">
                        <Select.Item value="apple">Apple</Select.Item>
                        <Select.Item value="banana">Banana</Select.Item>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      openPopoverOnHover();
      const selectTrigger = screen.getByTestId('select-trigger');
      fireEvent.click(selectTrigger);
      await waitFor(() => {
        expect(selectTrigger).toHaveAttribute('aria-expanded', 'true');
      });
      await waitFor(() => {
        expect(screen.getByTestId('popover-popup')).toBeVisible();
      });

      const selectPopup = screen.getByTestId('select-popup');
      fireEvent.mouseLeave(screen.getByTestId('popover-positioner'), {
        relatedTarget: selectPopup,
      });
      fireEvent.mouseEnter(selectPopup);

      // A known limitation: a select reads its interaction data through its own store and doesn't
      // join the popup tree, so its popup doesn't count as part of the popover.
      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });

    function renderPopoverWithMenuTriggers(onOpenChange?: Popover.Root.Props['onOpenChange']) {
      const menuHandle = Menu.createHandle();
      return render(() => (
        <Popover.Root defaultOpen onOpenChange={onOpenChange}>
          <Popover.Trigger>Popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover-popup">
                <Menu.Trigger handle={menuHandle} id="menu-trigger-1" payload={1}>
                  Menu 1
                </Menu.Trigger>
                <Menu.Trigger handle={menuHandle} id="menu-trigger-2" payload={2}>
                  Menu 2
                </Menu.Trigger>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
          <Menu.Root handle={menuHandle}>
            {(arg: { payload: unknown }) => (
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup data-testid="menu-popup">
                    <Menu.Item>{`Item ${String(arg.payload)}`}</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            )}
          </Menu.Root>
        </Popover.Root>
      ));
    }

    it('keeps the popover open while pressing between the triggers of a nested menu', async () => {
      const handlePopoverOpenChange = vi.fn();
      const user = userEvent.setup();
      renderPopoverWithMenuTriggers(handlePopoverOpenChange);

      const menuTrigger1 = screen.getByRole('button', { name: 'Menu 1' });
      const menuTrigger2 = screen.getByRole('button', { name: 'Menu 2' });

      await user.click(menuTrigger1);
      await screen.findByRole('menuitem', { name: 'Item 1' });
      expect(menuTrigger1).toHaveAttribute('aria-expanded', 'true');

      await user.click(menuTrigger2);
      await screen.findByRole('menuitem', { name: 'Item 2' });

      expect(menuTrigger2).toHaveAttribute('aria-expanded', 'true');
      expect(menuTrigger1).toHaveAttribute('aria-expanded', 'false');
      await waitFor(() => {
        expect(screen.getByTestId('popover-popup')).toBeVisible();
      });
      expect(handlePopoverOpenChange).not.toHaveBeenCalled();
    });

    it('closes on Escape after a nested menu that switched triggers has closed', async () => {
      const user = userEvent.setup();
      renderPopoverWithMenuTriggers();

      await user.click(screen.getByRole('button', { name: 'Menu 1' }));
      await screen.findByRole('menuitem', { name: 'Item 1' });
      await user.click(screen.getByRole('button', { name: 'Menu 2' }));
      await screen.findByRole('menuitem', { name: 'Item 2' });

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('menu-popup')).toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByTestId('popover-popup')).toBeVisible();
      });

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });
  });

  describe('popup tree membership', () => {
    it('knows its tree, node and parent from the first render, and registers its node under that id', async () => {
      const stores: Array<{ tree: unknown; nodeId: unknown; parentNodeId: unknown }> = [];
      function Membership(props: { level: number }) {
        const store = usePopoverRootContext();
        // eslint-disable-next-line solid/reactivity
        stores[props.level] ??= {
          tree: store.select('popupTree'),
          nodeId: store.select('popupNodeId'),
          parentNodeId: store.select('popupParentNodeId'),
        };
        return null;
      }

      render(() => (
        <Popover.Root defaultOpen>
          <Membership level={0} />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>
                <Popover.Root defaultOpen>
                  <Membership level={1} />
                  <Popover.Portal>
                    <Popover.Positioner>
                      <Popover.Popup>Inner</Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const [outer, inner] = stores;
      expect(outer.tree).not.toBe(null);
      expect(outer.nodeId).toEqual(expect.any(String));
      expect(outer.parentNodeId).toBe(null);
      expect(inner.tree).toBe(outer.tree);
      expect(inner.parentNodeId).toBe(outer.nodeId);
      const tree = outer.tree as PopupTreeRegistry;
      expect(tree.getNode(inner.nodeId as string)?.parentId).toBe(outer.nodeId);
    });

    it('closes on Escape and on an outside press while a kept-mounted popover nested in it is closed', async () => {
      const user = userEvent.setup();
      render(() => (
        <div>
          <button type="button">Outside</button>
          <Popover.Root>
            <Popover.Trigger>Parent</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="parent">
                  <Popover.Root>
                    <Popover.Trigger>Child</Popover.Trigger>
                    <Popover.Portal keepMounted>
                      <Popover.Positioner>
                        <Popover.Popup data-testid="child">Child</Popover.Popup>
                      </Popover.Positioner>
                    </Popover.Portal>
                  </Popover.Root>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      ));

      const parentTrigger = screen.getByRole('button', { name: 'Parent' });
      await user.click(parentTrigger);
      await screen.findByTestId('parent');
      expect(screen.getByTestId('child')).not.toBeVisible();

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('parent')).toBe(null);
      });

      await user.click(parentTrigger);
      await screen.findByTestId('parent');

      await user.click(screen.getByRole('button', { name: 'Outside' }));
      await waitFor(() => {
        expect(screen.queryByTestId('parent')).toBe(null);
      });
    });

    it('closes on Escape after a nested popover closes once its portal unmounted while open', async () => {
      const [appProps, setProps] = createSignal({ childOpen: true, childPortal: true });
      function App() {
        return (
          <Popover.Root defaultOpen>
            <Popover.Trigger>Parent</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="parent">
                  <button type="button">Inside parent</button>
                  <Popover.Root open={appProps().childOpen}>
                    <Popover.Trigger>Child</Popover.Trigger>
                    <Show when={appProps().childPortal}>
                      <Popover.Portal>
                        <Popover.Positioner>
                          <Popover.Popup data-testid="child">Child</Popover.Popup>
                        </Popover.Positioner>
                      </Popover.Portal>
                    </Show>
                  </Popover.Root>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        );
      }

      const user = userEvent.setup();
      render(() => <App />);
      await waitFor(() => {
        expect(screen.getByTestId('child')).toBeVisible();
      });

      // The nested popover's portal unmounts while it's open, and then the popover closes.
      setProps({ childOpen: true, childPortal: false });
      flush();
      await flushMicrotasks();
      setProps({ childOpen: false, childPortal: false });
      flush();
      await flushMicrotasks();

      const inside = screen.getByRole('button', { name: 'Inside parent' });
      focus(inside);
      await user.keyboard('{Escape}');

      await waitFor(() => {
        expect(screen.queryByTestId('parent')).toBe(null);
      });
    });

    it('closes a hover-opened popover on leave while a kept-mounted popover nested in it is closed', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={0} closeDelay={0}>
            Parent
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="parent-positioner">
              <Popover.Popup data-testid="parent">
                <Popover.Root>
                  <Popover.Trigger>Child</Popover.Trigger>
                  <Popover.Portal keepMounted>
                    <Popover.Positioner>
                      <Popover.Popup data-testid="child">Child</Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Parent' });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      const positioner = screen.getByTestId('parent-positioner');
      fireEvent.mouseLeave(trigger, { relatedTarget: positioner });
      fireEvent.mouseEnter(positioner);
      await waitFor(() => {
        expect(screen.getByTestId('parent')).toBeVisible();
      });
      // The nested popover stays mounted while closed.
      expect(screen.getByTestId('child')).not.toBeVisible();

      fireEvent.mouseLeave(positioner, { relatedTarget: document.body });

      await waitFor(() => {
        expect(screen.queryByTestId('parent')).toBe(null);
      });
    });

    it('keeps a hover-opened popover open when the pointer leaves it for an open popover nested in it', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={0} closeDelay={0}>
            Parent
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="parent-positioner">
              <Popover.Popup data-testid="parent">
                <Popover.Root>
                  <Popover.Trigger openOnHover delay={0} closeDelay={0}>
                    Child
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Positioner data-testid="child-positioner">
                      <Popover.Popup data-testid="child">Child</Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Parent' });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      const positioner = screen.getByTestId('parent-positioner');
      fireEvent.mouseLeave(trigger, { relatedTarget: positioner });
      fireEvent.mouseEnter(positioner);
      const childTrigger = screen.getByRole('button', { name: 'Child' });
      fireEvent.mouseEnter(childTrigger);
      fireEvent.mouseMove(childTrigger);
      await screen.findByTestId('child');
      await waitFor(() => {
        expect(screen.getByTestId('parent')).toBeVisible();
      });

      const childPositioner = screen.getByTestId('child-positioner');
      fireEvent.mouseLeave(childTrigger, { relatedTarget: childPositioner });
      fireEvent.mouseLeave(positioner, { relatedTarget: childPositioner });
      fireEvent.mouseEnter(childPositioner);
      await flushMicrotasks();

      expect(screen.getByTestId('parent')).toBeVisible();
      await waitFor(() => {
        expect(screen.getByTestId('child')).toBeVisible();
      });
    });

    it('closes only a kept-mounted nested popover on Escape from the parent while it is open, then the parent', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger>Parent</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="parent">
                <button type="button">Inside parent</button>
                <Popover.Root>
                  <Popover.Trigger>Child</Popover.Trigger>
                  <Popover.Portal keepMounted>
                    <Popover.Positioner>
                      <Popover.Popup data-testid="child">Child</Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      await user.click(screen.getByRole('button', { name: 'Parent' }));
      await screen.findByTestId('parent');
      expect(screen.getByTestId('child')).not.toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Child' }));
      await waitFor(() => {
        expect(screen.getByTestId('child')).toBeVisible();
      });
      // Solid: the kept-mounted popup can be positioned before its initial focus lands; wait for
      // it, or focusing the parent below leaves from the child's trigger and closes the child.
      await waitFor(() => {
        expect(screen.getByTestId('child')).toHaveFocus();
      });
      const insideParent = screen.getByRole('button', { name: 'Inside parent' });
      focus(insideParent);
      expect(screen.getByTestId('child')).toBeVisible();

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.getByTestId('child')).not.toBeVisible();
      });
      expect(screen.getByTestId('parent')).toBeVisible();

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('parent')).toBe(null);
      });
    });
  });
});

type MouseUser = { click: (element: Element) => Promise<void> };

/** Solid: children passed through the test props may be thunks (see `renderChildren`). */
type WithThunkChildren<P> = Omit<P, 'children'> & {
  children?: JSX.Element | (() => JSX.Element);
};

type TestPopoverProps = {
  rootProps?: Popover.Root.Props<any>;
  triggerProps?: Popover.Trigger.Props;
  portalProps?: WithThunkChildren<Popover.Portal.Props>;
  positionerProps?: Popover.Positioner.Props;
  popupProps?: WithThunkChildren<Popover.Popup.Props> & { 'data-testid'?: string };
  triggerPlacement?: 'before-content' | 'after-content';
  beforeTrigger?: JSX.Element | (() => JSX.Element);
  afterTrigger?: JSX.Element | (() => JSX.Element);
  includeTrigger?: boolean;
};

/**
 * Children passed through the test props are thunks, so they are created inside the part that
 * renders them. They are called untracked: the reactive child expression must not re-create them.
 */
function renderChildren(
  children: JSX.Element | (() => JSX.Element) | undefined,
): JSX.Element | undefined {
  return typeof children === 'function'
    ? untrack(children as () => JSX.Element)
    : (children ?? undefined);
}

function ContainedTriggerPopover(props: TestPopoverProps) {
  const renderPortal = () => (
    <Popover.Portal {...props.portalProps}>
      {renderChildren(props.portalProps?.children)}
      <Popover.Positioner data-testid="positioner" {...props.positionerProps}>
        <Popover.Popup data-testid="popover-popup" {...props.popupProps}>
          {renderChildren(props.popupProps?.children) ?? 'Content'}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );

  const triggerElement = () =>
    (props.includeTrigger ?? true) ? (
      <Popover.Trigger data-testid="trigger" {...props.triggerProps}>
        {props.triggerProps?.children ?? 'Toggle'}
      </Popover.Trigger>
    ) : null;

  return (
    <Popover.Root {...props.rootProps}>
      {(props.triggerPlacement ?? 'before-content') === 'before-content' ? (
        <>
          {triggerElement()}
          {renderChildren(props.afterTrigger)}
          {renderPortal()}
        </>
      ) : (
        <>
          {renderPortal()}
          {triggerElement()}
          {renderChildren(props.afterTrigger)}
        </>
      )}
    </Popover.Root>
  );
}

function DetachedTriggerPopover(props: TestPopoverProps) {
  const popoverHandle = Popover.createHandle();

  const renderTrigger = () => (
    <>
      <Popover.Trigger data-testid="trigger" handle={popoverHandle} {...props.triggerProps}>
        {props.triggerProps?.children ?? 'Toggle'}
      </Popover.Trigger>
      {renderChildren(props.afterTrigger)}
    </>
  );

  return (
    <>
      {(props.triggerPlacement ?? 'before-content') === 'before-content' && renderTrigger()}
      <ContainedTriggerPopover
        rootProps={{ ...props.rootProps, handle: popoverHandle }}
        portalProps={props.portalProps}
        positionerProps={props.positionerProps}
        popupProps={props.popupProps}
        includeTrigger={false}
      />
      {props.triggerPlacement === 'after-content' && renderTrigger()}
    </>
  );
}

function MultipleDetachedTriggersPopover(props: TestPopoverProps) {
  const popoverHandle = Popover.createHandle();

  const renderTriggers = () => (
    <>
      <Popover.Trigger
        handle={popoverHandle}
        // WORKAROUND(shared bug): a spread on the first trigger makes its registration effect
        // re-run after the second trigger's when the Root attaches, so the second one claims the
        // `defaultOpen` popup (upstream claims in tree order). Pass the props one by one instead.
        id={props.triggerProps?.id}
        data-testid={
          (props.triggerProps as Record<string, string> | undefined)?.['data-testid'] ?? 'trigger'
        }
        openOnHover={props.triggerProps?.openOnHover}
        delay={props.triggerProps?.delay}
        closeDelay={props.triggerProps?.closeDelay}
      >
        {props.triggerProps?.children ?? 'Toggle'}
      </Popover.Trigger>
      {renderChildren(props.afterTrigger)}
      <Popover.Trigger data-testid="trigger-2" handle={popoverHandle}>
        Toggle another
      </Popover.Trigger>
    </>
  );

  return (
    <>
      {(props.triggerPlacement ?? 'before-content') === 'before-content' && renderTriggers()}
      <ContainedTriggerPopover
        rootProps={{ ...props.rootProps, handle: popoverHandle }}
        portalProps={props.portalProps}
        positionerProps={props.positionerProps}
        popupProps={props.popupProps}
        includeTrigger={false}
      />
      {props.triggerPlacement === 'after-content' && renderTriggers()}
    </>
  );
}
