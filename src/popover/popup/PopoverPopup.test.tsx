// Port of packages/react/src/popover/popup/PopoverPopup.test.tsx
// Port of packages/react/test/popupFocusConformanceTests.tsx (the Popover config:
// `focusTrap: modal`, `restoreFocus: 'popup'`, `immediateScreenReaderFocus: false`), inlined under
// 'non-modal' / 'modal'.
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`, `setProps` and component
// state become signals, `clock.tick` becomes `vi.advanceTimersByTime` + `flush()`. Children passed
// to the conformance `Test` component are thunks, so they are created inside the popup. The
// `toBeVisible()` checks wait for positioning (Floating UI settles over more microtasks than
// `flushMicrotasks` drains here). The 'conformance' block (element, ref, class, style, render
// function) stays alongside `describeConformance`.
// Dropped:
// - 'focuses the popup when the active element becomes display:none' (`skipIf(isJSDOM)`);
// - focus conformance: 'moves focus into the popup right away when a screen reader press opens it'
//   (`skipIf(isJSDOM || !immediateScreenReaderFocus)`) and the three `skipIf(isJSDOM)` cases of
//   'focus recovery' (the describe stays, with no cases that run in jsdom).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect, createSignal, Errored, onCleanup, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor, within } from 'test-utils';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { signal } from '../../base-utils/signal';
import { Toolbar } from '../../toolbar';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

async function waitSingleFrame() {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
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

function tapWithTouch(element: Element) {
  fireEvent.pointerDown(element, { pointerType: 'touch' });
  fireEvent.touchStart(element);
  fireEvent.pointerUp(element, { pointerType: 'touch' });
  fireEvent.touchEnd(element);
  fireEvent.mouseDown(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element, { detail: 1 });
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

  describe.each([
    { name: 'non-modal', modal: false },
    { name: 'modal', modal: true },
  ])('$name', ({ modal }) => {
    popupFocusConformanceTests({ focusTrap: modal, modal });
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
});

// ---------------------------------------------------------------------------------------------
// Port of packages/react/test/popupFocusConformanceTests.tsx for Popover.

interface FocusTargets {
  /**
   * An input rendered after the popup, outside of it.
   */
  outside: { current: HTMLInputElement | null };
  /**
   * The second of two inputs rendered inside the popup.
   */
  inside: { current: HTMLInputElement | null };
}

type FocusPropValue =
  | boolean
  | { current: HTMLElement | null }
  | ((interactionType: InteractionType) => boolean | HTMLElement | null | void)
  | undefined;

/**
 * A plain value, or a factory that builds the prop value from the test's focus targets.
 */
type PopupFocusPropFactory = boolean | undefined | ((targets: FocusTargets) => FocusPropValue);

interface PopupFocusProps {
  initialFocus?: PopupFocusPropFactory;
  finalFocus?: PopupFocusPropFactory;
}

function popupFocusConformanceTests(config: { focusTrap: boolean; modal: boolean }) {
  const { focusTrap, modal } = config;
  const restoreFocus = 'popup' as 'popup' | 'tabbable';
  const mouseCloseType: InteractionType = 'mouse';

  // `createComponent` of the Popover config.
  function PopoverUnderTest(props: {
    'data-testid': string;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    keepMounted?: boolean;
    initialFocus: FocusPropValue;
    finalFocus: FocusPropValue;
    children: () => JSX.Element;
  }) {
    return (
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
              {props.children()}
              <Popover.Close>Close</Popover.Close>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  function Test(props: {
    popupProps?: PopupFocusProps;
    withPopupInputs?: boolean;
    content?: () => JSX.Element;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    keepMounted?: boolean;
  }) {
    const outsideRef: FocusTargets['outside'] = { current: null };
    const insideRef: FocusTargets['inside'] = { current: null };

    const targets: FocusTargets = { outside: outsideRef, inside: insideRef };
    const resolve = (value: PopupFocusPropFactory) =>
      typeof value === 'function' ? value(targets) : value;

    return (
      <div>
        <input data-testid="outside-before" />
        <PopoverUnderTest
          data-testid="popup"
          open={props.open}
          onOpenChange={props.onOpenChange}
          keepMounted={props.keepMounted}
          initialFocus={resolve(props.popupProps?.initialFocus)}
          finalFocus={resolve(props.popupProps?.finalFocus)}
        >
          {() =>
            props.content?.() ??
            (props.withPopupInputs ? (
              <>
                <input data-testid="inside-1" />
                <InsideInput insideRef={insideRef} />
              </>
            ) : null)
          }
        </PopoverUnderTest>
        <input
          data-testid="outside-target"
          ref={(element) => {
            outsideRef.current = element;
          }}
        />
        <div aria-live="polite" data-testid="live-region" />
      </div>
    );
  }

  const getTrigger = () => screen.getByRole('button', { name: 'Open' });

  const getPopup = () => screen.getByTestId('popup');

  function expectClosed() {
    expect(screen.queryByText('Close')).toBe(null);
  }

  async function findClickableClose() {
    const close = await screen.findByText('Close');
    // Positioners ignore pointer events until they have been positioned.
    await waitFor(() => {
      expect(getComputedStyle(close).pointerEvents).not.toBe('none');
    });
    return close;
  }

  async function closeWithPointer(user: ReturnType<typeof setupUser>) {
    await user.click(await findClickableClose());
  }

  describe('prop: initialFocus', () => {
    it('focuses the first focusable element by default', async () => {
      const user = setupUser();
      render(() => <Test withPopupInputs />);

      await user.click(getTrigger());
      await waitFor(() => {
        expect(screen.getByTestId('inside-1')).toHaveFocus();
      });
    });

    it('focuses the checked radio of a named group by default', async () => {
      const user = setupUser();
      render(() => (
        <Test
          content={() => (
            <>
              <input type="radio" name="group" value="one" data-testid="radio-one" />
              <input type="radio" name="group" value="two" data-testid="radio-two" checked />
            </>
          )}
        />
      ));

      await user.click(getTrigger());
      await waitFor(() => {
        expect(screen.getByTestId('radio-two')).toHaveFocus();
      });
    });

    it('focuses an element with autoFocus by default', async () => {
      const user = setupUser();
      render(() => (
        <Test
          content={() => (
            <>
              <input data-testid="inside-1" />
              <AutoFocusInput data-testid="auto" />
            </>
          )}
        />
      ));

      await user.click(getTrigger());
      await waitFor(() => {
        expect(screen.getByTestId('auto')).toHaveFocus();
      });
    });

    function pressTrigger() {
      const trigger = getTrigger();
      fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
      fireEvent.mouseDown(trigger, { detail: 1 });
      fireEvent.pointerUp(trigger, { pointerType: 'mouse' });
      fireEvent.mouseUp(trigger, { detail: 1 });
      fireEvent.click(trigger, { detail: 1 });
    }

    it('moves focus into the popup one frame after a mouse press opens it', async () => {
      render(() => <Test withPopupInputs />);
      const runFrames = holdFrames();

      pressTrigger();
      await flushMicrotasks();
      await waitFor(() => {
        expect(screen.getByTestId('inside-1')).toBeVisible();
      });
      expect(screen.getByTestId('inside-1')).not.toHaveFocus();

      await runFrames();
      await waitFor(() => {
        expect(screen.getByTestId('inside-1')).toHaveFocus();
      });
    });

    // Focusing an input would open the virtual keyboard.
    it('focuses the popup instead of its first input when a tap opens it', async () => {
      render(() => <Test withPopupInputs />);

      tapWithTouch(getTrigger());

      await waitFor(() => {
        expect(getPopup()).toHaveFocus();
      });
      expect(screen.getByTestId('inside-1')).not.toHaveFocus();
    });

    it('focuses the element of a ref', async () => {
      const user = setupUser();
      render(() => <Test withPopupInputs popupProps={{ initialFocus: ({ inside }) => inside }} />);

      await user.click(getTrigger());
      await waitFor(() => {
        expect(screen.getByTestId('inside-2')).toHaveFocus();
      });
    });

    it.each([
      {
        name: 'an element',
        returns: ({ inside }: FocusTargets) => inside.current,
        focused: 'inside-2',
      },
      // `true` and `null` keep the default target, so the spy proves the function was consulted.
      { name: 'true', returns: () => true, focused: 'inside-1' },
      { name: 'null', returns: () => null, focused: 'inside-1' },
    ])('focuses the right element when a function returns $name', async ({ returns, focused }) => {
      const initialFocusSpy = vi.fn();
      const user = setupUser();
      render(() => (
        <Test
          withPopupInputs
          popupProps={{
            initialFocus: (targets) => (openType: InteractionType) => {
              initialFocusSpy(openType);
              return returns(targets);
            },
          }}
        />
      ));

      await user.click(getTrigger());
      await waitFor(() => {
        expect(screen.getByTestId(focused)).toHaveFocus();
      });
      expect(initialFocusSpy).toHaveBeenCalledTimes(1);
    });

    it('does not move focus when `false`', async () => {
      const user = setupUser();
      render(() => <Test withPopupInputs popupProps={{ initialFocus: false }} />);

      const trigger = getTrigger();
      await user.click(trigger);
      await screen.findByText('Close');
      await waitSingleFrame();

      expect(trigger).toHaveFocus();
    });

    it('passes the interaction type to a function, and does nothing when it returns undefined', async () => {
      const initialFocusSpy = vi.fn();
      const user = setupUser();

      render(() => (
        <Test
          withPopupInputs
          popupProps={{
            initialFocus:
              ({ inside }) =>
              (openType: InteractionType) => {
                initialFocusSpy(openType);
                return openType === 'keyboard' ? inside.current : undefined;
              },
          }}
        />
      ));

      const trigger = getTrigger();

      // WORKAROUND(shared bug): `useEnhancedClickHandler` (base-utils) reads `pointerType` from the
      // native `click`. user-event dispatches it as a `PointerEvent` with an empty `pointerType`,
      // which upstream never sees (React's synthetic `onClick` has no `pointerType`, so the type
      // comes from the `pointerdown`). Press with a mouse by hand: `fireEvent.click` is a
      // `MouseEvent`.
      fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
      fireEvent.mouseDown(trigger, { detail: 1 });
      trigger.focus();
      fireEvent.pointerUp(trigger, { pointerType: 'mouse' });
      fireEvent.mouseUp(trigger, { detail: 1 });
      fireEvent.click(trigger, { detail: 1 });
      await waitFor(() => {
        expect(initialFocusSpy).toHaveBeenLastCalledWith('mouse');
      });
      expect(trigger).toHaveFocus();

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expectClosed();
      });

      trigger.focus();
      flush();
      await user.keyboard('[Enter]');
      await waitFor(() => {
        expect(screen.getByTestId('inside-2')).toHaveFocus();
      });
      expect(initialFocusSpy).toHaveBeenLastCalledWith('keyboard');

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expectClosed();
      });

      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.click(trigger, { detail: 1 });
      await waitFor(() => {
        expect(initialFocusSpy).toHaveBeenLastCalledWith('touch');
      });
      expect(initialFocusSpy).toHaveBeenCalledTimes(3);
    });

    it('is not called again when the popup closes', async () => {
      const initialFocusSpy = vi.fn();
      const user = setupUser();

      render(() => (
        <Test
          withPopupInputs
          popupProps={{
            initialFocus:
              ({ inside }) =>
              () => {
                initialFocusSpy();
                return inside.current;
              },
          }}
        />
      ));

      await user.click(getTrigger());
      await waitFor(() => {
        expect(screen.getByTestId('inside-2')).toHaveFocus();
      });
      expect(initialFocusSpy).toHaveBeenCalledTimes(1);

      await closeWithPointer(user);
      await waitFor(() => {
        expect(getTrigger()).toHaveFocus();
      });
      expect(initialFocusSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('prop: finalFocus', () => {
    it('uses the latest finalFocus target without moving focus while open', async () => {
      const [popupProps, setPopupProps] = createSignal<PopupFocusProps>({
        finalFocus: () => () => screen.getByTestId('outside-before'),
      });
      const user = setupUser();
      render(() => <Test withPopupInputs popupProps={popupProps()} />);
      await user.click(getTrigger());
      await findClickableClose();
      const inside = screen.getByTestId('inside-1');
      inside.focus();
      flush();
      expect(inside).toHaveFocus();

      setPopupProps({ finalFocus: ({ outside }: FocusTargets) => outside });
      flush();
      await waitSingleFrame();
      expect(inside).toHaveFocus();

      await closeWithPointer(user);

      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
    });

    it('clears the keyboard close type before a programmatic close in the next keepMounted session', async () => {
      const finalFocus = vi.fn((_closeType: InteractionType) => true);
      const [open, setOpen] = createSignal(false);
      const user = setupUser();
      render(() => (
        <Test
          withPopupInputs
          keepMounted
          open={open()}
          onOpenChange={setOpen}
          popupProps={{ finalFocus: () => finalFocus }}
        />
      ));
      const trigger = getTrigger();
      await user.click(trigger);
      await findClickableClose();
      const popup = getPopup();
      screen.getByTestId('inside-1').focus();
      flush();
      expect(screen.getByTestId('inside-1')).toHaveFocus();

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(finalFocus).toHaveBeenLastCalledWith('keyboard');
      expect(getPopup()).toBe(popup);
      expect(popup).not.toBeVisible();
      finalFocus.mockClear();

      setOpen(true);
      flush();
      await findClickableClose();
      screen.getByTestId('inside-1').focus();
      flush();
      expect(screen.getByTestId('inside-1')).toHaveFocus();
      setOpen(false);
      flush();

      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(finalFocus).toHaveBeenLastCalledWith('');
      expect(finalFocus).not.toHaveBeenCalledWith('keyboard');
      expect(getPopup()).toBe(popup);
      expect(popup).not.toBeVisible();
    });

    it('focuses the trigger by default', async () => {
      const user = setupUser();
      render(() => <Test />);

      await user.click(getTrigger());
      await closeWithPointer(user);

      await waitFor(() => {
        expect(getTrigger()).toHaveFocus();
      });
    });

    it('focuses the element of a ref', async () => {
      const user = setupUser();
      render(() => <Test popupProps={{ finalFocus: ({ outside }) => outside }} />);

      await user.click(getTrigger());
      await closeWithPointer(user);

      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
    });

    it.each([
      {
        name: 'an element',
        returns: ({ outside }: FocusTargets) => outside.current,
        getFocused: () => screen.getByTestId('outside-target'),
      },
      // `true` and `null` keep the default target, so the spy proves the function was consulted.
      { name: 'true', returns: () => true, getFocused: getTrigger },
      { name: 'null', returns: () => null, getFocused: getTrigger },
    ])(
      'focuses the right element when a function returns $name',
      async ({ returns, getFocused }) => {
        const finalFocusSpy = vi.fn();
        const user = setupUser();
        render(() => (
          <Test
            popupProps={{
              finalFocus: (targets) => (closeType: InteractionType) => {
                finalFocusSpy(closeType);
                return returns(targets);
              },
            }}
          />
        ));

        await user.click(getTrigger());
        await closeWithPointer(user);

        await waitFor(() => {
          expect(getFocused()).toHaveFocus();
        });
        expect(finalFocusSpy).toHaveBeenCalledTimes(1);
      },
    );

    it('focuses the first tabbable element inside a target that is not focusable', async () => {
      function WrapperTest() {
        const wrapperRef: { current: HTMLDivElement | null } = { current: null };
        return (
          <div>
            <PopoverUnderTest
              data-testid="popup"
              initialFocus={undefined}
              finalFocus={wrapperRef}
            >
              {() => <input data-testid="inside-1" />}
            </PopoverUnderTest>
            <div
              ref={(element) => {
                wrapperRef.current = element;
              }}
            >
              <button>Wrapper target</button>
            </div>
          </div>
        );
      }
      const user = setupUser();
      render(() => <WrapperTest />);

      await user.click(getTrigger());
      await findClickableClose();
      screen.getByTestId('inside-1').focus();
      flush();
      await closeWithPointer(user);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Wrapper target' })).toHaveFocus();
      });
    });

    it.each([
      { name: 'false', result: false },
      { name: 'undefined', result: undefined },
    ])('does not move focus when a function returns $name', async ({ result }) => {
      const user = setupUser();
      render(() => <Test withPopupInputs popupProps={{ finalFocus: () => () => result }} />);

      await user.click(getTrigger());
      await findClickableClose();
      screen.getByTestId('inside-1').focus();
      flush();
      await closeWithPointer(user);
      await waitFor(() => {
        expectClosed();
      });
      await waitSingleFrame();

      expect(getTrigger()).not.toHaveFocus();
    });

    it('calls a function while the refs inside the popup are still set', async () => {
      const user = setupUser();
      render(() => (
        <Test
          withPopupInputs
          popupProps={{
            finalFocus:
              ({ inside, outside }) =>
              () =>
                inside.current ? outside.current : true,
          }}
        />
      ));

      await user.click(getTrigger());
      await closeWithPointer(user);

      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
    });

    it.each([
      { name: 'shows', closeWith: 'keyboard', focusVisible: true },
      // The browser's own heuristics decide.
      { name: 'leaves', closeWith: 'pointer', focusVisible: undefined },
    ])(
      '$name the focus ring of the trigger it returns to after a $closeWith close',
      async ({ closeWith, focusVisible }) => {
        const user = setupUser();
        render(() => <Test withPopupInputs />);
        const trigger = getTrigger();
        await user.click(trigger);
        await findClickableClose();
        screen.getByTestId('inside-1').focus();
        flush();
        const focusSpy = vi.spyOn(trigger, 'focus');

        if (closeWith === 'keyboard') {
          await user.keyboard('[Escape]');
        } else {
          await closeWithPointer(user);
        }

        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
        expect((focusSpy.mock.lastCall?.[0] as any)?.focusVisible).toBe(focusVisible);
      },
    );

    it('does not scroll the page to the trigger it returns focus to', async () => {
      const user = setupUser();
      render(() => <Test withPopupInputs />);
      const trigger = getTrigger();
      await user.click(trigger);
      await findClickableClose();
      screen.getByTestId('inside-1').focus();
      flush();
      const focusSpy = vi.spyOn(trigger, 'focus');

      await user.keyboard('[Escape]');

      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(focusSpy.mock.lastCall?.[0]?.preventScroll).toBe(true);
    });

    it('does not move focus when `false`', async () => {
      const user = setupUser();
      render(() => <Test popupProps={{ finalFocus: false }} />);

      await user.click(getTrigger());
      // Focus must have moved into the popup before the close for the result to mean anything.
      await waitFor(() => {
        expect(getPopup()).toContainElement(document.activeElement as HTMLElement);
      });
      await closeWithPointer(user);
      await waitFor(() => {
        expectClosed();
      });
      await waitSingleFrame();

      expect(getTrigger()).not.toHaveFocus();
      // The focused close control was removed, so focus falls back to the body.
      expect(document.body).toHaveFocus();
    });

    // Some browsers and assistive technology dispatch clicks as a `PointerEvent` with an empty
    // `pointerType`, so the close type comes from the press before it and the click count.
    it.each([
      {
        name: 'no click count after a mouse press',
        pointerType: 'mouse',
        detail: 0,
        closeType: 'keyboard',
      },
      {
        name: 'a click count after a touch press',
        pointerType: 'touch',
        detail: 1,
        closeType: 'touch',
      },
      { name: 'a click count after a pen press', pointerType: 'pen', detail: 1, closeType: 'pen' },
    ])(
      'passes the close type of a click without a pointer type and $name',
      async ({ pointerType, detail, closeType }) => {
        const finalFocusSpy = vi.fn();
        const user = setupUser();
        render(() => <Test popupProps={{ finalFocus: () => finalFocusSpy }} />);
        await user.click(getTrigger());
        const close = await findClickableClose();

        fireEvent.pointerDown(close, { pointerType });
        fireEvent(
          close,
          new PointerEvent('click', { bubbles: true, cancelable: true, detail, pointerType: '' }),
        );

        await waitFor(() => {
          expect(finalFocusSpy).toHaveBeenCalledTimes(1);
        });
        expect(finalFocusSpy).toHaveBeenCalledWith(closeType);
      },
    );

    it('passes the close type to a function', async () => {
      const finalFocusSpy = vi.fn();
      const user = setupUser();

      render(() => (
        <Test
          popupProps={{
            finalFocus:
              ({ outside }) =>
              (closeType: InteractionType) => {
                finalFocusSpy(closeType);
                return closeType === 'keyboard' ? outside.current : true;
              },
          }}
        />
      ));

      const trigger = getTrigger();

      await user.click(trigger);
      // user-event's synthetic clicks carry no pointer type, so the mouse press is dispatched
      // directly.
      const close = await findClickableClose();
      fireEvent.pointerDown(close, { pointerType: 'mouse' });
      fireEvent.click(close, { detail: 1 });
      await waitFor(() => {
        expectClosed();
      });
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(finalFocusSpy).toHaveBeenNthCalledWith(1, mouseCloseType);

      await user.click(trigger);
      await screen.findByText('Close');
      await waitSingleFrame();
      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
      expect(finalFocusSpy).toHaveBeenNthCalledWith(2, 'keyboard');
      expect(finalFocusSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Tab order', () => {
    async function renderOpen() {
      const user = setupUser();
      render(() => <Test withPopupInputs popupProps={{ initialFocus: false }} />);
      await user.click(getTrigger());
      await findClickableClose();
      return user;
    }

    if (focusTrap) {
      it('wraps focus within the popup on Tab and Shift+Tab', async () => {
        const user = await renderOpen();
        const close = screen.getByText('Close');

        close.focus();
        flush();
        await user.tab();
        expect(screen.getByTestId('inside-1')).toHaveFocus();

        await user.tab({ shift: true });
        expect(close).toHaveFocus();
      });

      it('hides the content outside the popup from assistive technology while open', async () => {
        const user = setupUser();
        render(() => <Test />);
        const outside = screen.getByTestId('outside-target');
        expect(isHiddenFromAssistiveTechnology(outside)).toBe(false);

        await user.click(getTrigger());
        await findClickableClose();
        expect(isHiddenFromAssistiveTechnology(outside)).toBe(true);

        await user.keyboard('[Escape]');
        await waitFor(() => {
          expectClosed();
        });
        expect(isHiddenFromAssistiveTechnology(outside)).toBe(false);
      });

      it('keeps live regions outside the popup exposed to assistive technology while open', async () => {
        await renderOpen();

        expect(isHiddenFromAssistiveTechnology(screen.getByTestId('outside-target'))).toBe(true);
        expect(isHiddenFromAssistiveTechnology(screen.getByTestId('live-region'))).toBe(false);
      });
    } else {
      it('keeps the content outside the popup exposed to assistive technology while open', async () => {
        await renderOpen();

        expect(isHiddenFromAssistiveTechnology(screen.getByTestId('outside-target'))).toBe(false);
      });

      it('keeps the popup content exposed to assistive technology while open', async () => {
        await renderOpen();

        expect(isHiddenFromAssistiveTechnology(getPopup())).toBe(false);
        expect(isHiddenFromAssistiveTechnology(screen.getByTestId('inside-1'))).toBe(false);
        expect(isHiddenFromAssistiveTechnology(screen.getByText('Close'))).toBe(false);
      });

      it('moves focus from the trigger into the popup on Tab', async () => {
        const user = await renderOpen();

        getTrigger().focus();
        flush();
        await user.tab();

        expect(screen.getByTestId('inside-1')).toHaveFocus();
      });

      it('moves focus from the start of the popup back to the trigger on Shift+Tab', async () => {
        const user = await renderOpen();

        screen.getByTestId('inside-1').focus();
        flush();
        await user.tab({ shift: true });

        expect(getTrigger()).toHaveFocus();
      });

      it('closes and moves focus from the end of the popup to the element after the trigger on Tab', async () => {
        const user = await renderOpen();

        // List items aren't always tabbable, so start from the last input or button.
        const last = Array.from(getPopup().querySelectorAll('input, button')).at(
          -1,
        ) as HTMLElement;
        last.focus();
        flush();
        expect(last).toHaveFocus();
        await user.tab();

        expect(screen.getByTestId('outside-target')).toHaveFocus();
        await waitFor(() => {
          expectClosed();
        });
      });
    }
  });

  // 'focus recovery' (`restoreFocus === 'popup'`): its cases are all `skipIf(isJSDOM)` upstream.
  void restoreFocus;
}

// `autoFocus` of a React input: Solid doesn't focus an inserted `autofocus` element, so it
// focuses itself once mounted (PORTING.md).
function AutoFocusInput(props: { 'data-testid': string }) {
  let element!: HTMLInputElement;
  onSettled(() => {
    element.focus();
  });
  return <input data-testid={props['data-testid']} autofocus ref={element} />;
}

// React sets a ref to `null` when its element unmounts; Solid never calls refs with `null`, so the
// owner clears it.
function InsideInput(props: { insideRef: { current: HTMLInputElement | null } }) {
  onCleanup(() => {
    props.insideRef.current = null;
  });
  return (
    <input
      data-testid="inside-2"
      ref={(element) => {
        props.insideRef.current = element;
      }}
    />
  );
}

// Holds the animation frames requested from now on until the test runs them.
function holdFrames() {
  const frames = new Map<number, FrameRequestCallback>();
  let lastId = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    lastId += 1;
    frames.set(lastId, callback);
    return lastId;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    frames.delete(id);
  });
  return async () => {
    vi.mocked(window.requestAnimationFrame).mockRestore();
    vi.mocked(window.cancelAnimationFrame).mockRestore();
    frames.forEach((callback) => callback(performance.now()));
    flush();
    await flushMicrotasks();
  };
}

function isHiddenFromAssistiveTechnology(element: Element) {
  return element.closest('[aria-hidden="true"], [inert]') !== null;
}
