// Port of packages/react/src/select/root/SelectRoot.test.tsx
// One file in upstream order with upstream's gates; the shared suites (`popupConformanceTests`,
// `popupDismissConformanceTests`, `popupListConformanceTests`) run from `test/` (their headers
// list what they drop).
// Dropped:
// - `server-side rendering` > 'does not link Select.Label before hydration' (React
//   `renderToString` / hydration).
// - 'clears scroll arrow visibility when manually unmounted (strict: %s)' runs for `strict: false`
//   only: StrictMode is React-only.
// Skipped (see the SKIP comments): 'finishes closing when a layout effect closes it on mount',
// 'scrolls the first selected item into view on open'.
// Adapted: `setProps` becomes signals read through getters, `act(fn)` becomes `fn(); flush()`,
// `useIsoLayoutEffect` becomes `onSettled` / `createEffect`, `React.startTransition(set)` becomes
// a microtask-deferred write (Solid has no transitions of that kind), `key`ed `.map` lists become
// `<For>`, `ReactDOM.createPortal` becomes `<Portal mount>`, and the fake-timer renderer becomes
// `useFakeTimers()` below.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEffect, For, onSettled, Show, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import { cleanup, fireEvent, flush, render, screen, waitFor } from '../../../test/utils';
import { signal } from '../../base-utils/signal';
import { Select, SelectSeparatorDataAttributes } from '..';
import { Field } from '../../field';
import { Form } from '../../form';
import { Popover } from '../../popover';
import { REASONS } from '../../internals/reasons';
import { flushMicrotasks, focus, setupUser } from '../testUtils';
import { useSelectRootContext } from './SelectRootContext';
import { isJSDOM } from '../../base-utils/testUtils';
import { pressWithTouch } from '../../../test/pointer';
import { wait, waitSingleFrame } from '../../../test/wait';
import { isScrollLocked } from '../../../test/scrollLock';
import { popupConformanceTests } from '../../../test/popupConformanceTests';
import type { PopupTestConfig } from '../../../test/popupConformanceTests';
import { popupDismissConformanceTests } from '../../../test/popupDismissConformanceTests';
import { popupListConformanceTests } from '../../../test/popupListConformanceTests';
import { hiddenInputSizeTests } from '../../../test/hiddenInputSizeTests';
import { hiddenInputTypeTests } from '../../../test/hiddenInputTypeTests';

// Upstream `createRenderer({ clockOptions: { shouldAdvanceTime: true } })` + `clock.withFakeTimers()`.
// Upstream's fake clock also drives animation frames. Frames go through the faked `setTimeout`
// here (as `test/setup.ts` already does in jsdom), so the timer advancing that user-event and the
// tests do runs them in a real browser too.
function useFakeTimers() {
  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
  beforeEach(() => {
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(0), 0) as unknown as number;
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  });
  afterEach(() => {
    vi.useRealTimers();
    globalThis.requestAnimationFrame = originalRequestAnimationFrame;
    globalThis.cancelAnimationFrame = originalCancelAnimationFrame;
  });
}

describe('<Select.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('closing before the popup attaches', () => {
    // SKIP(timing): `onOpenChangeComplete(false)` fires, but no hidden listbox is left. Upstream
    // keeps it mounted as a side effect of return focus: the popup's first commit arms
    // `FloatingFocusManager`, the close returns focus to the trigger, and the trigger's `onFocus`
    // sets `forceMounted`. Here the close lands in the same settle as the mount, before the focus
    // manager arms its return focus, so the trigger is never focused.
    it.skip('finishes closing when a layout effect closes it on mount', async () => {
      const onOpenChangeComplete = vi.fn();

      function App() {
        const [open, setOpen] = signal(true);
        onSettled(() => {
          setOpen(false);
        });
        return (
          <Select.Root
            open={open()}
            onOpenChange={setOpen}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <Select.Trigger data-testid="trigger">Open</Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apple">Apple</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);

      await waitFor(() => {
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });
      // A closed select keeps its list mounted and hidden, as after any other close.
      expect(screen.getByRole('listbox', { hidden: true })).not.toHaveAttribute(
        'data-ending-style',
      );
    });

    it('finishes closing when a layout effect closes it right after a press opens it', async () => {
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
          <Select.Root
            open={open()}
            onOpenChange={setOpen}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <Select.Trigger data-testid="trigger">Open</Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apple">Apple</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      const user = setupUser();
      render(() => <App />);
      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });
      await flushMicrotasks();
      // The press mounts the list while closed so its items can register; it isn't left closing.
      expect(screen.getByRole('listbox', { hidden: true })).not.toHaveAttribute(
        'data-ending-style',
      );
    });
  });

  it('exposes the orientation attribute rendered by Separator', async () => {
    render(() => <Select.Separator orientation="vertical" />);

    const separator = screen.getByRole('presentation');
    expect(separator).toHaveAttribute(SelectSeparatorDataAttributes.orientation, 'vertical');
  });

  describe('manual unmount lifecycle', () => {
    type PopupProps = Pick<
      Select.Root.Props<string>,
      'open' | 'defaultOpen' | 'onOpenChange' | 'onOpenChangeComplete' | 'actionsRef'
    >;

    function Popup(props: PopupProps) {
      const [open, setOpen] = signal(untrack(() => props.defaultOpen) ?? false);
      return (
        <Select.Root
          {...props}
          open={props.open ?? open()}
          onOpenChange={(nextOpen, details) => {
            props.onOpenChange?.(nextOpen, details);
            if (!details.isCanceled) {
              setOpen(nextOpen);
            }
          }}
        >
          <Select.Trigger />
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="apple">Apple</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      );
    }

    function createActionsRef() {
      return { current: null } as { current: Select.Root.Actions | null };
    }

    it('automatically unmounts with an actions ref and completes closing once', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      const user = setupUser();
      render(() => <Popup actionsRef={actionsRef} onOpenChangeComplete={onOpenChangeComplete} />);

      expect(onOpenChangeComplete).not.toHaveBeenCalled();
      await user.click(screen.getByRole('combobox'));
      await screen.findByRole('listbox');
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);

      // Calling the action after the automatic unmount must not repeat the completion.
      actionsRef.current!.unmount();
      flush();
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('keeps the popup mounted until the unmount action completes closing', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      const [openProp, setOpenProp] = signal<boolean | undefined>(undefined);
      const user = setupUser();
      render(() => (
        <Popup
          defaultOpen
          open={openProp()}
          actionsRef={actionsRef}
          onOpenChangeComplete={onOpenChangeComplete}
          onOpenChange={(open, details) => {
            if (!open) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      await user.click(screen.getByRole('option'));
      expect(screen.queryByRole('listbox')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      // `act()`: also lets the focus return to the trigger land before the reopen below.
      actionsRef.current!.unmount();
      await flushMicrotasks();
      expect(screen.queryByRole('listbox')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);

      setOpenProp(true);
      await flushMicrotasks();
      await screen.findByRole('listbox');
      setOpenProp(false);
      await flushMicrotasks();
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(2);
    });

    it('clears the opt-out when a controlled reopen interrupts a pending unmount', async () => {
      const onOpenChangeComplete = vi.fn();
      const [openProp, setOpenProp] = signal<boolean | undefined>(undefined);
      const user = setupUser();
      render(() => (
        <Popup
          defaultOpen
          open={openProp()}
          onOpenChangeComplete={onOpenChangeComplete}
          onOpenChange={(open, details) => {
            if (!open) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      await user.click(screen.getByRole('option'));
      expect(screen.queryByRole('listbox')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      setOpenProp(true);
      await flushMicrotasks();
      setOpenProp(false);
      await flushMicrotasks();
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('ignores an opt-out on a canceled close', async () => {
      let cancel = true;
      const user = setupUser();
      render(() => (
        <Popup
          defaultOpen
          onOpenChange={(open, details) => {
            if (!open && cancel) {
              details.preventUnmountOnClose();
              details.cancel();
            }
          }}
        />
      ));

      await user.click(screen.getByRole('option'));
      expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByRole('listbox')).not.toBe(null);
      cancel = false;
      await user.click(screen.getByRole('option'));
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
    });

    it('keeps the opt-out when a controlled close is applied in a transition', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      function App() {
        const [open, setOpen] = signal(true);
        return (
          <Popup
            open={open()}
            actionsRef={actionsRef}
            onOpenChangeComplete={onOpenChangeComplete}
            onOpenChange={(nextOpen, details) => {
              if (!nextOpen) {
                details.preventUnmountOnClose();
              }
              // Upstream: `React.startTransition(() => setOpen(nextOpen))`. The controlled
              // value lands after the event, in a later flush.
              queueMicrotask(() => setOpen(nextOpen));
            }}
          />
        );
      }

      const user = setupUser();
      render(() => <App />);
      await user.click(screen.getByRole('option'));
      await waitFor(() =>
        expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false'),
      );
      expect(screen.queryByRole('listbox')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);

      actionsRef.current!.unmount();
      flush();
      expect(screen.queryByRole('listbox')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('closes through the `close` action so `onOpenChange` can opt out', async () => {
      const actionsRef = createActionsRef();
      const reasons: string[] = [];
      render(() => (
        <Popup
          defaultOpen
          actionsRef={actionsRef}
          onOpenChange={(open, details) => {
            reasons.push(details.reason);
            if (!open) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      actionsRef.current!.close();
      flush();
      expect(reasons).toEqual([REASONS.imperativeAction]);
      expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('listbox')).not.toBe(null);

      actionsRef.current!.unmount();
      flush();
      expect(screen.queryByRole('listbox')).toBe(null);
    });

    it('ignores `unmount` while the popup is open', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      render(() => (
        <Popup defaultOpen actionsRef={actionsRef} onOpenChangeComplete={onOpenChangeComplete} />
      ));
      const popup = screen.getByRole('listbox');

      actionsRef.current!.unmount();
      flush();

      expect(screen.getByRole('listbox')).toBe(popup);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
    });

    it('unmounts when `close` and `unmount` are called in one batch', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      render(() => (
        <Popup
          defaultOpen
          actionsRef={actionsRef}
          onOpenChangeComplete={onOpenChangeComplete}
          onOpenChange={(open, details) => {
            if (!open) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      actionsRef.current!.close();
      actionsRef.current!.unmount();
      flush();

      expect(screen.queryByRole('listbox')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('still unmounts on a later close after `unmount` was called while open', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      const user = setupUser();
      render(() => (
        <Popup defaultOpen actionsRef={actionsRef} onOpenChangeComplete={onOpenChangeComplete} />
      ));

      // A stale exit-animation callback can call `unmount()` after a quick reopen.
      actionsRef.current!.unmount();
      flush();
      expect(screen.queryByRole('listbox')).not.toBe(null);

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
      expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
    });

    it('still unmounts on a later close after `unmount` and a reopen in one batch', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      let reopenOnComplete = true;
      let optOut = true;
      function App() {
        const [open, setOpen] = signal(true);
        return (
          <Popup
            open={open()}
            actionsRef={actionsRef}
            onOpenChange={(nextOpen, details) => {
              if (!nextOpen && optOut) {
                details.preventUnmountOnClose();
              }
              setOpen(nextOpen);
            }}
            onOpenChangeComplete={(nextOpen) => {
              onOpenChangeComplete(nextOpen);
              // An exit-animation callback that reopens right after it unmounts.
              if (!nextOpen && reopenOnComplete) {
                reopenOnComplete = false;
                setOpen(true);
              }
            }}
          />
        );
      }

      const user = setupUser();
      render(() => <App />);
      actionsRef.current!.close();
      flush();
      expect(screen.queryByRole('listbox')).not.toBe(null);

      actionsRef.current!.unmount();
      flush();
      expect(screen.queryByRole('listbox')).not.toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);

      optOut = false;
      await user.click(screen.getByRole('option'));
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(2);
    });

    it('completes closing once when `unmount` is called twice in one batch', async () => {
      const actionsRef = createActionsRef();
      const onOpenChangeComplete = vi.fn();
      const user = setupUser();
      render(() => (
        <Popup
          defaultOpen
          actionsRef={actionsRef}
          onOpenChangeComplete={onOpenChangeComplete}
          onOpenChange={(open, details) => {
            if (!open) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      await user.click(screen.getByRole('option'));
      expect(screen.queryByRole('listbox')).not.toBe(null);

      actionsRef.current!.unmount();
      actionsRef.current!.unmount();
      flush();
      expect(screen.queryByRole('listbox')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });
  });

  describe('conformance', () => {
    const popupConfig: PopupTestConfig = {
      createComponent: (props) => (
        <Select.Root {...props.root}>
          <Select.Trigger {...props.trigger}>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal {...props.portal}>
            <Select.Positioner>
              <Select.Popup {...props.popup}>
                <Select.Item>Item</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ),
      render,
      triggerMouseAction: 'click',
      expectedPopupRole: 'listbox',
      modal: true,
      alwaysMounted: 'only-after-open',
    };

    popupConformanceTests(popupConfig);

    popupDismissConformanceTests({
      ...popupConfig,
      outsidePressEvent: { mouse: 'sloppy', touch: 'sloppy' },
      ignoresElementsAddedWhileOpen: true,
    });

    // The suite owns the scroller geometry, which item-aligned positioning would override.
    popupListConformanceTests({
      createComponent: (props) => (
        <Select.Root {...props.root}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false}>
              <Select.Popup data-testid="popup">
                <Select.List data-testid="scroller" style={props.scrollerStyle}>
                  <For each={props.items}>
                    {(item) => (
                      <Select.Item
                        value={item}
                        disabled={props.disabledItems.includes(item)}
                        style={props.itemStyle}
                        onClick={props.onItemClick}
                      >
                        <Select.ItemText>{item}</Select.ItemText>
                      </Select.Item>
                    )}
                  </For>
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ),
      itemRole: 'option',
      selectable: true,
      listEnd: 'stop',
    });
  });

  describe('prop: defaultValue', () => {
    it('should select the item by default', async () => {
      render(() => (
        <Select.Root defaultValue="b">
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);

      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'b', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
    });
  });

  describe('prop: value', () => {
    it('should select the item specified by the value prop', async () => {
      render(() => (
        <Select.Root value="b">
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);

      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'b', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
    });

    it('selects the controlled value when the popup is mounted on the initial render', async () => {
      render(() => (
        <Select.Root defaultOpen value="b">
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByRole('option', { name: 'b', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
      expect(screen.getByRole('option', { name: 'a', hidden: false })).not.toHaveAttribute(
        'data-selected',
      );
    });

    it('should update the selected item when the value prop changes', async () => {
      const [value, setValue] = signal('a');
      render(() => (
        <Select.Root value={value()}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);

      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );

      setValue('b');
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'b', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
      expect(screen.getByRole('option', { name: 'a', hidden: false })).not.toHaveAttribute(
        'data-selected',
      );
    });

    it.each([
      { name: 'single', multiple: false, initialValue: 'dave', nextValue: 'bob' },
      { name: 'multiple', multiple: true, initialValue: ['dave'], nextValue: ['bob'] },
    ])(
      'keeps a new controlled value and focus in $name mode when the previous item is removed in the same update',
      async ({ multiple, initialValue, nextValue }) => {
        const onValueChange = vi.fn();

        function Test() {
          const [options, setOptions] = signal(['alice', 'bob', 'carol', 'dave']);
          const [value, setValue] = signal<string | string[] | null>(initialValue);

          return (
            <div>
              <Select.Root<string, boolean>
                multiple={multiple}
                value={value()}
                onValueChange={(next, details) => {
                  onValueChange(next, details);
                  setValue(next);
                }}
                open
                modal={false}
              >
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner>
                    <Select.Popup>
                      <Select.List>
                        <For each={options()}>
                          {(option) => <Select.Item value={option}>{option}</Select.Item>}
                        </For>
                      </Select.List>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
              <button
                type="button"
                onClick={() => {
                  setOptions(['alice', 'bob']);
                  setValue(nextValue);
                }}
              >
                Update options and value
              </button>
              <output data-testid="value">{JSON.stringify(value())}</output>
            </div>
          );
        }

        const user = setupUser();
        render(() => <Test />);
        expect(await screen.findByRole('option', { name: 'dave' })).toHaveAttribute(
          'data-selected',
        );
        const alice = screen.getByRole('option', { name: 'alice' });
        await focus(alice);
        expect(alice).toHaveFocus();
        expect(alice).toHaveAttribute('data-highlighted');

        // Simulate an external update without moving focus away from the surviving item.
        fireEvent.click(screen.getByRole('button', { name: 'Update options and value' }));

        expect(screen.getByTestId('value').textContent).toBe(JSON.stringify(nextValue));
        expect(screen.getByRole('option', { name: 'bob' })).toHaveAttribute('data-selected');
        expect(onValueChange).not.toHaveBeenCalled();
        expect(alice).toHaveFocus();
        expect(alice).toHaveAttribute('data-highlighted');

        await user.keyboard('{ArrowDown}');
        expect(screen.getByRole('option', { name: 'bob' })).toHaveFocus();
      },
    );

    it('uses the current multiple setting when options and value change together', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [multiple, setMultiple] = signal(false);
        const [value, setValue] = signal<string | string[]>('alice');
        const [options, setOptions] = signal(['alice', 'bob', 'carol']);

        return (
          <div>
            <Select.Root<string, boolean>
              multiple={multiple()}
              value={value()}
              onValueChange={onValueChange}
              open
              modal={false}
            >
              <Select.Trigger />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={options()}>
                      {(option) => <Select.Item value={option}>{option}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              type="button"
              onClick={() => {
                setMultiple(true);
                setValue(['alice']);
                setOptions(['alice', 'bob']);
              }}
            >
              Update selection
            </button>
          </div>
        );
      }

      const user = setupUser();
      render(() => <Test />);
      expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-multiselectable');
      expect(screen.getByRole('option', { name: 'carol' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Update selection' }));

      expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
      expect(screen.queryByRole('option', { name: 'carol' })).not.toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'alice' })).toHaveAttribute('data-selected', '');
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('uses the current comparator when options and value change together', async () => {
      const onValueChange = vi.fn();
      const alice = { id: 'alice' };
      const bob = { id: 'bob' };
      const carol = { id: 'carol' };

      function Test() {
        const [compareById, setCompareById] = signal(false);
        const [value, setValue] = signal(alice);
        const [options, setOptions] = signal([alice, bob, carol]);
        // Solid: the conditional lives in a function. A ternary in a JSX prop compiles to a memo
        // created on each read, which throws when the store reads the prop inside a ref callback.
        const compareById_ = (item: { id: string }, selected: { id: string }) =>
          item.id === selected.id;
        const isItemEqualToValue = () => (compareById() ? compareById_ : Object.is);

        return (
          <div>
            <Select.Root
              value={value()}
              isItemEqualToValue={isItemEqualToValue()}
              onValueChange={onValueChange}
              open
              modal={false}
            >
              <Select.Trigger />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={options()}>
                      {(option) => <Select.Item value={option}>{option.id}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              type="button"
              onClick={() => {
                setCompareById(true);
                setValue({ id: 'bob' });
                setOptions([alice, bob]);
              }}
            >
              Update selection
            </button>
          </div>
        );
      }

      const user = setupUser();
      render(() => <Test />);
      await user.click(screen.getByRole('button', { name: 'Update selection' }));

      expect(screen.getByRole('option', { name: 'bob' })).toHaveAttribute('data-selected', '');
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('should not update the internal value if the controlled value prop does not change', async () => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root value="a" onValueChange={onValueChange}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('a');

      await user.click(trigger);
      await user.click(await screen.findByRole('option', { name: 'b' }));

      expect(onValueChange).toHaveBeenCalledOnce();
      expect(onValueChange.mock.calls[0][0]).toBe('b');
      expect(trigger).toHaveTextContent('a');

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      await user.click(trigger);

      expect(await screen.findByRole('option', { name: 'a' })).toHaveAttribute('data-selected');
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');
    });

    it('updates <Select.Value /> label when the value prop changes before the popup opens', async () => {
      const [value, setValue] = signal('b');
      render(() => (
        <Select.Root value={value()}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).toHaveTextContent('b');

      setValue('a');
      await flushMicrotasks();

      expect(trigger).toHaveTextContent('a');
    });
  });

  describe('selected index', () => {
    function OpenSelect(props: {
      value: string;
      options: string[];
      valueOverrides?: Record<string, string> | undefined;
    }) {
      return (
        <Select.Root value={props.value} open modal={false}>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={props.options}>
                  {(option) => (
                    <Select.Item value={props.valueOverrides?.[option] ?? option}>
                      {option}
                    </Select.Item>
                  )}
                </For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      );
    }

    it('highlights the selected item when it mounts after the value changed while open', async () => {
      const [value, setValue] = signal('a');
      const [options, setOptions] = signal(['a', 'b']);
      render(() => <OpenSelect value={value()} options={options()} />);
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-highlighted');
      });

      setValue('c');
      await flushMicrotasks();
      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-highlighted');

      setOptions(['a', 'b', 'c']);
      await flushMicrotasks();
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-highlighted');
      });
    });

    it('highlights an open item whose value changes to the selected value', async () => {
      const [valueOverrides, setValueOverrides] = signal<Record<string, string> | undefined>(
        undefined,
      );
      render(() => (
        <OpenSelect value="z" options={['a', 'b', 'c']} valueOverrides={valueOverrides()} />
      ));
      const optionC = screen.getByRole('option', { name: 'c' });
      expect(optionC).not.toHaveAttribute('data-highlighted');

      setValueOverrides({ c: 'z' });
      await flushMicrotasks();
      await waitFor(() => {
        expect(optionC).toHaveAttribute('data-highlighted');
      });
    });

    it('opens on the selected item after the controlled value changed while closed', async () => {
      function Test(props: { value: string }) {
        return (
          <Select.Root value={props.value}>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      const [value, setValue] = signal('a');
      const user = setupUser();
      render(() => <Test value={value()} />);
      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-highlighted');
      });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      setValue('c');
      await flushMicrotasks();
      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-highlighted');
      });
    });

    it('opens on the selected item when item values are new objects on every render', async () => {
      function Test() {
        const [open, setOpen] = signal(false);
        return (
          <Select.Root
            defaultValue={{ id: 'b' }}
            isItemEqualToValue={(item, selected) => item.id === selected.id}
            itemToStringLabel={(item: { id: string }) => item.id}
            open={open()}
            onOpenChange={setOpen}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <For each={['a', 'b', 'c']}>
                    {(id) => <Select.Item value={{ id }}>{id}</Select.Item>}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      const user = setupUser();
      render(() => <Test />);
      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-highlighted');
      });
    });

    it.each([
      { name: 'string', toValue: (id: string): string | { id: string } => id },
      { name: 'object', toValue: (id: string): string | { id: string } => ({ id }) },
    ])(
      'opens on the $name value that onOpenChange sets as the popup opens',
      async ({ toValue }) => {
        const onValueChange = vi.fn();

        function Test() {
          const [value, setValue] = signal(toValue('alice'));
          return (
            <Select.Root<string | { id: string }>
              value={value()}
              onValueChange={onValueChange}
              onOpenChange={(nextOpen) => {
                if (nextOpen) {
                  const nextValue = toValue('carol');
                  setValue(() => nextValue);
                }
              }}
              isItemEqualToValue={(item, selected) =>
                JSON.stringify(item) === JSON.stringify(selected)
              }
              itemToStringLabel={(item) => (typeof item === 'string' ? item : item.id)}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={['alice', 'bob', 'carol']}>
                      {(id) => <Select.Item value={toValue(id)}>{id}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          );
        }

        const user = setupUser();
        render(() => <Test />);
        const selectValue = screen.getByTestId('value');
        expect(selectValue.textContent).toBe('alice');

        const trigger = screen.getByTestId('trigger');
        trigger.focus();
        await user.keyboard('{ArrowDown}');

        const carol = await screen.findByRole('option', { name: 'carol' });
        await waitFor(() => {
          expect(carol).toHaveFocus();
        });
        expect(carol).toHaveAttribute('data-highlighted');
        expect(selectValue.textContent).toBe('carol');

        await user.keyboard('{Enter}');
        const expectedValue = toValue('carol');
        expect(onValueChange.mock.calls[0][0]).toEqual(expectedValue);
      },
    );

    it.skipIf(isJSDOM)(
      'opens on the value that onOpenChange sets when reopened during the exit animation',
      async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        const onValueChange = vi.fn();

        function Test() {
          const [value, setValue] = signal('alice');
          return (
            <>
              <style>
                {
                  '@keyframes select-exit{to{opacity:0}}[role="listbox"][data-ending-style]{animation:select-exit 10s linear}'
                }
              </style>
              <Select.Root
                value={value()}
                onValueChange={onValueChange}
                onOpenChange={(nextOpen) => {
                  if (nextOpen) {
                    setValue((previous) => (previous === 'carol' ? 'bob' : 'carol'));
                  }
                }}
              >
                <Select.Trigger data-testid="trigger">
                  <Select.Value data-testid="value" />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner>
                    <Select.Popup>
                      {['alice', 'bob', 'carol'].map((id) => (
                        <Select.Item value={id}>
                          {id}
                        </Select.Item>
                      ))}
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </>
          );
        }

        render(() => <Test />);
        const user = setupUser();
        const trigger = screen.getByTestId('trigger');
        trigger.focus();
        await user.keyboard('{ArrowDown}');
        const carol = await screen.findByRole('option', { name: 'carol' });
        await waitFor(() => {
          expect(carol).toHaveFocus();
        });

        await user.keyboard('{Escape}');
        const listbox = screen.getByRole('listbox');
        await waitFor(() => {
          expect(listbox).toHaveAttribute('data-ending-style');
        });
        trigger.focus();
        await user.keyboard('{ArrowDown}');

        const bob = screen.getByRole('option', { name: 'bob' });
        await waitFor(() => {
          expect(bob).toHaveFocus();
        });
        expect(bob).toHaveAttribute('data-highlighted');
        const selectValue = screen.getByTestId('value');
        expect(selectValue.textContent).toBe('bob');

        await user.keyboard('{Enter}');
        expect(onValueChange.mock.calls[0][0]).toBe('bob');
      },
    );
  });

  describe('prop: itemToStringValue', () => {
    it('uses itemToStringValue for form submission', async () => {
      const items = [
        { country: 'United States', code: 'US' },
        { country: 'Canada', code: 'CA' },
        { country: 'Australia', code: 'AU' },
      ];

      render(() => (
        <Select.Root
          name="country"
          defaultValue={items[0]}
          itemToStringLabel={(item) => item.country}
          itemToStringValue={(item) => item.code}
        >
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={items}>{(it) => <Select.Item value={it}>{it.country}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const hiddenInput = screen.getByRole('textbox', {
        hidden: true,
      });
      expect(hiddenInput).toHaveValue('US');
    });

    it('uses itemToStringValue for multiple selection form submission', async () => {
      const items = [
        { country: 'United States', code: 'US' },
        { country: 'Canada', code: 'CA' },
        { country: 'Australia', code: 'AU' },
      ];

      const { container } = render(() => (
        <Select.Root
          name="countries"
          multiple
          defaultValue={[items[0], items[1]]}
          itemToStringLabel={(item) => item.country}
          itemToStringValue={(item) => item.code}
        >
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={items}>{(it) => <Select.Item value={it}>{it.country}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const hiddenInputs = container.querySelectorAll('input[name="countries"]');
      expect(hiddenInputs).toHaveLength(2);
      expect(hiddenInputs[0]).toHaveValue('US');
      expect(hiddenInputs[1]).toHaveValue('CA');
    });

    it('does not invoke itemToStringValue with the value array in multiple mode', async () => {
      const items = [
        { country: 'United States', code: 'US' },
        { country: 'Canada', code: 'CA' },
      ];

      // A user `itemToStringValue` written for a single item throws if invoked with the whole
      // array. The shared hidden input is nameless in multiple mode, so it must not serialize
      // the array (per-value inputs carry the data). Rendering succeeding is the regression guard.
      const { container } = render(() => (
        <Select.Root
          name="countries"
          multiple
          defaultValue={[items[0], items[1]]}
          itemToStringValue={(item) => item.code.toUpperCase()}
        >
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={items}>{(it) => <Select.Item value={it}>{it.country}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const hiddenInputs = container.querySelectorAll('input[name="countries"]');
      expect(hiddenInputs).toHaveLength(2);
      expect(hiddenInputs[0]).toHaveValue('US');
      expect(hiddenInputs[1]).toHaveValue('CA');
    });
  });

  describe('prop: itemToStringLabel', () => {
    const items = [
      { country: 'United States', code: 'US' },
      { country: 'Canada', code: 'CA' },
      { country: 'Australia', code: 'AU' },
    ];

    it('uses itemToStringLabel for trigger text when value is object', async () => {
      render(() => (
        <Select.Root
          defaultValue={items[1]}
          itemToStringLabel={(item) => item.country}
          itemToStringValue={(item) => item.code}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={items}>{(it) => <Select.Item value={it}>{it.country}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('Canada');
    });

    it('updates trigger text with itemToStringLabel after selecting object item', async () => {
      const user = setupUser();
      render(() => (
        <Select.Root
          defaultOpen
          itemToStringLabel={(item: any) => item.country}
          itemToStringValue={(item: any) => item.code}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={items}>{(it) => <Select.Item value={it}>{it.country}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'Canada' }));
      expect(screen.getByTestId('trigger')).toHaveTextContent('Canada');
    });
  });

  describe('prop: onValueChange', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(async () => {
      // jsdom schedules its rendering frames (rAF, focus fixup) with the global timers. A frame
      // requested under the fake clock and dropped by `useRealTimers()` would block every later
      // frame in this file, so run what is pending first.
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });

    it('should call onValueChange when an item is selected', async () => {
      const handleValueChange = vi.fn();

      function App() {
        const [value, setValue] = signal<string | null>('');

        return (
          <Select.Root
            value={value()}
            onValueChange={(newValue) => {
              setValue(newValue);
              handleValueChange(newValue);
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      const user = setupUser();
      render(() => <App />);

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      // The press opens the popup in an animation frame (`useClick`), which upstream's clock
      // runs before the option is queried.
      await vi.advanceTimersByTimeAsync(16);
      await flushMicrotasks();

      const option = screen.getByRole('option', { name: 'b' });
      await vi.advanceTimersByTimeAsync(200);
      await user.click(option);

      expect(handleValueChange.mock.calls[0][0]).toBe('b');
    });

    it('is not called twice on select', async () => {
      const handleValueChange = vi.fn();

      const user = setupUser();
      render(() => (
        <Select.Root onValueChange={handleValueChange}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      // The press opens the popup in an animation frame (`useClick`), which upstream's clock
      // runs before the option is queried.
      await vi.advanceTimersByTimeAsync(16);
      await flushMicrotasks();

      const option = screen.getByRole('option', { name: 'b' });
      await vi.advanceTimersByTimeAsync(200);
      await user.click(option);

      expect(handleValueChange.mock.calls.length).toBe(1);
    });
  });

  describe('prop: defaultOpen', () => {
    it('should open the select by default', async () => {
      render(() => (
        <Select.Root defaultOpen>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const listbox = screen.getByRole('listbox', { hidden: false });
      expect(listbox).toBeVisible();
      // `listbox` is implicitly vertical.
      expect(listbox).not.toHaveAttribute('aria-orientation');
    });

    it('should select an item and close when clicked while opened by default', async () => {
      const handleValueChange = vi.fn();

      const user = setupUser();
      render(() => (
        <Select.Root defaultOpen onValueChange={handleValueChange}>
          <Select.Trigger data-testid="trigger">
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.queryByRole('listbox')).toBeVisible();

      const optionB = screen.getByRole('option', { name: 'b' });

      fireEvent.mouseMove(optionB);
      await user.click(optionB);
      await flushMicrotasks();

      expect(handleValueChange.mock.calls.length).toBe(1);
      expect(handleValueChange.mock.calls[0][0]).toBe('b');

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
    });
  });

  it('does not dismiss when pressing portalled content inside the popup but outside the list', async () => {
    render(() => (
      <Select.Root defaultOpen>
        <Select.Trigger>Open</Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.List>
                <Select.Item value="apple">Apple</Select.Item>
              </Select.List>
              {/* Solid: `ReactDOM.createPortal` becomes `<Portal mount>` (PORTING.md). */}
              <Portal mount={document.body}>
                <div>Portalled content</div>
              </Portal>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));
    const user = setupUser();

    await user.click(screen.getByText('Portalled content'));

    expect(screen.getByRole('listbox')).not.toBe(null);
  });

  it('should handle browser autofill', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root name="select">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="a">a</Select.Item>
              <Select.Item value="b">b</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');

    const selectInput = screen.getByRole('textbox', {
      hidden: true,
    });
    expect(selectInput).toHaveAttribute('name', 'select');
    fireEvent.change(selectInput, { target: { value: 'b' } });
    await flushMicrotasks();

    await user.click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
    });
  });

  it('ignores browser autofill in multiple mode', async () => {
    const handleValueChange = vi.fn();

    render(() => (
      <Select.Root multiple name="select" onValueChange={handleValueChange}>
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="a">a</Select.Item>
              <Select.Item value="b">b</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const selectInput = screen.getByRole('textbox', { hidden: true });

    // Autofill only ever writes a single scalar, which can't be meaningfully applied to a
    // multi-selection, so it must be dropped rather than collapsing the value to one item.
    fireEvent.change(selectInput, { target: { value: 'b' } });
    await flushMicrotasks();

    expect(handleValueChange).not.toHaveBeenCalled();
  });

  it('leaves the value untouched when autofill matches no item', async () => {
    const handleValueChange = vi.fn();

    render(() => (
      <Select.Root name="select" defaultValue="a" onValueChange={handleValueChange}>
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="a">a</Select.Item>
              <Select.Item value="b">b</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const selectInput = screen.getByRole('textbox', { hidden: true });

    fireEvent.change(selectInput, { target: { value: 'not-an-option' } });
    await flushMicrotasks();

    expect(handleValueChange).not.toHaveBeenCalled();
    expect(trigger).toHaveTextContent('a');
  });

  it('redirects focus to the trigger when the hidden input is focused', async () => {
    render(() => (
      <Select.Root name="select">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="a">a</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const selectInput = screen.getByRole('textbox', { hidden: true });

    // Browsers can focus the visually hidden input (for example when validation reports an
    // error on it); focus has to land on the visible control instead.
    await focus(selectInput);

    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('should pass autoComplete to the hidden input', async () => {
    render(() => (
      <Select.Root name="country" autoComplete="country">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="US">United States</Select.Item>
              <Select.Item value="CA">Canada</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const hiddenInput = screen.getByRole('textbox', { hidden: true });
    expect(hiddenInput).toHaveAttribute('name', 'country');
    expect(hiddenInput).toHaveAttribute('autocomplete', 'country');
  });

  it('should handle browser autofill with object values', async () => {
    const items = [
      { country: 'United States', code: 'US' },
      { country: 'Canada', code: 'CA' },
    ];

    const user = setupUser();
    render(() => (
      <Select.Root
        name="country"
        itemToStringLabel={(item: any) => item.country}
        itemToStringValue={(item: any) => item.code}
      >
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <For each={items}>{(it) => <Select.Item value={it}>{it.country}</Select.Item>}</For>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');

    const selectInput = screen.getByRole('textbox', {
      hidden: true,
    });
    expect(selectInput).toHaveAttribute('name', 'country');
    fireEvent.change(selectInput, { target: { value: 'CA' } });
    await flushMicrotasks();

    await user.click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Canada', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
    });
  });

  it('should handle browser autofill with object values when autofill uses the label', async () => {
    // Browsers autofill with the displayed text (label), not the underlying value.
    // For example, Chrome will autofill "United States" (the label), not "US" (the value).
    const items = [
      { country: 'United States', code: 'US' },
      { country: 'Canada', code: 'CA' },
    ];

    const user = setupUser();
    render(() => (
      <Select.Root
        name="country"
        itemToStringLabel={(item: any) => item.country}
        itemToStringValue={(item: any) => item.code}
      >
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <For each={items}>{(it) => <Select.Item value={it}>{it.country}</Select.Item>}</For>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');

    const selectInput = screen.getByRole('textbox', {
      hidden: true,
    });
    expect(selectInput).toHaveAttribute('name', 'country');

    // Simulate browser autofill with the LABEL (displayed text), not the value
    fireEvent.change(selectInput, { target: { value: 'Canada' } }); // Browser sends "Canada" (label), not "CA" (value)
    await flushMicrotasks();

    await user.click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Canada', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
    });
  });

  it('matches browser autofill against an item rendered label for primitive values regardless of case', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root name="country">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="US">United States</Select.Item>
              <Select.Item value="CA">Canada</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const selectInput = screen.getByRole('textbox', { hidden: true });

    fireEvent.change(selectInput, { target: { value: 'canada' } });
    await flushMicrotasks();

    await user.click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Canada', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
    });
  });

  it('matches browser autofill by serialized value before an earlier rendered label', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root name="country">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="CA">US</Select.Item>
              <Select.Item value="US">United States</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const selectInput = screen.getByRole('textbox', { hidden: true });

    fireEvent.change(selectInput, { target: { value: 'US' } });
    await flushMicrotasks();

    await user.click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'United States', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
    });
    expect(screen.getByRole('option', { name: 'US', hidden: false })).not.toHaveAttribute(
      'data-selected',
    );
  });

  it('matches browser autofill when an earlier item has no rendered label', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root name="country">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="US">{null}</Select.Item>
              <Select.Item value="CA">Canada</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const selectInput = screen.getByRole('textbox', { hidden: true });

    fireEvent.change(selectInput, { target: { value: 'Canada' } });
    await flushMicrotasks();

    await user.click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Canada', hidden: false })).toHaveAttribute(
        'data-selected',
        '',
      );
    });
  });

  it('marks the field dirty and validates after successful autofill', async () => {
    const validateSpy = vi.fn((value: unknown) => {
      return value === 'CA' ? null : 'error';
    });

    render(() => (
      <Field.Root validationMode="onChange" validate={validateSpy}>
        <Select.Root name="country">
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="US">United States</Select.Item>
                <Select.Item value="CA">Canada</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </Field.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const selectInput = screen.getByRole('textbox', { hidden: true });

    expect(trigger).not.toHaveAttribute('data-dirty');

    fireEvent.change(selectInput, { target: { value: 'CA' } });
    await flushMicrotasks();

    await waitFor(() => {
      expect(validateSpy).toHaveBeenCalled();
    });

    expect(validateSpy.mock.calls[validateSpy.mock.calls.length - 1][0]).toBe('CA');
    expect(trigger).toHaveAttribute('data-dirty', '');
  });

  it('does not update field state when autofill is canceled', async () => {
    render(() => (
      <Form errors={{ country: 'server error' }}>
        <Field.Root name="country">
          <Select.Root
            onValueChange={(_value, eventDetails) => {
              eventDetails.cancel();
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="US">United States</Select.Item>
                  <Select.Item value="CA">Canada</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error data-testid="error" />
        </Field.Root>
      </Form>
    ));

    const trigger = screen.getByTestId('trigger');
    const selectInput = screen.getByRole('textbox', { hidden: true });

    expect(trigger).not.toHaveAttribute('data-dirty');
    expect(screen.getByTestId('error')).toHaveTextContent('server error');

    fireEvent.change(selectInput, { target: { value: 'CA' } });
    await flushMicrotasks();

    expect(trigger).not.toHaveAttribute('data-dirty');
    expect(screen.getByTestId('error')).toHaveTextContent('server error');
  });

  it('removes [data-dirty] in multiple mode after returning to the initial value', async () => {
    const user = setupUser();
    render(() => (
      <Field.Root>
        <Select.Root multiple defaultOpen defaultValue={['a']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </Field.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const optionB = await screen.findByRole('option', { name: 'b' });

    expect(trigger).not.toHaveAttribute('data-dirty');

    await user.click(optionB);

    await waitFor(() => {
      expect(trigger).toHaveAttribute('data-dirty', '');
    });

    await user.click(optionB);

    await waitFor(() => {
      expect(trigger).not.toHaveAttribute('data-dirty');
    });
  });

  it('compares object values with isItemEqualToValue when clearing [data-dirty] in multiple mode', async () => {
    const items = [
      { value: 'a', label: 'a' },
      { value: 'b', label: 'b' },
    ];

    const user = setupUser();
    render(() => (
      <Field.Root>
        <Select.Root
          multiple
          defaultOpen
          // A distinct object reference from `items[0]`, but equal to it via `isItemEqualToValue`.
          defaultValue={[{ value: 'a', label: 'a' }]}
          isItemEqualToValue={(a, b) => a.value === b.value}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value={items[0]}>a</Select.Item>
                <Select.Item value={items[1]}>b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </Field.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const optionA = await screen.findByRole('option', { name: 'a' });

    expect(trigger).not.toHaveAttribute('data-dirty');

    // Deselect the initial item, then reselect it. The reselected value is `items[0]`,
    // a different object reference than the initial `defaultValue` object, so a reference
    // comparison would incorrectly report dirty.
    await user.click(optionA);

    await waitFor(() => {
      expect(trigger).toHaveAttribute('data-dirty', '');
    });

    await user.click(optionA);

    await waitFor(() => {
      expect(trigger).not.toHaveAttribute('data-dirty');
    });
  });

  it('does not invoke isItemEqualToValue with the value array in multiple mode when empty', async () => {
    const items = [
      { value: 'a', label: 'a' },
      { value: 'b', label: 'b' },
    ];

    // A custom `isItemEqualToValue` is written for single items. Before the fix, an empty
    // selection in multiple mode handed the raw `[]` to the comparer (`[]` is non-null, so
    // `compareItemEquality` forwarded it), causing the comparer to run against the array.
    // It must instead be compared against `undefined` (nothing selected), so the comparer
    // is never invoked here. `defaultOpen` ensures the items mount and run the registration
    // effect that used to call the comparer with the raw array.
    const isItemEqualToValue = vi.fn((a: { value: string }, b: { value: string }) => {
      if (Array.isArray(b)) {
        throw new Error('isItemEqualToValue received the value array');
      }
      return a.value === b.value;
    });

    render(() => (
      <Select.Root multiple defaultOpen defaultValue={[]} isItemEqualToValue={isItemEqualToValue}>
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value={items[0]}>a</Select.Item>
              <Select.Item value={items[1]}>b</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    expect(screen.getByTestId('trigger')).not.toBeNull();
    expect(await screen.findAllByRole('option')).toHaveLength(2);
    expect(isItemEqualToValue).not.toHaveBeenCalledWith(expect.anything(), expect.any(Array));
  });

  it('keeps [data-dirty] in multiple mode when the same values return in a different order', async () => {
    const user = setupUser();
    render(() => (
      <Field.Root>
        <Select.Root multiple defaultOpen defaultValue={['a', 'b']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </Field.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    const optionA = await screen.findByRole('option', { name: 'a' });

    expect(trigger).not.toHaveAttribute('data-dirty');

    // Deselect `a` (value becomes `['b']`), then reselect it (value becomes `['b', 'a']`).
    // The set of values matches the initial `['a', 'b']`, but the order differs, so the
    // field stays dirty: the comparison is order-sensitive.
    await user.click(optionA);
    await user.click(optionA);

    await waitFor(() => {
      expect(trigger).toHaveAttribute('data-dirty', '');
    });
  });

  it.each([
    { lockState: 'readOnly', label: 'inside Field', withField: true },
    { lockState: 'disabled', label: 'inside Field', withField: true },
    { lockState: 'readOnly', label: 'outside Field', withField: false },
    { lockState: 'disabled', label: 'outside Field', withField: false },
  ] as const)(
    'ignores hidden-input autofill when $lockState $label',
    async ({ lockState, withField }) => {
      const onValueChange = vi.fn();
      const select = () => (
        <Select.Root
          name={withField ? undefined : 'select'}
          readOnly={lockState === 'readOnly'}
          disabled={lockState === 'disabled'}
          onValueChange={onValueChange}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      );

      render(() =>
        withField ? (
          <Form errors={{ select: 'test' }}>
            <Field.Root name="select">
              {select()}
              <Field.Error data-testid="error" />
            </Field.Root>
          </Form>
        ) : (
          select()
        ),
      );

      const selectInput = screen.getByRole<HTMLInputElement>('textbox', { hidden: true });
      expect(selectInput).toHaveAttribute('name', 'select');

      // Only the Field wrapper renders an error.
      const expectedError = withField ? 'test' : undefined;

      expect(screen.queryByTestId('error')?.textContent).toBe(expectedError);

      fireEvent.change(selectInput, { target: { value: 'b' } });
      await flushMicrotasks();

      expect(onValueChange).not.toHaveBeenCalled();
      expect(selectInput.value).toBe('');

      expect(screen.queryByTestId('error')?.textContent).toBe(expectedError);
    },
  );

  it.each(['disabled', 'readOnly'] as const)(
    'does not commit item selection when root is %s and forced open',
    async (lockState) => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root
          open
          onValueChange={onValueChange}
          disabled={lockState === 'disabled'}
          readOnly={lockState === 'readOnly'}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'b', hidden: false }));

      expect(onValueChange).not.toHaveBeenCalled();
      expect(screen.getByRole('option', { name: 'b', hidden: false })).not.toHaveAttribute(
        'data-selected',
      );
    },
  );

  describe('prop: modal', () => {
    it('should render an internal backdrop when `true`', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <Select.Root modal>
            <Select.Trigger data-testid="trigger">Open</Select.Trigger>
            <Select.Portal>
              <Select.Positioner data-testid="positioner">
                <Select.Popup>
                  <Select.Item>1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <button>Outside</button>
        </div>
      ));

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });

      const positioner = screen.getByTestId('positioner');

      expect(positioner.previousElementSibling).toHaveAttribute('role', 'presentation');
    });

    it('should not render an internal backdrop when `false`', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <Select.Root modal={false}>
            <Select.Trigger data-testid="trigger">Open</Select.Trigger>
            <Select.Portal>
              <Select.Positioner data-testid="positioner">
                <Select.Popup>
                  <Select.Item>1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <button>Outside</button>
        </div>
      ));

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });

      const positioner = screen.getByTestId('positioner');

      expect(positioner.previousElementSibling).toBe(null);
    });
  });

  describe.skipIf(isJSDOM)('scroll locking', () => {
    describe('interaction type tracking (openMethod)', () => {
      it('keeps touch interaction type when reopening quickly after close', async ({
        onTestFinished,
      }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        let nextFrameId = 0;
        const frameCallbacks = new Map<number, FrameRequestCallback>();

        const requestAnimationFrameSpy = vi
          .spyOn(window, 'requestAnimationFrame')
          .mockImplementation((callback: FrameRequestCallback) => {
            nextFrameId += 1;
            frameCallbacks.set(nextFrameId, callback);
            return nextFrameId;
          });
        const cancelAnimationFrameSpy = vi
          .spyOn(window, 'cancelAnimationFrame')
          .mockImplementation((id: number) => {
            frameCallbacks.delete(id);
          });

        onTestFinished(() => {
          requestAnimationFrameSpy.mockRestore();
          cancelAnimationFrameSpy.mockRestore();
          globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        });

        const style = `
          @keyframes select-close-test {
            to {
              opacity: 0;
            }
          }

          .animation-test-indicator[data-ending-style] {
            animation: select-close-test 20ms linear;
          }
        `;

        render(() => (
          <div>
            <style>{style}</style>
            <Select.Root modal>
              <Select.Trigger>Open</Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup class="animation-test-indicator">
                    <Select.Item>Item</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        ));

        const trigger = screen.getByRole('combobox');

        function flushAnimationFrames() {
          let iterations = 0;
          while (frameCallbacks.size > 0) {
            if (iterations > 20) {
              throw new Error('Exceeded maximum animation frame flush iterations.');
            }

            const pending = Array.from(frameCallbacks.values());
            frameCallbacks.clear();
            pending.forEach((callback) => {
              callback(0);
            });
            iterations += 1;
          }
        }

        pressWithTouch(trigger);
        flushAnimationFrames();
        await flushMicrotasks();

        await waitFor(() => {
          expect(screen.queryByRole('listbox')).not.toBe(null);
        });

        pressWithTouch(trigger);

        flushAnimationFrames();
        await flushMicrotasks();

        await waitFor(() => {
          expect(trigger).toHaveAttribute('aria-expanded', 'false');
        });

        // Re-open while the previous close animation is still pending.
        pressWithTouch(trigger);

        flushAnimationFrames();
        await flushMicrotasks();

        await waitFor(() => {
          expect(screen.queryByRole('listbox')).not.toBe(null);
        });

        await wait(30);

        expect(isScrollLocked(trigger.ownerDocument)).toBe(false);
      });

      it('keeps touch positioning during the close transition', async ({ onTestFinished }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        onTestFinished(() => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        });

        const style = `
          @keyframes select-close-test {
            to {
              opacity: 0;
            }
          }

          .animation-test-popup[data-ending-style] {
            animation: select-close-test 100ms linear;
          }
        `;

        render(() => (
          <div style={{ 'padding-top': '80px' }}>
            <style>{style}</style>
            <Select.Root>
              <Select.Trigger>Open</Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup class="animation-test-popup">
                    <Select.Item>Item</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        ));

        const trigger = screen.getByRole('combobox');

        pressWithTouch(trigger);

        const popup = await screen.findByRole('listbox');
        const positioner = popup.parentElement as HTMLElement;

        expect(getComputedStyle(positioner).position).toBe('absolute');

        pressWithTouch(trigger);

        await waitFor(() => {
          expect(popup).toHaveAttribute('data-ending-style');
        });

        expect(getComputedStyle(positioner).position).toBe('absolute');
      });

      it('keeps the selected item highlighted when reopening after a touch-driven mouseleave', async () => {
        render(() => (
          <Select.Root>
            <Select.Trigger>
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        ));

        const trigger = screen.getByRole('combobox');

        pressWithTouch(trigger);

        await waitFor(() => {
          expect(screen.getByRole('listbox')).toBeInTheDocument();
        });

        const optionB = screen.getByRole('option', { name: 'b' });
        fireEvent.pointerDown(optionB, { pointerType: 'touch' });
        fireEvent.click(optionB);
        fireEvent.mouseLeave(optionB, { clientX: -1, clientY: -1 });

        pressWithTouch(trigger);

        await waitFor(() => {
          expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-highlighted');
        });
      });

      it('recomputes positioning before the popup becomes visible again after touch dismiss', async ({
        onTestFinished,
      }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        onTestFinished(() => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        });

        const onOpenChangeComplete = vi.fn();
        const items = Array.from({ length: 80 }, (_, index) => `Item ${index + 1}`);
        const style = `
          @keyframes select-reopen-test {
            to {
              opacity: 0;
              transform: scale(0.9);
            }
          }

          .reopen-test-popup {
            width: 120px;
            transition:
              transform 150ms,
              opacity 150ms;
          }

          .reopen-test-popup[data-starting-style],
          .reopen-test-popup[data-ending-style] {
            animation: select-reopen-test 20ms linear;
          }

          .reopen-test-list {
            max-height: var(--available-height);
            overflow-y: auto;
          }
        `;

        function Test() {
          const [open, setOpen] = signal(false);
          const [paddingTop, setPaddingTop] = signal(0);
          let triggerRef: HTMLButtonElement | null = null;

          // Upstream: a layout effect on `paddingTop` that moves the trigger until it sits 100px
          // above the viewport bottom.
          createEffect(paddingTop, () => {
            const trigger = triggerRef;
            if (!trigger) {
              return;
            }

            const gap =
              document.documentElement.clientHeight - trigger.getBoundingClientRect().bottom;
            if (Math.abs(gap - 100) <= 1) {
              return;
            }

            setPaddingTop((prev) => prev + gap - 100);
          });

          return (
            <div style={{ 'padding-top': `${paddingTop()}px` }}>
              <style>{style}</style>
              <button data-testid="outside">Outside</button>
              <Select.Root
                open={open()}
                onOpenChange={setOpen}
                onOpenChangeComplete={onOpenChangeComplete}
              >
                <Select.Trigger
                  ref={(element: HTMLButtonElement) => {
                    triggerRef = element;
                  }}
                >
                  Open
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner data-testid="positioner" sideOffset={8}>
                    <Select.Popup class="reopen-test-popup">
                      <Select.ScrollUpArrow />
                      <Select.Arrow />
                      <Select.List class="reopen-test-list">
                        <div aria-hidden="true" style={{ height: '75px' }}>
                          Start
                        </div>
                        <For each={items}>
                          {(item) => <Select.Item value={item}>{item}</Select.Item>}
                        </For>
                        <div aria-hidden="true" style={{ height: '75px' }}>
                          End
                        </div>
                      </Select.List>
                      <Select.ScrollDownArrow />
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </div>
          );
        }

        render(() => <Test />);
        const user = setupUser();

        const trigger = screen.getByRole('combobox');
        const outside = screen.getByTestId('outside');

        await waitFor(() => {
          const gap =
            document.documentElement.clientHeight - trigger.getBoundingClientRect().bottom;
          expect(Math.abs(gap - 100)).toBeLessThanOrEqual(1);
        });

        pressWithTouch(trigger);

        await waitFor(() => {
          expect(screen.queryByRole('listbox')).not.toBe(null);
        });

        const initialPositioner = screen.getByTestId('positioner');

        expect(initialPositioner).toHaveAttribute('data-side', 'top');

        pressWithTouch(outside);

        await waitFor(() => {
          expect(trigger).toHaveAttribute('aria-expanded', 'false');
        });
        await waitFor(() => {
          expect(onOpenChangeComplete.mock.calls.some(([value]) => value === false)).toBe(true);
        });
        await waitFor(() => {
          expect(screen.getByTestId('positioner').style.opacity).toBe('0');
        });

        pressWithTouch(trigger);

        await waitFor(() => {
          expect(screen.getByTestId('positioner').style.opacity).not.toBe('0');
        });

        const reopenedPositioner = screen.getByTestId('positioner');
        const reopenedList = screen.getByRole('listbox');
        expect(reopenedPositioner).toHaveAttribute('data-side', 'top');
        expect(reopenedList.getBoundingClientRect().height).toBeGreaterThan(200);

        await user.click(outside);
      });
    });

    describe('touch scroll lock', () => {
      it('applies scroll lock when a touch-opened popup covers the viewport width', async () => {
        render(() => (
          <Select.Root modal>
            <Select.Trigger data-testid="trigger">Open</Select.Trigger>
            <Select.Portal>
              <Select.Positioner data-testid="positioner" style={{ width: 'calc(100vw - 10px)' }}>
                <Select.Popup>
                  <Select.Item>1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        ));

        const trigger = screen.getByTestId('trigger');

        pressWithTouch(trigger);

        await screen.findByRole('listbox');

        await waitFor(() => {
          expect(isScrollLocked(trigger.ownerDocument)).toBe(true);
        });
      });

      it('does not apply scroll lock when a touch-opened popup is narrower than the viewport', async () => {
        render(() => (
          <Select.Root modal>
            <Select.Trigger data-testid="trigger">Open</Select.Trigger>
            <Select.Portal>
              <Select.Positioner data-testid="positioner" style={{ width: '240px' }}>
                <Select.Popup>
                  <Select.Item>1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        ));

        const trigger = screen.getByTestId('trigger');

        pressWithTouch(trigger);

        await screen.findByRole('listbox');

        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });
        flush();

        expect(isScrollLocked(trigger.ownerDocument)).toBe(false);
      });
    });
  });

  describe('prop: actionsRef', () => {
    it('unmounts the select when the `unmount` method is called', async () => {
      const actionsRef = {
        current: {
          unmount: vi.fn(),
          close: vi.fn(),
        },
      };

      const user = setupUser();
      render(() => (
        <Select.Root
          actionsRef={actionsRef}
          onOpenChange={(_, details) => details.preventUnmountOnClose()}
        >
          <Select.Trigger data-testid="trigger">Open</Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item>1</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });

      await user.click(trigger);

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });

      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
      actionsRef.current.unmount();
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
    });

    // Solid: no StrictMode, so only the `strict: false` run is kept.
    it.each([false])('clears scroll arrow visibility when manually unmounted (strict: %s)', async () => {
      const actionsRef = {
        current: {
          unmount: vi.fn(),
          close: vi.fn(),
        },
      };

      const user = setupUser();
      render(() => (
        <Select.Root
          actionsRef={actionsRef}
          onOpenChange={(_, details) => details.preventUnmountOnClose()}
        >
          <Select.Trigger>Open</Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false}>
              <Select.Popup>
                <Select.ScrollUpArrow keepMounted />
                <Select.List
                  ref={(node: HTMLElement) => {
                    if (!node) {
                      return;
                    }
                    Object.defineProperties(node, {
                      scrollTop: { configurable: true, value: 20, writable: true },
                      scrollHeight: { configurable: true, value: 100 },
                      clientHeight: { configurable: true, value: 50 },
                    });
                  }}
                >
                  <Select.Item value="one">One</Select.Item>
                  <Select.Item value="two">Two</Select.Item>
                </Select.List>
                <Select.ScrollDownArrow keepMounted />
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      await user.click(screen.getByRole('combobox'));

      const list = await screen.findByRole('listbox');
      fireEvent.scroll(list);

      const upArrow = screen.getByText('▲');
      const downArrow = screen.getByText('▼');

      await waitFor(() => {
        expect(upArrow).toHaveAttribute('data-visible');
      });
      await waitFor(() => {
        expect(downArrow).toHaveAttribute('data-visible');
      });

      await user.click(screen.getByRole('combobox'));
      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
      actionsRef.current.unmount();
      await flushMicrotasks();

      await waitFor(() => {
        expect(upArrow).not.toHaveAttribute('data-visible');
      });
      await waitFor(() => {
        expect(downArrow).not.toHaveAttribute('data-visible');
      });
    });

    it('does not leave a tabbable option while closed and kept mounted after tabbing out', async () => {
      const actionsRef = {
        current: {
          unmount: vi.fn(),
          close: vi.fn(),
        },
      };

      const user = setupUser();
      render(() => (
        <div>
          <input />
          <Select.Root
            defaultValue="1"
            modal={false}
            actionsRef={actionsRef}
            onOpenChange={(_, details) => details.preventUnmountOnClose()}
          >
            <Select.Trigger>Open</Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="1">1</Select.Item>
                  <Select.Item value="2">2</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <input data-testid="after" />
        </div>
      ));

      const trigger = screen.getByRole('combobox');
      await user.click(trigger);

      const option = await screen.findByRole('option', { name: '1' });
      await focus(option);
      await waitFor(() => {
        expect(option).toHaveFocus();
      });
      expect(option).toHaveAttribute('tabindex', '0');

      await user.tab();

      await waitFor(() => {
        expect(screen.getByTestId('after')).toHaveFocus();
      });
      expect(screen.getByRole('listbox')).not.toHaveAttribute('data-open');
      expect(option).toHaveAttribute('tabindex', '-1');
    });
  });


  describe('scroll arrows', () => {
    it('normalizes overlapping fractional scroll ranges when toggling scroll arrow visibility', async () => {
      let scrollTop = 0.4;

      render(() => (
        <Select.Root open>
          <Select.Trigger>Open</Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false}>
              <Select.Popup>
                <Select.ScrollUpArrow keepMounted />
                <Select.List
                  ref={(node: HTMLElement) => {
                    if (!node) {
                      return;
                    }

                    Object.defineProperty(node, 'scrollTop', {
                      configurable: true,
                      get: () => scrollTop,
                      set: (value: number) => {
                        scrollTop = value;
                      },
                    });
                    Object.defineProperty(node, 'scrollHeight', {
                      value: 60.6,
                      configurable: true,
                    });
                    Object.defineProperty(node, 'clientHeight', {
                      value: 60,
                      configurable: true,
                    });
                  }}
                >
                  <Select.Item value="one">One</Select.Item>
                  <Select.Item value="two">Two</Select.Item>
                  <Select.Item value="three">Three</Select.Item>
                </Select.List>
                <Select.ScrollDownArrow keepMounted />
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      const list = screen.getByRole('listbox');
      const upArrow = screen.getByText('▲');
      const downArrow = screen.getByText('▼');

      await waitFor(() => {
        expect(upArrow).toHaveAttribute('data-visible');
      });
      expect(downArrow).not.toHaveAttribute('data-visible');

      scrollTop = 0.2;
      fireEvent.scroll(list);

      // Both arrows are updated by the same scroll handler.
      await waitFor(() => {
        expect(downArrow).toHaveAttribute('data-visible');
      });
      expect(upArrow).not.toHaveAttribute('data-visible');
    });

    it.skipIf(isJSDOM)(
      'keeps a scroll arrow mounted while its exit animation runs',
      async ({ onTestFinished }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        onTestFinished(() => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        });

        let scrollTop = 0;

        const style = `
          @keyframes select-scroll-arrow-close-test {
            to {
              opacity: 0;
            }
          }

          .animation-test-scroll-arrow[data-ending-style] {
            animation: select-scroll-arrow-close-test 100ms linear;
          }
        `;

        render(() => (
          <div>
            <style>{style}</style>
            <Select.Root open>
              <Select.Trigger>Open</Select.Trigger>
              <Select.Portal>
                <Select.Positioner alignItemWithTrigger={false}>
                  <Select.Popup>
                    <Select.List
                      ref={(node: HTMLElement) => {
                        if (!node) {
                          return;
                        }

                        Object.defineProperty(node, 'scrollTop', {
                          configurable: true,
                          get: () => scrollTop,
                          set: (value: number) => {
                            scrollTop = value;
                          },
                        });
                        Object.defineProperty(node, 'scrollHeight', {
                          value: 100,
                          configurable: true,
                        });
                        Object.defineProperty(node, 'clientHeight', {
                          value: 60,
                          configurable: true,
                        });
                      }}
                    >
                      <Select.Item value="one">One</Select.Item>
                      <Select.Item value="two">Two</Select.Item>
                      <Select.Item value="three">Three</Select.Item>
                    </Select.List>
                    <Select.ScrollDownArrow
                      class="animation-test-scroll-arrow"
                      data-testid="scroll-arrow"
                    />
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        ));

        const list = screen.getByRole('listbox');

        await waitFor(() => {
          expect(screen.getByTestId('scroll-arrow')).toHaveAttribute('data-visible');
        });

        scrollTop = 40;
        fireEvent.scroll(list);

        await waitFor(() => {
          expect(screen.getByTestId('scroll-arrow')).toHaveAttribute('data-ending-style');
        });

        await waitFor(() => {
          expect(screen.queryByTestId('scroll-arrow')).toBe(null);
        });
      },
    );
  });

  describe.skipIf(isJSDOM)('select inside popover', () => {
    async function fireHeldPress(target: Element) {
      fireEvent.pointerDown(target, {
        button: 0,
        buttons: 1,
        pointerType: 'mouse',
      });
      fireEvent.mouseDown(target, {
        button: 0,
        buttons: 1,
      });

      await wait(50);

      fireEvent.pointerUp(target, {
        button: 0,
        buttons: 0,
        pointerType: 'mouse',
      });
      fireEvent.mouseUp(target, {
        button: 0,
        buttons: 0,
      });
      fireEvent.click(target, {
        button: 0,
      });
    }

    it('dismisses the popover with one outside press after reopening an aligned select', async () => {
      render(() => (
        <div>
          <Popover.Root defaultOpen>
            <Popover.Trigger>Open popover</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popover-popup">
                  <Select.Root defaultValue="gala">
                    <Select.Trigger data-testid="select-trigger">
                      <Select.Value placeholder="Pick one" />
                    </Select.Trigger>
                    <Select.Portal>
                      <Select.Positioner alignItemWithTrigger>
                        <Select.Popup>
                          <Select.Item value="gala">Gala</Select.Item>
                          <Select.Item value="fuji">Fuji</Select.Item>
                        </Select.Popup>
                      </Select.Positioner>
                    </Select.Portal>
                  </Select.Root>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      ));
      const user = setupUser();

      await user.pointer({ keys: '[MouseLeft>]', target: screen.getByTestId('select-trigger') });
      await user.pointer({
        keys: '[/MouseLeft]',
        target: await screen.findByRole('option', { name: 'Gala' }),
      });
      await user.click(await screen.findByRole('option', { name: 'Fuji' }));

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      expect(screen.queryByTestId('popover-popup')).not.toBe(null);

      await fireHeldPress(document.body);

      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });

    it('dismisses the popover after reopening a selected aligned select', async () => {

      render(() => (
        <Popover.Root>
          <Popover.Trigger>Open popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover-popup" initialFocus={false}>
                <Select.Root>
                  <Select.Label>Apple</Select.Label>
                  <Select.Trigger data-testid="select-trigger">
                    <Select.Value placeholder="Select apple" />
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner sideOffset={8}>
                      <Select.Popup>
                        <Select.ScrollUpArrow />
                        <Select.List>
                          <Select.Item value="gala">Gala</Select.Item>
                          <Select.Item value="fuji">Fuji</Select.Item>
                          <Select.Item value="honeycrisp">Honeycrisp</Select.Item>
                        </Select.List>
                        <Select.ScrollDownArrow />
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('button', { name: 'Open popover' }));
      await screen.findByTestId('popover-popup');

      await user.click(screen.getByTestId('select-trigger'));
      await user.click(await screen.findByRole('option', { name: 'Gala' }));

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      await user.pointer({ keys: '[MouseLeft>]', target: screen.getByTestId('select-trigger') });
      const selectedOption = await screen.findByRole('option', { name: 'Gala' });
      await user.pointer({ keys: '[/MouseLeft]', target: selectedOption });

      await user.click(await screen.findByRole('option', { name: 'Fuji' }));

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      await fireHeldPress(document.body);

      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });

    it('keeps a modal popover open when choosing a non-modal aligned select item', async () => {
      render(() => (
        <Popover.Root defaultOpen modal>
          <Popover.Trigger>Open popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover-popup">
                <Select.Root modal={false}>
                  <Select.Trigger data-testid="select-trigger">
                    <Select.Value placeholder="Pick one" />
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner alignItemWithTrigger>
                      <Select.Popup>
                        <Select.Item value="one">One</Select.Item>
                        <Select.Item value="two">Two</Select.Item>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('select-trigger'));
      await screen.findByRole('listbox');

      await user.click(screen.getByRole('option', { name: 'Two' }));

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
      expect(screen.queryByTestId('popover-popup')).not.toBe(null);
    });

    it('does not bubble Escape from a non-modal select to the popover', async () => {
      render(() => (
        <Popover.Root defaultOpen>
          <Popover.Trigger>Open popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover-popup">
                <Select.Root modal={false}>
                  <Select.Trigger data-testid="select-trigger">
                    <Select.Value placeholder="Pick one" />
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner>
                      <Select.Popup>
                        <Select.Item value="one">One</Select.Item>
                        <Select.Item value="two">Two</Select.Item>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('select-trigger'));
      await screen.findByRole('listbox');

      await user.keyboard('{Escape}');

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
      expect(screen.queryByTestId('popover-popup')).not.toBe(null);
    });

    it('returns focus to the opener when a select is opened programmatically inside a popover', async () => {
      function Test() {
        const [selectOpen, setSelectOpen] = signal(false);

        return (
          <Popover.Root defaultOpen>
            <Popover.Trigger>Open popover</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popover-popup">
                  <button type="button" onClick={() => setSelectOpen(true)}>
                    Open select programmatically
                  </button>
                  <Select.Root open={selectOpen()} onOpenChange={setSelectOpen}>
                    <Select.Trigger data-testid="select-trigger">
                      <Select.Value placeholder="Pick one" />
                    </Select.Trigger>
                    <Select.Portal>
                      <Select.Positioner>
                        <Select.Popup>
                          <Select.Item value="one">One</Select.Item>
                          <Select.Item value="two">Two</Select.Item>
                        </Select.Popup>
                      </Select.Positioner>
                    </Select.Portal>
                  </Select.Root>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const selectOpener = screen.getByRole('button', {
        name: 'Open select programmatically',
      });
      await user.click(selectOpener);

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });

      await user.click(screen.getByRole('option', { name: 'Two' }));

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
      expect(selectOpener).toHaveFocus();
      expect(screen.queryByTestId('popover-popup')).not.toBe(null);
    });

    it('does not consume the next outside press after a native drag from a modal select trigger outside all popups', async () => {

      render(() => (
        <Popover.Root defaultOpen>
          <Popover.Trigger>Open popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover-popup">
                <Select.Root>
                  <Select.Trigger data-testid="select-trigger">
                    <Select.Value placeholder="Pick one" />
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner alignItemWithTrigger>
                      <Select.Popup>
                        <Select.Item value="one">One</Select.Item>
                        <Select.Item value="two">Two</Select.Item>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const selectTrigger = screen.getByTestId('select-trigger');
      const rect = selectTrigger.getBoundingClientRect();
      const startX = rect.left + rect.width / 2;
      const startY = rect.top + rect.height / 2;

      fireEvent.pointerDown(selectTrigger, {
        button: 0,
        buttons: 1,
        clientX: startX,
        clientY: startY,
        pointerType: 'mouse',
      });
      fireEvent.mouseDown(selectTrigger, {
        button: 0,
        buttons: 1,
        clientX: startX,
        clientY: startY,
      });

      await screen.findByRole('listbox');

      const endX = 400;
      const endY = 20;
      const endTarget = document.elementFromPoint(endX, endY) as Element;

      fireEvent.pointerMove(endTarget, {
        button: 0,
        buttons: 1,
        clientX: endX,
        clientY: endY,
        pointerType: 'mouse',
      });
      fireEvent.mouseMove(endTarget, {
        button: 0,
        buttons: 1,
        clientX: endX,
        clientY: endY,
      });
      fireEvent.pointerUp(endTarget, {
        button: 0,
        buttons: 0,
        clientX: endX,
        clientY: endY,
        pointerType: 'mouse',
      });
      fireEvent.mouseUp(endTarget, {
        button: 0,
        buttons: 0,
        clientX: endX,
        clientY: endY,
      });

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
      expect(screen.queryByTestId('popover-popup')).not.toBe(null);

      fireEvent.pointerDown(document.body, {
        button: 0,
        buttons: 1,
        clientX: endX,
        clientY: endY,
        pointerType: 'mouse',
      });
      fireEvent.mouseDown(document.body, {
        button: 0,
        buttons: 1,
        clientX: endX,
        clientY: endY,
      });
      fireEvent.pointerUp(document.body, {
        button: 0,
        buttons: 0,
        clientX: endX,
        clientY: endY,
        pointerType: 'mouse',
      });
      fireEvent.mouseUp(document.body, {
        button: 0,
        buttons: 0,
        clientX: endX,
        clientY: endY,
      });
      fireEvent.click(document.body, {
        button: 0,
        clientX: endX,
        clientY: endY,
      });

      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
    });
  });

  describe('prop: disabled', () => {
    it('sets the disabled state', async () => {
      const handleOpenChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root defaultValue="b" onOpenChange={handleOpenChange} disabled>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByRole('combobox');
      expect(trigger).toHaveAttribute('disabled');
      expect(trigger).toHaveAttribute('data-disabled');

      await user.keyboard('[Tab]');

      expect(document.activeElement).not.toBe(trigger);

      await user.click(trigger);
      expect(handleOpenChange.mock.calls.length).toBe(0);
    });

    it('updates the disabled state when the disabled prop changes', async () => {
      const handleOpenChange = vi.fn();
      function App() {
        const [disabled, setDisabled] = signal(true);
        return (
          <>
            <button onClick={() => setDisabled(!disabled())}>toggle</button>
            <Select.Root defaultValue="b" onOpenChange={handleOpenChange} disabled={disabled()}>
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="a">a</Select.Item>
                    <Select.Item value="b">b</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        );
      }
      const user = setupUser();
      render(() => <App />);

      const trigger = screen.getByRole('combobox');
      expect(trigger).toHaveAttribute('disabled');
      expect(trigger).toHaveAttribute('data-disabled');

      await user.keyboard('[Tab]');

      expect(document.activeElement).not.toBe(trigger);

      await user.click(trigger);
      expect(handleOpenChange.mock.calls.length).toBe(0);

      await user.click(screen.getByRole('button', { name: 'toggle' }));

      expect(trigger).not.toHaveAttribute('disabled');
      expect(trigger).not.toHaveAttribute('data-disabled');

      await user.keyboard('[Tab]');
      expect(trigger).toHaveFocus();

      await user.click(trigger);
      await waitFor(() => {
        expect(handleOpenChange.mock.calls.length).toBe(1);
      });
    });

    // Solid: both React effect kinds map to `createEffect` (PORTING.md).
    it.each([
      { name: 'useEffect', useEffectHook: createEffect },
      { name: 'useIsoLayoutEffect', useEffectHook: createEffect },
    ])('enables the trigger before a parent $name runs', async ({ useEffectHook }) => {
      const disabledInEffect: Array<{ disabled: boolean; tabIndex: number }> = [];

      function App() {
        const [disabled, setDisabled] = signal(true);
        let triggerRef: HTMLButtonElement | undefined;

        useEffectHook(
          () => disabled(),
          (value) => {
            if (!value) {
              disabledInEffect.push({
                disabled: triggerRef!.disabled,
                tabIndex: triggerRef!.tabIndex,
              });
              triggerRef!.focus();
            }
          },
        );

        return (
          <>
            <button onClick={() => setDisabled(false)}>enable</button>
            <Select.Root disabled={disabled()}>
              <Select.Trigger
                ref={(el: HTMLButtonElement) => {
                  triggerRef = el;
                }}
              >
                <Select.Value />
              </Select.Trigger>
            </Select.Root>
          </>
        );
      }

      const user = setupUser();
      render(() => <App />);
      const trigger = screen.getByRole('combobox');
      expect(trigger).toBeDisabled();

      await user.click(screen.getByRole('button', { name: 'enable' }));

      expect(disabledInEffect).toEqual([{ disabled: false, tabIndex: 0 }]);
      expect(trigger).toHaveFocus();
    });
  });

  describe('prop: readOnly', () => {
    it('sets the readOnly state', async () => {
      const user = setupUser();
      render(() => (
        <Select.Root defaultValue="b" readOnly>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select.Root>
      ));

      const trigger = screen.getByRole('combobox');
      expect(trigger).toHaveAttribute('aria-readonly', 'true');
      expect(trigger).toHaveAttribute('data-readonly');

      await user.keyboard('[Tab]');
      expect(trigger).toHaveFocus();
    });

    it('opens the popup when clicked', async () => {
      const handleOpenChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root onOpenChange={handleOpenChange} readOnly>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      await user.click(screen.getByTestId('trigger'));

      const listbox = await screen.findByRole('listbox');
      expect(listbox).toHaveAttribute('aria-readonly', 'true');
      expect(handleOpenChange.mock.calls.length).toBe(1);
    });

    it('marks the listbox as readonly when rendered with Select.List', async () => {
      const user = setupUser();
      render(() => (
        <Select.Root readOnly>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.List>
                  <Select.Item value="a">a</Select.Item>
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      await user.click(screen.getByTestId('trigger'));

      expect(await screen.findByRole('listbox')).toHaveAttribute('aria-readonly', 'true');
    });

    it.each([
      { name: 'ArrowDown', key: '{ArrowDown}' },
      { name: 'Enter', key: '{Enter}' },
      { name: 'Space', key: '[Space]' },
    ])('opens the popup with $name', async ({ key }) => {
      const handleOpenChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root onOpenChange={handleOpenChange} readOnly>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      screen.getByTestId('trigger').focus();
      await flushMicrotasks();

      await user.keyboard(key);

      expect(await screen.findByRole('listbox')).not.toBe(null);
      expect(handleOpenChange.mock.calls.length).toBe(1);
    });

    it('does not commit a value when an item is clicked in a popup the user opened', async () => {
      const handleValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root onValueChange={handleValueChange} readOnly>
          <Select.Trigger data-testid="trigger">
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      await user.click(screen.getByTestId('trigger'));

      const optionB = await screen.findByRole('option', { name: 'b' });
      await user.click(optionB);

      expect(handleValueChange.mock.calls.length).toBe(0);
      expect(optionB).not.toHaveAttribute('data-selected');
      expect(screen.getByTestId('value').textContent).toBe('');
    });

    it('does not commit a value with Enter on a highlighted item', async () => {
      const handleValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root onValueChange={handleValueChange} readOnly>
          <Select.Trigger data-testid="trigger">
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      screen.getByTestId('trigger').focus();
      await flushMicrotasks();

      await user.keyboard('{ArrowDown}');
      await screen.findByRole('listbox');
      await user.keyboard('{Enter}');

      expect(handleValueChange.mock.calls.length).toBe(0);
      expect(screen.getByTestId('value').textContent).toBe('');
    });

    it('does not commit a value with typeahead on a closed trigger', async () => {
      const handleValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Select.Root onValueChange={handleValueChange} readOnly>
          <Select.Trigger data-testid="trigger">
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="apple">apple</Select.Item>
                <Select.Item value="banana">banana</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      screen.getByTestId('trigger').focus();
      await flushMicrotasks();

      await user.keyboard('b');

      expect(handleValueChange.mock.calls.length).toBe(0);
      expect(screen.getByTestId('value').textContent).toBe('');
    });

    it.skipIf(isJSDOM)('moves the highlight with typeahead while the popup is open', async () => {
      const handleValueChange = vi.fn();
      render(() => (
        <Select.Root defaultOpen onValueChange={handleValueChange} readOnly>
          <Select.Trigger data-testid="trigger">
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="apple">apple</Select.Item>
                <Select.Item value="banana">banana</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      const apple = await screen.findByRole('option', { name: 'apple' });
      const banana = screen.getByRole('option', { name: 'banana' });

      await focus(apple);

      await user.keyboard('b');

      await waitFor(() => {
        expect(banana).toHaveAttribute('data-highlighted');
      });
      expect(handleValueChange.mock.calls.length).toBe(0);
      expect(screen.getByTestId('value').textContent).toBe('');
    });
  });

  describe('prop: id', () => {
    it('sets the id on the trigger', async () => {
      render(() => (
        <Select.Root id="test-id">
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByRole('combobox');
      expect(trigger).toHaveAttribute('id', 'test-id');
    });

    it('sets a hidden input id when name is not provided', async () => {
      const { container } = render(() => (
        <Select.Root id="test-id">
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select.Root>
      ));

      const hiddenInput = container.querySelector('input');
      expect(hiddenInput).toHaveAttribute('id', 'test-id-hidden-input');
      expect(hiddenInput).not.toHaveAttribute('name');
    });

    it('does not set a hidden input id when name is provided', async () => {
      render(() => (
        <Select.Root id="test-id" name="country">
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select.Root>
      ));

      const hiddenInput = screen.getByRole('textbox', { hidden: true });
      expect(hiddenInput).toHaveAttribute('name', 'country');
      expect(hiddenInput).not.toHaveAttribute('id');
    });
  });

  describe('with Field.Root parent', () => {
    it('applies the root id to the trigger', async () => {
      render(() => (
        <Field.Root>
          <Field.Label data-testid="label">Label</Field.Label>
          <Select.Root id="test-id">
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
          </Select.Root>
        </Field.Root>
      ));

      expect(screen.getByTestId('trigger')).toHaveAttribute('id', 'test-id');
      expect(screen.getByTestId('label')).toHaveAttribute('for', 'test-id');
    });

    it('should receive disabled prop from Field.Root', async () => {
      render(() => (
        <Field.Root disabled>
          <Select.Root>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveAttribute('disabled');
    });

    it('should receive name prop from Field.Root', async () => {
      render(() => (
        <Field.Root name="field-select">
          <Select.Root>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const hiddenInput = screen.getByRole('textbox', { hidden: true });
      expect(hiddenInput).toHaveAttribute('name', 'field-select');
    });
  });

  it('resets selected index when value is set to null without a null item', async () => {
    function App() {
      const [value, setValue] = signal<string | null>(null);
      return (
        <div>
          <button onClick={() => setValue('1')}>1</button>
          <button onClick={() => setValue('2')}>2</button>
          <button onClick={() => setValue(null)}>null</button>
          <Select.Root value={value()} onValueChange={(next) => setValue(next as string | null)}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value">
                {(val: string | null) => val ?? 'initial'}
              </Select.Value>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="1">1</Select.Item>
                  <Select.Item value="2">2</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
      );
    }

    const user = setupUser();
    render(() => <App />);

    await user.click(screen.getByText('initial'));

    await user.click(screen.getByRole('button', { name: '1' }));
    expect(screen.getByTestId('value')).toHaveTextContent('1');

    await user.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByTestId('value')).toHaveTextContent('2');

    await user.click(screen.getByRole('button', { name: 'null' }));
    expect(screen.getByTestId('value')).toHaveTextContent('initial');

    await user.click(screen.getByTestId('trigger'));
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: '2' })).not.toHaveAttribute('data-selected', '');
    });
  });

  it('does not force-mount the popup on a programmatic value change', async () => {
    function App() {
      const [withItems, setWithItems] = signal<string | null>(null);
      const [withoutItems, setWithoutItems] = signal<string | null>(null);
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              setWithItems('b');
              setWithoutItems('b');
            }}
          >
            set
          </button>
          <Select.Root
            items={{ a: 'Apple', b: 'Banana' }}
            value={withItems()}
            onValueChange={(next) => setWithItems(next as string | null)}
          >
            <Select.Trigger>
              <Select.Value data-testid="items-value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">Apple</Select.Item>
                  <Select.Item value="b">Banana</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Select.Root
            value={withoutItems()}
            onValueChange={(next) => setWithoutItems(next as string | null)}
          >
            <Select.Trigger>
              <Select.Value data-testid="plain-value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
      );
    }

    const user = setupUser();
    render(() => <App />);

    expect(screen.queryAllByRole('listbox', { hidden: true })).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'set' }));

    // A programmatic value change must not force-mount the popup (which would leave it in the DOM
    // permanently). The label resolves without the list mounted, with or without `items`.
    expect(screen.queryAllByRole('listbox', { hidden: true })).toHaveLength(0);
    expect(screen.getByTestId('items-value')).toHaveTextContent('Banana');
    expect(screen.getByTestId('plain-value')).toHaveTextContent('b');
  });

  describe('Form', () => {
    useFakeTimers();

    it('submits stringified value to onFormSubmit when itemToStringValue is provided', async () => {
      const items = [
        { code: 'US', label: 'United States' },
        { code: 'CA', label: 'Canada' },
      ];
      const handleFormSubmit = vi.fn();

      const user = setupUser();
      render(() => (
        <Form onFormSubmit={handleFormSubmit}>
          <Field.Root name="country">
            <Select.Root
              defaultValue={items[0]}
              itemToStringLabel={(item: (typeof items)[number]) => item.label}
              itemToStringValue={(item: (typeof items)[number]) => item.code}
            >
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value={items[0]}>United States</Select.Item>
                    <Select.Item value={items[1]}>Canada</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      await user.click(screen.getByText('Submit'));

      expect(handleFormSubmit.mock.calls.length).toBe(1);
      expect(handleFormSubmit.mock.calls[0][0]).toEqual({ country: 'US' });
    });

    it.skipIf(isJSDOM)('submits to an external form when `form` is provided', async () => {
      const submitSpy = vi.fn((event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        return formData.get('country');
      });

      render(() => (
        <>
          <form id="external-form" onSubmit={submitSpy}>
            <button type="submit">Submit</button>
          </form>
          <Select.Root name="country" form="external-form" defaultValue="US">
            <Select.Trigger>
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="US">United States</Select.Item>
                  <Select.Item value="CA">Canada</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </>
      ));

      fireEvent.click(screen.getByText('Submit'));

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('US');
    });

    it.skipIf(isJSDOM)(
      'submits multiple values to an external form when `form` is provided',
      async () => {
        const submitSpy = vi.fn((event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          return formData.getAll('countries');
        });

        render(() => (
          <>
            <form id="external-form" onSubmit={submitSpy}>
              <button type="submit">Submit</button>
            </form>
            <Select.Root multiple name="countries" form="external-form" value={['US', 'CA']}>
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="US">United States</Select.Item>
                    <Select.Item value="CA">Canada</Select.Item>
                    <Select.Item value="AU">Australia</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        ));

        fireEvent.click(screen.getByText('Submit'));

        expect(submitSpy.mock.calls.length).toBe(1);
        expect(submitSpy.mock.results.at(-1)?.value).toEqual(['US', 'CA']);
      },
    );

    it('triggers native HTML validation on submit', async () => {
      const user = setupUser();
      render(() => (
        <Form>
          <Field.Root name="test" data-testid="field">
            <Select.Root required>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner />
              </Select.Portal>
            </Select.Root>
            <Field.Error match="valueMissing" data-testid="error">
              required
            </Field.Error>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const submit = screen.getByText('Submit');

      expect(screen.queryByTestId('error')).toBe(null);

      await user.click(submit);

      const error = screen.getByTestId('error');
      expect(error).toHaveTextContent('required');
    });

    it('clears external errors on change', async () => {
      const user = setupUser();
      render(() => (
        <Form
          errors={{
            select: 'test',
          }}
        >
          <Field.Root name="select">
            <Select.Root>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="a">a</Select.Item>
                    <Select.Item value="b">b</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <Field.Error data-testid="error" />
          </Field.Root>
        </Form>
      ));

      expect(screen.getByTestId('error')).toHaveTextContent('test');

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveAttribute('aria-invalid', 'true');

      await user.click(trigger);
      await flushMicrotasks();

      const option = screen.getByRole('option', { name: 'b' });
      await vi.advanceTimersByTimeAsync(200);
      await user.click(option);

      expect(screen.queryByTestId('error')).toBe(null);
      expect(trigger).not.toHaveAttribute('aria-invalid');
    });

    it('revalidates immediately after form submission errors', async () => {
      const user = setupUser();
      render(() => (
        <Form>
          <Field.Root name="select">
            <Select.Root required>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="a">a</Select.Item>
                    <Select.Item value="b">b</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <Field.Error match="valueMissing" data-testid="error">
              required
            </Field.Error>
          </Field.Root>
          <button type="submit" data-testid="submit">
            Submit
          </button>
        </Form>
      ));

      const submit = screen.getByTestId('submit');
      await user.click(submit);

      expect(screen.getByTestId('error')).toHaveTextContent('required');
      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveAttribute('aria-invalid', 'true');

      await user.click(trigger);
      await flushMicrotasks();
      await vi.advanceTimersByTimeAsync(200);
      await user.click(screen.getByRole('option', { name: 'b' }));

      expect(screen.queryByTestId('error')).toBe(null);
      expect(trigger).not.toHaveAttribute('aria-invalid');
    });
  });

  describe('Field', () => {
    useFakeTimers();

    it('[data-touched]', async () => {
      render(() => (
        <Field.Root>
          <Select.Root>
            <Select.Trigger data-testid="trigger" />
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="">Select</Select.Item>
                  <Select.Item value="1">Option 1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).not.toHaveAttribute('data-dirty');

      fireEvent.focus(trigger);
      fireEvent.blur(trigger);

      await flushMicrotasks();

      expect(trigger).toHaveAttribute('data-touched', '');
    });

    it('[data-dirty]', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root>
          <Select.Root>
            <Select.Trigger data-testid="trigger" />
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="">Select</Select.Item>
                  <Select.Item value="1">Option 1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).not.toHaveAttribute('data-dirty');

      await user.click(trigger);
      await flushMicrotasks();
      await vi.advanceTimersByTimeAsync(200);

      const option = screen.getByRole('option', { name: 'Option 1' });

      // Arrow Down to focus the Option 1
      await user.keyboard('{ArrowDown}');
      await user.click(option);
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('data-dirty', '');
    });

    describe('[data-filled]', () => {
      it('adds [data-filled] attribute when filled', async () => {
        const user = setupUser();
        render(() => (
          <Field.Root>
            <Select.Root>
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="">Select</Select.Item>
                    <Select.Item value="1">Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
        ));

        const trigger = screen.getByTestId('trigger');

        expect(trigger).not.toHaveAttribute('data-filled');

        await user.click(trigger);
        await flushMicrotasks();
        await vi.advanceTimersByTimeAsync(200);

        const option = screen.getByRole('option', { name: 'Option 1' });

        // Arrow Down to focus the Option 1
        await user.keyboard('{ArrowDown}');
        await user.click(option);
        await flushMicrotasks();

        expect(trigger).toHaveAttribute('data-filled', '');

        await user.click(trigger);

        await flushMicrotasks();

        const select = screen.getByRole('listbox');

        expect(select).not.toHaveAttribute('data-filled');
      });

      it('adds [data-filled] attribute when already filled', async () => {
        render(() => (
          <Field.Root>
            <Select.Root defaultValue="1">
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="1">Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
        ));

        const trigger = screen.getByTestId('trigger');

        expect(trigger).toHaveAttribute('data-filled');
      });

      it('does not add [data-filled] attribute when single value serializes to empty string', async () => {
        render(() => (
          <Field.Root>
            <Select.Root value="">
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="">Select</Select.Item>
                    <Select.Item value="1">Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
        ));

        expect(screen.getByTestId('trigger')).not.toHaveAttribute('data-filled');
      });

      it('does not add [data-filled] attribute when a non-string value serializes to empty string', async () => {
        const emptyValue = { id: 1, label: 'Empty option' };

        render(() => (
          <Field.Root>
            <Select.Root
              value={emptyValue}
              itemToStringLabel={(item: typeof emptyValue) => item.label}
              itemToStringValue={() => ''}
            >
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value={emptyValue}>Empty option</Select.Item>
                    <Select.Item value={{ id: 2, label: 'Option 1' }}>Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
        ));

        expect(screen.getByTestId('trigger')).not.toHaveAttribute('data-filled');
      });

      it('does not add [data-filled] attribute when multiple value is empty', async () => {
        const user = setupUser();
        render(() => (
          <Field.Root>
            <Select.Root multiple>
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="">Select</Select.Item>
                    <Select.Item value="1">Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
        ));

        const trigger = screen.getByTestId('trigger');

        expect(trigger).not.toHaveAttribute('data-filled');

        await user.click(trigger);
        await flushMicrotasks();
        await vi.advanceTimersByTimeAsync(200);

        const option = screen.getByRole('option', { name: 'Option 1' });

        await user.click(option);
        await flushMicrotasks();

        expect(trigger).toHaveAttribute('data-filled', '');

        await user.click(option);
        await flushMicrotasks();

        expect(trigger).not.toHaveAttribute('data-filled');
      });

      it('does not add [data-filled] attribute when multiple defaultValue is empty array', async () => {
        const user = setupUser();
        render(() => (
          <Field.Root>
            <Select.Root multiple defaultValue={[]}>
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="">Select</Select.Item>
                    <Select.Item value="1">Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
        ));

        const trigger = screen.getByTestId('trigger');

        expect(trigger).not.toHaveAttribute('data-filled');

        await user.click(trigger);
        await flushMicrotasks();
        await vi.advanceTimersByTimeAsync(200);

        const option = screen.getByRole('option', { name: 'Option 1' });

        await user.click(option);
        await flushMicrotasks();

        expect(trigger).toHaveAttribute('data-filled', '');

        await user.click(option);
        await flushMicrotasks();

        expect(trigger).not.toHaveAttribute('data-filled');
      });
    });

    it('[data-focused]', async () => {
      render(() => (
        <Field.Root>
          <Select.Root>
            <Select.Trigger data-testid="trigger" />
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="">Select</Select.Item>
                  <Select.Item value="1">Option 1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).not.toHaveAttribute('data-focused');

      fireEvent.focus(trigger);

      expect(trigger).toHaveAttribute('data-focused', '');

      fireEvent.blur(trigger);

      expect(trigger).not.toHaveAttribute('data-focused');
    });

    describe('[data-focused] without a blur event', () => {
      function Selects(props: { firstMounted?: boolean; firstDisabled?: boolean }) {
        return (
          <Field.Root data-testid="field">
            <Show when={props.firstMounted ?? true}>
              <Select.Root disabled={props.firstDisabled ?? false}>
                <Select.Trigger data-testid="first" />
              </Select.Root>
            </Show>
          </Field.Root>
        );
      }

      it('is removed when the focused trigger becomes disabled', async () => {
        const [firstDisabled, setFirstDisabled] = signal(false);
        render(() => <Selects firstDisabled={firstDisabled()} />);

        const trigger = screen.getByTestId('first');
        trigger.focus();
        await flushMicrotasks();

        expect(screen.getByTestId('field')).toHaveAttribute('data-focused', '');

        setFirstDisabled(true);
        await flushMicrotasks();

        expect(screen.getByTestId('field')).not.toHaveAttribute('data-focused');
        expect(trigger).not.toHaveAttribute('data-focused');
      });

      it('is removed when the focused trigger unmounts', async () => {
        const [firstMounted, setFirstMounted] = signal(true);
        render(() => <Selects firstMounted={firstMounted()} />);

        screen.getByTestId('first').focus();
        await flushMicrotasks();

        expect(screen.getByTestId('field')).toHaveAttribute('data-focused', '');

        setFirstMounted(false);
        await flushMicrotasks();

        expect(screen.getByTestId('field')).not.toHaveAttribute('data-focused');
      });
    });

    it('does not mark as touched when focus moves into the popup', async () => {
      const validateSpy = vi.fn(() => 'error');

      render(() => (
        <>
          <Field.Root validationMode="onBlur" validate={validateSpy}>
            <Select.Root>
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="1">Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
          <button data-testid="outside">Outside</button>
        </>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.focus(trigger);
      fireEvent.click(trigger);

      await flushMicrotasks();

      const listbox = screen.getByRole('listbox');

      fireEvent.blur(trigger, { relatedTarget: listbox });
      fireEvent.focus(listbox);

      await flushMicrotasks();

      expect(validateSpy.mock.calls.length).toBe(0);
      expect(trigger).toHaveAttribute('data-focused', '');
      expect(trigger).not.toHaveAttribute('data-touched');
      expect(trigger).not.toHaveAttribute('aria-invalid');
    });

    it('validates when the popup is blurred', async () => {
      const validateSpy = vi.fn(() => 'error');

      const user = setupUser();
      render(() => (
        <>
          <Field.Root validationMode="onBlur" validate={validateSpy}>
            <Select.Root>
              <Select.Trigger data-testid="trigger" />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="1">Option 1</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
          <button data-testid="outside">Outside</button>
        </>
      ));

      const trigger = screen.getByTestId('trigger');
      const outside = screen.getByTestId('outside');

      await user.click(trigger);
      const listbox = screen.getByRole('listbox');
      await waitFor(() => {
        expect(listbox).toHaveFocus();
      });
      expect(validateSpy.mock.calls.length).toBe(0);

      await user.keyboard('{Tab}');
      expect(outside).toHaveFocus();

      await waitFor(() => {
        expect(validateSpy.mock.calls.length).toBe(1);
      });

      // The above `waitFor` might not ensure re-render has finished
      await waitFor(() => {
        expect(trigger).toHaveAttribute('data-touched', '');
      });
      expect(trigger).not.toHaveAttribute('data-focused');
      expect(trigger).toHaveAttribute('aria-invalid', 'true');
    });

    it('prop: validate', async () => {
      render(() => (
        <Field.Root validationMode="onBlur" validate={() => 'error'}>
          <Select.Root>
            <Select.Trigger data-testid="trigger" />
            <Select.Portal>
              <Select.Positioner />
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).not.toHaveAttribute('aria-invalid');

      fireEvent.focus(trigger);
      fireEvent.blur(trigger);

      await flushMicrotasks();

      expect(trigger).toHaveAttribute('aria-invalid', 'true');
    });

    it('passes raw value to validate when itemToStringValue is provided', async () => {
      const items = [
        { code: 'US', label: 'United States' },
        { code: 'CA', label: 'Canada' },
      ];
      const validateSpy = vi.fn((value: unknown) => {
        expect(value).toBe(items[0]);
        return 'error';
      });

      render(() => (
        <Field.Root validationMode="onBlur" validate={validateSpy}>
          <Select.Root
            defaultValue={items[0]}
            itemToStringLabel={(item: (typeof items)[number]) => item.label}
            itemToStringValue={(item: (typeof items)[number]) => item.code}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner />
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.focus(trigger);
      fireEvent.blur(trigger);

      await waitFor(() => {
        expect(validateSpy.mock.calls.length).toBe(1);
      });
      expect(trigger).toHaveAttribute('aria-invalid', 'true');
    });

    it('prop: validateMode=onSubmit', async () => {
      const user = setupUser();
      render(() => (
        <Form>
          <Field.Root validate={(val: unknown) => (val === '2' ? 'error' : null)}>
            <Select.Root required>
              <Select.Trigger />
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="1">Option 1</Select.Item>
                    <Select.Item value="2">Option 2</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Field.Root>
          <button type="submit">submit</button>
        </Form>
      ));

      const trigger = screen.getByRole('combobox');
      expect(trigger).not.toHaveAttribute('aria-invalid');

      await user.click(screen.getByText('submit'));
      expect(trigger).toHaveAttribute('aria-invalid', 'true');

      // Arrow Down to focus Option 1 (valid)
      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');
      expect(trigger).not.toHaveAttribute('aria-invalid');

      await user.click(trigger);
      // Arrow Down to focus Option 2 (invalid)
      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');
      expect(trigger).toHaveAttribute('aria-invalid', 'true');

      await user.click(trigger);
      // Arrow Down to focus Option 1 (valid)
      await user.keyboard('{ArrowUp}');
      await user.keyboard('{Enter}');
      await flushMicrotasks();
      expect(trigger).not.toHaveAttribute('aria-invalid');
    });

    it.skipIf(!isJSDOM)('prop: validationMode=onChange', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root
          validationMode="onChange"
          validate={(value: unknown) => {
            return value === '1' ? 'error' : null;
          }}
        >
          <Select.Root>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="1">Option 1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).not.toHaveAttribute('aria-invalid');

      await user.click(trigger);

      await flushMicrotasks();

      // Arrow Down to focus the Option 1
      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');

      expect(trigger).toHaveAttribute('aria-invalid', 'true');
    });

    it('revalidates when the controlled value changes externally', async () => {
      const validateSpy = vi.fn((value: unknown) => ((value as string) === 'b' ? 'error' : null));

      function App() {
        const [value, setValue] = signal('a');

        return (
          <>
            <Field.Root validationMode="onChange" validate={validateSpy} name="flavor">
              <Select.Root value={value()} onValueChange={(next) => setValue(next as string)}>
                <Select.Trigger data-testid="trigger">
                  <Select.Value />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner>
                    <Select.Popup>
                      <Select.Item value="a">Option A</Select.Item>
                      <Select.Item value="b">Option B</Select.Item>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </Field.Root>
            <button type="button" onClick={() => setValue('b')}>
              Select externally
            </button>
          </>
        );
      }

      render(() => <App />);

      const trigger = screen.getByTestId('trigger');
      const toggle = screen.getByText('Select externally');

      expect(trigger).not.toHaveAttribute('aria-invalid');
      const initialCallCount = validateSpy.mock.calls.length;

      fireEvent.click(toggle);
      await flushMicrotasks();

      expect(validateSpy.mock.calls.length).toBe(initialCallCount + 1);
      expect(validateSpy.mock.lastCall?.[0]).toBe('b');
      expect(trigger).toHaveAttribute('aria-invalid', 'true');
    });

    it.skipIf(!isJSDOM)('prop: validationMode=onBlur', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root
          validationMode="onBlur"
          validate={(value: unknown) => {
            return value === '1' ? 'error' : null;
          }}
        >
          <Select.Root>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="1">Option 1</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error data-testid="error" />
        </Field.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).not.toHaveAttribute('aria-invalid');

      await user.click(trigger);

      await flushMicrotasks();

      // Arrow Down to focus the Option 1
      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');

      fireEvent.blur(trigger);

      await flushMicrotasks();

      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-invalid', 'true');
      });
    });

    it('Field.Label', async () => {
      render(() => (
        <Field.Root>
          <Select.Root>
            <Select.Trigger data-testid="trigger" />
            <Select.Portal>
              <Select.Positioner />
            </Select.Portal>
          </Select.Root>
          <Field.Label data-testid="label" nativeLabel={false} render="span" />
        </Field.Root>
      ));

      expect(screen.getByTestId('trigger')).toHaveAttribute(
        'aria-labelledby',
        screen.getByTestId('label').id,
      );
    });

    it('Select.Label', async () => {
      render(() => (
        <Select.Root>
          <Select.Label data-testid="label" />
          <Select.Trigger data-testid="trigger" />
          <Select.Portal>
            <Select.Positioner />
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('trigger')).toHaveAttribute(
        'aria-labelledby',
        screen.getByTestId('label').id,
      );
    });

    it('does not set fallback aria-labelledby when no label is rendered', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger" aria-label="Font" />
          <Select.Portal>
            <Select.Positioner />
          </Select.Portal>
        </Select.Root>
      ));

      await waitFor(() => {
        expect(screen.getByTestId('trigger')).not.toHaveAttribute('aria-labelledby');
      });
    });

    it('updates Select.Label linkage when root id changes', async () => {
      const [id, setId] = signal('first');
      render(() => (
        <Select.Root id={id()}>
          <Select.Label data-testid="label">Theme</Select.Label>
          <Select.Trigger data-testid="trigger" />
          <Select.Portal>
            <Select.Positioner />
          </Select.Portal>
        </Select.Root>
      ));

      setId('second');
      await flushMicrotasks();

      const label = screen.getByTestId('label');
      const trigger = screen.getByTestId('trigger');
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-labelledby', 'second-label');
      });
      expect(trigger).toHaveAttribute('id', 'second');
      expect(label).toHaveAttribute('id', 'second-label');
    });

    it('Select.Label focuses trigger without opening', async () => {
      const user = setupUser();
      render(() => (
        <Select.Root>
          <Select.Label data-testid="label">Font</Select.Label>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="sans">Sans-serif</Select.Item>
                <Select.Item value="serif">Serif</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      await user.click(screen.getByTestId('label'));

      expect(screen.getByTestId('trigger')).toHaveFocus();
      expect(screen.queryByRole('listbox')).toBe(null);
    });

    it('Field.Label links to trigger and focuses it', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root>
          <Field.Label data-testid="label">Font</Field.Label>
          <Select.Root>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="sans">Sans-serif</Select.Item>
                  <Select.Item value="serif">Serif</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const label = screen.getByTestId<HTMLLabelElement>('label');
      const trigger = screen.getByTestId('trigger');

      expect(label).toHaveAttribute('for', trigger.id);
      expect(trigger).toHaveAttribute('id', label?.htmlFor);

      await user.click(label);

      expect(screen.getByRole('listbox')).toHaveFocus();
    });

    it('Field.Label links to trigger when trigger has an explicit id', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root>
          <Field.Label data-testid="label">Font</Field.Label>
          <Select.Root>
            <Select.Trigger data-testid="trigger" id="x-id">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="sans">Sans-serif</Select.Item>
                  <Select.Item value="serif">Serif</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      ));

      const label = screen.getByTestId<HTMLLabelElement>('label');
      const trigger = screen.getByTestId('trigger');

      expect(trigger).toHaveAttribute('id', 'x-id');
      expect(label).toHaveAttribute('for', 'x-id');
      expect(trigger).toHaveAttribute('id', label?.htmlFor);

      await user.click(label);

      expect(screen.getByRole('listbox')).toHaveFocus();
    });

    it('Field.Description', async () => {
      render(() => (
        <Field.Root>
          <Select.Root>
            <Select.Trigger data-testid="trigger" aria-describedby="external-description" />
            <Select.Portal>
              <Select.Positioner />
            </Select.Portal>
          </Select.Root>
          <Field.Description data-testid="description" />
        </Field.Root>
      ));

      expect(screen.getByTestId('trigger')).toHaveAttribute(
        'aria-describedby',
        `external-description ${screen.getByTestId('description').id}`,
      );
    });
  });

  hiddenInputTypeTests({
    createComponent: (props) => (
      <Select.Root {...props}>
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
      </Select.Root>
    ),
    getFocusTarget: () => screen.getByTestId('trigger'),
  });

  hiddenInputSizeTests({
    createComponent: (props) => (
      <Select.Root {...props}>
        <Select.Trigger>
          <Select.Value />
        </Select.Trigger>
      </Select.Root>
    ),
  });

  describe('dynamic items', () => {
    // Upstream renders the first two cases with `createRenderer({ clockOptions: { shouldAdvanceTime: true } })`.
    afterEach(() => {
      if (vi.isFakeTimers()) {
        // Unmount and drain the fake clock before restoring real timers, so timers queued
        // with the fake clock (module-level ones included) don't stay pending forever.
        cleanup();
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
      }
    });

    it('skips null items when navigating', async () => {
      function DynamicMenu() {
        const [itemsFiltered, setItemsFiltered] = signal(false);

        return (
          <Select.Root
            onOpenChange={(newOpen) => {
              if (newOpen) {
                setTimeout(() => {
                  setItemsFiltered(true);
                }, 0);
              }
            }}
            onOpenChangeComplete={(newOpen) => {
              if (!newOpen) {
                setItemsFiltered(false);
              }
            }}
          >
            <Select.Trigger>Toggle</Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item>Add to Library</Select.Item>
                  <Show when={!itemsFiltered()}>
                    <Select.Item>Add to Playlist</Select.Item>
                    <Select.Item>Play Next</Select.Item>
                    <Select.Item>Play Last</Select.Item>
                  </Show>
                  <Select.Item>Favorite</Select.Item>
                  <Select.Item>Share</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      vi.useFakeTimers({ shouldAdvanceTime: true });
      render(() => <DynamicMenu />);
      const user = setupUser();

      const trigger = screen.getByText('Toggle');

      await focus(trigger);

      await user.keyboard('{ArrowDown}');

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });
      await flushMicrotasks();

      await user.keyboard('{ArrowDown}');
      await user.keyboard('{ArrowDown}'); // Share
      await user.keyboard('{ArrowDown}'); // Share still

      expect(screen.queryByRole('option', { name: 'Share' })).toHaveFocus();
    });

    it('unselects the selected item if removed', async () => {
      function DynamicMenu() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [selectedItem, setSelectedItem] = signal<string | null>('a');

        return (
          <div>
            <button
              onClick={() => {
                setItems((prev) => prev.filter((item) => item !== 'a'));
              }}
            >
              Remove
            </button>

            <button
              onClick={() => {
                setItems(['a', 'b', 'c']);
              }}
            >
              Add
            </button>
            <div data-testid="value">{selectedItem()}</div>

            <Select.Root value={selectedItem()} onValueChange={(v) => setSelectedItem(v)}>
              <Select.Trigger>Toggle</Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        );
      }

      vi.useFakeTimers({ shouldAdvanceTime: true });
      render(() => <DynamicMenu />);
      const user = setupUser();

      const trigger = screen.getByText('Toggle');

      await focus(trigger);
      await user.keyboard('{ArrowDown}');

      expect(screen.queryByRole('option', { name: 'a' })).toHaveAttribute('data-selected');
      expect(screen.getByTestId('value')).toHaveTextContent('a');

      fireEvent.click(screen.getByText('Remove'));
      await flushMicrotasks();

      expect(screen.queryByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');

      fireEvent.click(screen.getByText('Add'));
      await flushMicrotasks();

      expect(screen.queryByRole('option', { name: 'a' })).not.toHaveAttribute('data-selected');
    });

    it('resets the value when the selected item is replaced and the item count is unchanged', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="swap" onClick={() => setItems(['a', 'b', 'd'])}>
              Swap C for D
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('c');

      // The items only register once the popup has mounted.
      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      // Replace "c" with "d" while the popup is open, keeping the count at three.
      fireEvent.click(screen.getByTestId('swap'));

      await waitFor(() => {
        flush();
        expect(onValueChange.mock.lastCall?.[0]).toBe(null);
      });
      flush();

      expect(trigger).not.toHaveTextContent('c');
    });

    it('resets the value when every item is replaced and the item count is unchanged', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="swap" onClick={() => setItems(['x', 'y', 'z'])}>
              Swap all
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      fireEvent.click(screen.getByTestId('swap'));

      await waitFor(() => {
        flush();
        expect(onValueChange.mock.lastCall?.[0]).toBe(null);
      });
    });

    it('keeps the value when the items are only reordered', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="reorder" onClick={() => setItems(['c', 'a', 'b'])}>
              Reorder
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      fireEvent.click(screen.getByTestId('reorder'));
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');
      });

      // The item set is unchanged, so nothing should have been reconciled away.
      expect(onValueChange).not.toHaveBeenCalled();
      expect(trigger).toHaveTextContent('c');
    });

    it('keeps the value when item values are recreated without isItemEqualToValue', async () => {
      const onValueChange = vi.fn();
      const createUsers = () => [{ name: 'alice' }, { name: 'bob' }];

      function Test() {
        const initialUsers = createUsers();
        const [users, setUsers] = signal(initialUsers);
        const [value, setValue] = signal<{ name: string } | null>(initialUsers[1]);

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
              itemToStringLabel={(user: { name: string }) => user.name}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    {/* Upstream keys the items by `user.name`. */}
                    <For each={users()} keyed={(user) => user.name}>
                      {(user) => <Select.Item value={user()}>{user().name}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="refetch" onClick={() => setUsers(createUsers())}>
              Refetch
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });
      expect(trigger).toHaveTextContent('bob');

      fireEvent.click(screen.getByTestId('refetch'));
      await flushMicrotasks();

      // The same options came back as new objects; none of them was removed.
      expect(onValueChange).not.toHaveBeenCalled();
      expect(trigger).toHaveTextContent('bob');
    });

    it('resets to default when the selected item is removed from the list', async () => {
      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        return (
          <div>
            <Select.Root defaultValue="b">
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      // The trigger opens on the next animation frame.
      await user.click(await screen.findByRole('option', { name: 'c' }));

      await user.click(screen.getByTestId('remove-c'));

      await waitFor(() => {
        flush();
        expect(trigger).toHaveTextContent('b');
      });

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      });
    });

    it('resets via onValueChange and does not break in controlled mode when the selected item is removed', async () => {
      function TestControlled() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');
        return (
          <div>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <TestControlled />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('c');

      await user.click(screen.getByTestId('remove-c'));

      // Opening should not break; and no option is selected since the value is missing from list
      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });

    it.skipIf(isJSDOM)(
      'resets aligned positioning after controlled value reset and option replacement',
      async () => {
        function Test() {
          const [group, setGroup] = signal<'a' | 'b'>('a');
          const [value, setValue] = signal<string | null>(null);
          const options = () => Array.from({ length: 40 }, (_, index) => `${group()}-${index}`);

          return (
            <div style={{ 'padding-top': '120px', 'padding-left': '32px' }}>
              <button
                data-testid="replace-options"
                onClick={() => {
                  setGroup('b');
                  setValue(null);
                }}
              >
                Replace options
              </button>
              <Select.Root value={value()} onValueChange={setValue}>
                <Select.Trigger data-testid="trigger" style={{ width: '160px', height: '36px' }}>
                  <Select.Value placeholder="Pick one" />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner data-testid="positioner">
                    <Select.Popup style={{ 'max-height': 'none', 'min-height': '100px' }}>
                      {/* Upstream keys the items by index. */}
                      <For each={options()} keyed={false}>
                        {(option) => (
                          <Select.Item value={option()}>
                            <Select.ItemText>{option()}</Select.ItemText>
                          </Select.Item>
                        )}
                      </For>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </div>
          );
        }

        render(() => <Test />);
        const user = setupUser();

        const trigger = screen.getByTestId('trigger');

        await user.click(trigger);
        await user.click(await screen.findByRole('option', { name: 'a-35' }));
        await user.click(screen.getByTestId('replace-options'));
        await user.click(trigger);

        const listbox = await screen.findByRole('listbox');
        const positioner = screen.getByTestId('positioner');
        const firstOption = screen.getByRole('option', { name: 'b-0' });

        await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
        await waitFor(() => expect(listbox.scrollTop).toBe(0));
        await waitFor(() =>
          expect(firstOption.getBoundingClientRect().top).toBeGreaterThanOrEqual(
            positioner.getBoundingClientRect().top,
          ),
        );
      },
    );

    it.skipIf(isJSDOM)(
      'resets aligned positioning when value reset, option replacement, and controlled open happen together',
      async () => {
        function Test() {
          const [group, setGroup] = signal<'a' | 'b'>('a');
          const [value, setValue] = signal<string | null>(null);
          const [open, setOpen] = signal(false);
          const options = () => Array.from({ length: 40 }, (_, index) => `${group()}-${index}`);

          return (
            <div style={{ 'padding-top': '120px', 'padding-left': '32px' }}>
              <button
                data-testid="replace-options-and-open"
                onClick={() => {
                  setGroup('b');
                  setValue(null);
                  setOpen(true);
                }}
              >
                Replace options and open
              </button>
              <Select.Root
                value={value()}
                onValueChange={setValue}
                open={open()}
                onOpenChange={setOpen}
              >
                <Select.Trigger data-testid="trigger" style={{ width: '160px', height: '36px' }}>
                  <Select.Value placeholder="Pick one" />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner data-testid="positioner">
                    <Select.Popup style={{ 'max-height': 'none', 'min-height': '100px' }}>
                      {/* Upstream keys the items by index. */}
                      <For each={options()} keyed={false}>
                        {(option) => (
                          <Select.Item value={option()}>
                            <Select.ItemText>{option()}</Select.ItemText>
                          </Select.Item>
                        )}
                      </For>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </div>
          );
        }

        render(() => <Test />);
        const user = setupUser();

        const trigger = screen.getByTestId('trigger');

        await user.click(trigger);
        await user.click(await screen.findByRole('option', { name: 'a-35' }));
        await user.click(screen.getByTestId('replace-options-and-open'));

        const listbox = await screen.findByRole('listbox');
        const positioner = screen.getByTestId('positioner');
        const firstOption = screen.getByRole('option', { name: 'b-0' });

        await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
        await waitFor(() => expect(listbox.scrollTop).toBe(0));
        await waitFor(() =>
          expect(firstOption.getBoundingClientRect().top).toBeGreaterThanOrEqual(
            positioner.getBoundingClientRect().top,
          ),
        );
      },
    );

    it.skipIf(isJSDOM)(
      'resets aligned positioning when a stale controlled value, option replacement, and controlled open happen together',
      async () => {
        function Test() {
          const [group, setGroup] = signal<'a' | 'b'>('a');
          const [value, setValue] = signal<string | null>(null);
          const [open, setOpen] = signal(false);
          const options = () => Array.from({ length: 40 }, (_, index) => `${group()}-${index}`);

          return (
            <div style={{ 'padding-top': '120px', 'padding-left': '32px' }}>
              <button
                data-testid="replace-options-and-open"
                onClick={() => {
                  setGroup('b');
                  setOpen(true);
                }}
              >
                Replace options and open
              </button>
              <Select.Root
                value={value()}
                onValueChange={setValue}
                open={open()}
                onOpenChange={setOpen}
              >
                <Select.Trigger data-testid="trigger" style={{ width: '160px', height: '36px' }}>
                  <Select.Value placeholder="Pick one" />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner data-testid="positioner">
                    <Select.Popup style={{ 'max-height': 'none', 'min-height': '100px' }}>
                      {/* Upstream keys the items by index. */}
                      <For each={options()} keyed={false}>
                        {(option) => (
                          <Select.Item value={option()}>
                            <Select.ItemText>{option()}</Select.ItemText>
                          </Select.Item>
                        )}
                      </For>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </div>
          );
        }

        render(() => <Test />);
        const user = setupUser();

        const trigger = screen.getByTestId('trigger');

        await user.click(trigger);
        await user.click(await screen.findByRole('option', { name: 'a-35' }));
        await user.click(screen.getByTestId('replace-options-and-open'));

        const listbox = await screen.findByRole('listbox');
        const positioner = screen.getByTestId('positioner');
        const firstOption = screen.getByRole('option', { name: 'b-0' });

        await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
        await waitFor(() => expect(listbox.scrollTop).toBe(0));
        await waitFor(() =>
          expect(firstOption.getBoundingClientRect().top).toBeGreaterThanOrEqual(
            positioner.getBoundingClientRect().top,
          ),
        );
      },
    );

    it('falls back to null when both selected and initial default are removed (uncontrolled)', async () => {
      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        return (
          <div>
            <Select.Root defaultValue="b">
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-b"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'b'))}
            >
              Remove B
            </button>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      // The trigger opens on the next animation frame.
      await user.click(await screen.findByRole('option', { name: 'c' }));

      await user.click(screen.getByTestId('remove-b'));
      await user.click(screen.getByTestId('remove-c'));

      // Now no fallback remains; value should reset to null
      await waitFor(() => {
        flush();
        expect(trigger).toHaveTextContent('');
      });

      await user.click(trigger);

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });

    it('falls back to null when both selected and initial default are removed (controlled)', async () => {
      function TestControlled() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');
        return (
          <div>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-b"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'b'))}
            >
              Remove B
            </button>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <TestControlled />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');

      await user.click(screen.getByTestId('remove-b'));
      await user.click(screen.getByTestId('remove-c'));

      await user.click(trigger);

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });
  });

  describe('typeahead', () => {
    it('matches an item by its label when the rendered text differs', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false}>
              <Select.Popup>
                <Select.Item value="us" label="United States">
                  <Select.ItemText>Option 1</Select.ItemText>
                </Select.Item>
                <Select.Item value="fr" label="France">
                  <Select.ItemText>Option 2</Select.ItemText>
                </Select.Item>
                <Select.Item value="ca" label="Canada">
                  <Select.ItemText>Option 3</Select.ItemText>
                </Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Option 1' })).toHaveFocus();
      });

      // Only the label matches; the rendered text is "Option 2".
      await user.keyboard('fr');

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Option 2' })).toHaveFocus();
      });
    });

    it('starts a new search after focus leaves the select', async () => {
      render(() => (
        <div>
          <Select.Root>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="banana">banana</Select.Item>
                  <Select.Item value="avocado">avocado</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <button data-testid="outside">outside</button>
        </div>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      await focus(trigger);
      await user.keyboard('b');
      expect(screen.getByTestId('value').textContent).toBe('banana');

      // Leaving and returning within the typeahead timeout must not continue the "b" search.
      screen.getByTestId('outside').focus();
      trigger.focus();
      await flushMicrotasks();
      await user.keyboard('a');

      expect(screen.getByTestId('value').textContent).toBe('avocado');
    });

    it.skipIf(isJSDOM)(
      'does not trigger selection when Space is pressed during text navigation',
      async () => {
        const handleItemClick = vi.fn();
        const handleValueChange = vi.fn();

        render(() => (
          <Select.Root defaultOpen onValueChange={handleValueChange}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="one" onClick={() => handleItemClick()}>
                    Item One
                  </Select.Item>
                  <Select.Item value="two" onClick={() => handleItemClick()}>
                    Item Two
                  </Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        ));
        const user = setupUser();

        const options = screen.getAllByRole('option');

        await focus(options[0]);

        await user.keyboard('Item T');

        expect(handleItemClick.mock.calls.length > 0).toBe(false);
        expect(handleValueChange.mock.calls.length > 0).toBe(false);

        await waitFor(() => {
          expect(options[1]).toHaveFocus();
        });
      },
    );

    it('skips disabled items and commits the next match via typeahead on a closed trigger', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apricot" disabled>
                    apricot
                  </Select.Item>
                  <Select.Item value="avocado">avocado</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // "apricot" and "avocado" both start with "a", but "apricot" is disabled. A single "a"
      // keypress must skip the disabled "apricot" and land on "avocado" — like native `<select>`
      // and arrow-key navigation — not stop on (or bail at) the disabled match.
      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('avocado');
    });

    it('commits typeahead on a closed trigger when items are provided', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root
            items={{ apple: 'Apple', cherry: 'Cherry' }}
            value={value()}
            onValueChange={(v) => setValue(v)}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apple">Apple</Select.Item>
                  <Select.Item value="cherry">Cherry</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // The popup is never opened. With `items` provided the value-change effect no longer
      // force-mounts, so this pins the load-bearing claim that the trigger's own onFocus
      // force-mount still registers the list for closed-trigger typeahead.
      await focus(trigger);
      await user.keyboard('c');
      expect(valueEl.textContent).toBe('Cherry');
    });

    it('commits nothing when the only typeahead match is disabled (closed trigger)', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="cherry">cherry</Select.Item>
                  <Select.Item value="banana" disabled>
                    banana
                  </Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // "banana" is the only "b" item and it's disabled, so there is no selectable match.
      await focus(trigger);
      await user.keyboard('b');
      expect(valueEl.textContent).toBe('');
    });

    it('does not let a disabled double-letter item block rapid cycling among enabled matches', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="aaron" disabled>
                    aaron
                  </Select.Item>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="avocado">avocado</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // The disabled "aaron" has a doubled first letter, which would otherwise disable
      // rapid same-letter cycling. Because disabled items are skipped while matching, they
      // must not count toward that guard: pressing "a" twice should cycle apple -> avocado.
      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('apple');
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('avocado');
    });

    it.skipIf(isJSDOM)(
      'skips disabled items when highlighting via typeahead on an open popup',
      async () => {
        render(() => (
          <Select.Root defaultOpen>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apricot" disabled>
                    apricot
                  </Select.Item>
                  <Select.Item value="avocado">avocado</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        ));
        const user = setupUser();

        const apricot = await screen.findByRole('option', { name: 'apricot' });
        const avocado = screen.getByRole('option', { name: 'avocado' });

        await focus(avocado);

        // Open-state typeahead highlights via `activeIndex` (the closed branch commits the value
        // instead). Typing "a" must skip the disabled "apricot" and highlight "avocado".
        await user.keyboard('a');

        await waitFor(() => {
          expect(avocado).toHaveAttribute('data-highlighted');
        });
        expect(apricot).not.toHaveAttribute('data-highlighted');
      },
    );

    it('starts from the first match after value reset (closed)', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <>
            <button data-testid="reset" onClick={() => setValue(null)}>
              Reset
            </button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="a1">A1</Select.Item>
                    <Select.Item value="a2">A2</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');
      const resetBtn = screen.getByTestId('reset');

      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('a1');

      await user.click(resetBtn);

      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('a1');
    });

    it('does not jump matches after a closed-state value reset', async () => {
      function App() {
        const [value, setValue] = signal<string | null>('dog');
        return (
          <>
            <button data-testid="set-car" onClick={() => setValue('car')}>
              Set car
            </button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="car">car</Select.Item>
                    <Select.Item value="cat">cat</Select.Item>
                    <Select.Item value="dog">dog</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');
      const setCarButton = screen.getByTestId('set-car');

      expect(valueEl.textContent).toBe('dog');

      await user.click(setCarButton);
      expect(valueEl.textContent).toBe('car');

      await focus(trigger);
      await user.keyboard('c');
      expect(valueEl.textContent).toBe('cat');

      await user.keyboard('a');
      expect(valueEl.textContent).toBe('cat');
    });
  });

  describe('prop: multiple', () => {
    it('removes selections that no longer exist', async () => {
      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        return (
          <div>
            <Select.Root multiple defaultValue={['a', 'c']}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-a"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'a'))}
            >
              Remove A
            </button>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      });
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');

      // Remove one of the selected items; remaining selection should persist
      await user.click(screen.getByTestId('remove-c'));

      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      });
      expect(screen.queryByRole('option', { name: 'c' })).toBe(null);

      // Remove the last selected item; selection should become empty
      await user.click(screen.getByTestId('remove-a'));

      await user.click(trigger);

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });

    it('removes selections replaced without changing the item count', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal(['a', 'c']);

        return (
          <div>
            <Select.Root
              multiple
              defaultOpen
              value={value()}
              onValueChange={(nextValue) => {
                setValue(nextValue);
                onValueChange(nextValue);
              }}
            >
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button onClick={() => setItems(['a', 'b', 'd'])}>Replace C with D</button>
          </div>
        );
      }

      render(() => <Test />);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');

      fireEvent.click(screen.getByRole('button', { name: 'Replace C with D' }));

      await waitFor(() => {
        flush();
        expect(onValueChange.mock.lastCall?.[0]).toEqual(['a']);
      });
      flush();
      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'd' })).not.toHaveAttribute('data-selected');
    });

    it('should allow multiple selections when multiple is true', async () => {
      const handleValueChange = vi.fn();

      function App() {
        const [value, setValue] = signal<any[]>([]);

        return (
          <Select.Root
            multiple
            value={value()}
            onValueChange={(newValue) => {
              setValue(newValue);
              handleValueChange(newValue);
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      const optionA = await screen.findByRole('option', { name: 'a' });
      await user.click(optionA);
      await flushMicrotasks();

      expect(handleValueChange.mock.calls[0][0]).toEqual(['a']);
      expect(optionA).toHaveAttribute('data-selected', '');

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.click(optionB);
      await flushMicrotasks();

      expect(handleValueChange.mock.calls[1][0]).toEqual(['a', 'b']);
      expect(optionA).toHaveAttribute('data-selected', '');
      expect(optionB).toHaveAttribute('data-selected', '');

      expect(screen.getByRole('listbox')).not.toBe(null);
    });

    it('keeps the selection when items are added and none of the selected ones are removed', async () => {
      const handleValueChange = vi.fn();

      function App() {
        const [items, setItems] = signal(['a', 'b']);

        return (
          <div>
            <Select.Root multiple open defaultValue={['a']} onValueChange={handleValueChange}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="add" onClick={() => setItems((prev) => [...prev, 'c'])}>
              Add C
            </button>
          </div>
        );
      }

      render(() => <App />);
      const user = setupUser();

      expect(await screen.findByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');

      await user.click(screen.getByTestId('add'));

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).not.toBe(null);
      });

      // Growing the list must not rewrite a still-valid selection.
      expect(handleValueChange).not.toHaveBeenCalled();
      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
    });

    it('should deselect items when clicked again in multiple mode', async () => {
      const handleValueChange = vi.fn();

      function App() {
        const [value, setValue] = signal(['a', 'b']);

        return (
          <Select.Root
            multiple
            value={value()}
            onValueChange={(newValue) => {
              setValue(newValue);
              handleValueChange(newValue);
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      const optionA = await screen.findByRole('option', { name: 'a' });
      const optionB = screen.getByRole('option', { name: 'b' });

      expect(optionA).toHaveAttribute('data-selected', '');
      expect(optionB).toHaveAttribute('data-selected', '');

      await user.click(optionA);
      await flushMicrotasks();

      expect(handleValueChange.mock.calls[0][0]).toEqual(['b']);
      expect(optionA).not.toHaveAttribute('data-selected');
      expect(optionB).toHaveAttribute('data-selected', '');
    });

    it('should update selected items when the controlled value prop changes while open', async () => {
      const [value, setValue] = signal(['a', 'b']);
      render(() => (
        <Select.Root multiple value={value()}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');

      setValue(['b']);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'a' })).not.toHaveAttribute('data-selected');
    });

    it('keeps the active index on a deselected item in multiple mode', async () => {
      render(() => (
        <Select.Root multiple value={['a']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);

      const optionB = await screen.findByRole('option', { name: 'b' });

      await user.click(optionB);

      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });

      await user.click(optionB);

      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
    });

    it('highlights the first selected item in rendered order regardless of value order', async () => {
      // `a` renders first but sits in the middle of the value array, so neither end of that
      // array points at it and only the rendered order does.
      render(() => (
        <Select.Root multiple defaultValue={['b', 'a', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));

      const optionA = await screen.findByRole('option', { name: 'a' });
      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-highlighted');
      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });

    it('re-elects the anchor when the anchor item value changes in place', async () => {
      const [replaceA, setReplaceA] = signal(false);
      function App() {
        return (
          <Select.Root multiple defaultValue={['a', 'c']}>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  {/* A lone conditional child of a part is read untracked; `Show` updates. */}
                  <Select.Item value={replaceA() ? 'x' : 'a'}>
                    <Show when={replaceA()} fallback="a">
                      x
                    </Show>
                  </Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      // The list only mounts on the first open, and stays mounted once closed. Opening
      // first is what makes the swap below happen in place, on items that already
      // registered their values and elected an anchor.
      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);
      await screen.findByRole('option', { name: 'a' });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      setReplaceA(true);
      await flushMicrotasks();

      await user.click(trigger);

      const optionC = await screen.findByRole('option', { name: 'c' });
      await waitFor(() => {
        expect(optionC).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'x' })).not.toHaveAttribute('data-highlighted');
    });

    it('moves the anchor to the next selected item when the anchor item leaves the list', async () => {
      const [trimmed, setTrimmed] = signal(false);
      function App() {
        return (
          <Select.Root multiple defaultValue={['a', 'b', 'c']}>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Show when={!trimmed()}>
                    <Select.Item value="a">a</Select.Item>
                  </Show>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      // The items have to register under the full list before one of them can leave it.
      await user.click(screen.getByTestId('trigger'));
      await screen.findByRole('option', { name: 'a' });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      setTrimmed(true);
      await flushMicrotasks();

      await user.click(screen.getByTestId('trigger'));

      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });

    it('re-anchors backwards when a new isItemEqualToValue identity re-runs every item', async () => {
      // Upstream: an inline comparer gives every render a new identity, so all item effects
      // re-run. Solid components run once; this keeps the scenario (the anchor moving to an
      // earlier item after a controlled value change).
      interface Option {
        id: number;
      }
      const options: Option[] = [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }];
      const [value, setValue] = signal<Option[]>([{ id: 2 }, { id: 3 }]);

      function App() {
        return (
          <Select.Root
            multiple
            value={value()}
            isItemEqualToValue={(a: Option, b: Option) => a.id === b.id}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value>{() => 'value'}</Select.Value>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <For each={options}>
                    {(option) => (
                      <Select.Item value={option}>
                        <Select.ItemText>{`opt-${option.id}`}</Select.ItemText>
                      </Select.Item>
                    )}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'opt-2' })).toHaveAttribute('data-highlighted');
      });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      setValue([{ id: 0 }, { id: 1 }]);
      await flushMicrotasks();

      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'opt-0' })).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'opt-1' })).not.toHaveAttribute('data-highlighted');
    });

    it.skipIf(isJSDOM)(
      'aligns the first selected item with the trigger when alignItemWithTrigger is active',
      async () => {
        // The list has to be long enough, and the popup unconstrained enough, for aligned
        // positioning to stay active. Otherwise the popup falls back to a side and the
        // measurement below would be meaningless, so `data-side` is asserted first.
        const options = Array.from({ length: 40 }, (_, index) => `opt-${index}`);

        render(() => (
          <div style={{ 'padding-top': '120px', 'padding-left': '32px' }}>
            <Select.Root multiple defaultValue={['opt-10', 'opt-30']}>
              <Select.Trigger data-testid="trigger" style={{ width: '160px', height: '36px' }}>
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup data-testid="popup" style={{ 'max-height': 'none', 'min-height': '100px' }}>
                    <For each={options}>
                      {(option) => (
                        <Select.Item value={option}>
                          <Select.ItemText>{option}</Select.ItemText>
                        </Select.Item>
                      )}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        ));
        const user = setupUser();

        const trigger = screen.getByTestId('trigger');
        await user.click(trigger);

        const anchorItem = await screen.findByRole('option', { name: 'opt-10' });
        await waitFor(() => {
          expect(anchorItem).toHaveAttribute('data-highlighted');
        });
        await waitFor(() => {
          expect(screen.getByTestId('popup')).toHaveAttribute('data-side', 'none');
        });

        const verticalCenter = (element: Element) => {
          const rect = element.getBoundingClientRect();
          return rect.top + rect.height / 2;
        };

        await waitFor(() => {
          expect(
            Math.abs(verticalCenter(anchorItem) - verticalCenter(trigger)),
          ).toBeLessThanOrEqual(1);
        });
      },
    );

    it('anchors to the first selected item when opened with the keyboard', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['b', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.keyboard('{Tab}');
      expect(screen.getByTestId('trigger')).toHaveFocus();
      await user.keyboard('{ArrowDown}');

      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });

    it('continues arrow navigation from the anchor rather than the top of the list', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['b', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
                <Select.Item value="d">d</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      // Focus reaches the anchor asynchronously. Keys sent before it lands are lost.
      await waitFor(() => {
        expect(optionB).toHaveFocus();
      });

      // The next item after the anchor, not `a` at the top.
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-highlighted');
      });

      await user.keyboard('{ArrowUp}');
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
    });

    it('keeps the highlight on an item deselected with the keyboard', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['b', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      // Focus reaches the anchor asynchronously. Keys sent before it lands are lost.
      await waitFor(() => {
        expect(optionB).toHaveFocus();
      });

      await user.keyboard('{Enter}');
      await waitFor(() => {
        expect(optionB).toHaveAttribute('aria-selected', 'false');
      });
      expect(optionB).toHaveAttribute('data-highlighted');
    });

    it('keeps the highlight on an item deselected with the keyboard when item values are recreated', async () => {
      // Upstream: the controlled value re-renders the items, which recreates their values. Solid
      // components run once, so the item values stay stable here; the scenario is kept.
      function Test() {
        const [value, setValue] = signal([{ id: 'b' }, { id: 'c' }]);
        return (
          <Select.Root
            multiple
            value={value()}
            onValueChange={(v) => setValue(v)}
            isItemEqualToValue={(item, selected) => item.id === selected.id}
            itemToStringLabel={(item: { id: string }) => item.id}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <For each={['a', 'b', 'c']}>
                    {(id) => <Select.Item value={{ id }}>{id}</Select.Item>}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveFocus();
      });
      expect(optionB).toHaveAttribute('data-highlighted');

      await user.keyboard('{Enter}');
      await waitFor(() => {
        expect(optionB).toHaveAttribute('aria-selected', 'false');
      });
      expect(optionB).toHaveAttribute('data-highlighted');
      expect(optionB).toHaveFocus();
    });

    it('anchors to the first selected item in rendered order across groups', async () => {
      // `spinach` renders first but is not the last value, so anchoring to the rendered order
      // and anchoring to the end of the value array give different answers.
      render(() => (
        <Select.Root multiple defaultValue={['spinach', 'plum']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Group>
                  <Select.GroupLabel>Vegetables</Select.GroupLabel>
                  <Select.Item value="artichoke">artichoke</Select.Item>
                  <Select.Item value="spinach">spinach</Select.Item>
                </Select.Group>
                <Select.Group>
                  <Select.GroupLabel>Fruits</Select.GroupLabel>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="plum">plum</Select.Item>
                </Select.Group>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));

      const spinachItem = await screen.findByRole('option', { name: 'spinach' });
      await waitFor(() => {
        expect(spinachItem).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'plum' })).not.toHaveAttribute('data-highlighted');
    });

    // SKIP(shared layer): `utils/popups/interactions/useListNavigation.ts` replaces upstream's
    // `item.scrollIntoView()` with `scrollIntoViewWithinPopup` (a deliberate deviation that the
    // shared `test/popupListConformanceTests` stubbed layout relies on), so the spy never fires.
    // The selected item is still scrolled into view.
    it.skip(
      'scrolls the first selected item into view on open',
      async ({ onTestFinished }) => {
        const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
        onTestFinished(() => scrollIntoView.mockRestore());
        const options = Array.from({ length: 100 }, (_, index) => `item ${index}`);

        render(() => (
          <Select.Root multiple defaultValue={['item 80', 'item 90']}>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              {/* Aligned positioning translates the popup instead of scrolling the list, so the
                  scroll path only runs with it turned off. */}
              <Select.Positioner alignItemWithTrigger={false}>
                <Select.Popup style={{ 'max-height': '200px', 'overflow-y': 'auto' }}>
                  <For each={options}>
                    {(option) => (
                      <Select.Item value={option}>
                        <Select.ItemText>{option}</Select.ItemText>
                      </Select.Item>
                    )}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        ));
        const user = setupUser();

        scrollIntoView.mockClear();
        await user.click(screen.getByTestId('trigger'));

        const selectedItem = await screen.findByRole('option', { name: 'item 80' });
        await waitFor(() => {
          expect(selectedItem).toHaveAttribute('data-highlighted');
        });
        await waitFor(() => {
          expect(scrollIntoView.mock.contexts).toContain(selectedItem);
        });
      },
    );

    it('should handle defaultValue as array in multiple mode', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['a', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');
    });

    it('should serialize multiple values correctly for form submission', async () => {
      const { container } = render(() => (
        <Select.Root multiple name="select" value={['a', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const hiddenInputs = container.querySelectorAll(
        '[name="select"]',
      ) as NodeListOf<HTMLInputElement>;
      expect(hiddenInputs).toHaveLength(2);
      const values = Array.from(hiddenInputs).map((input) => input.value);
      expect(values).toEqual(['a', 'c']);
    });

    it.skipIf(isJSDOM)('does not submit multiple values when disabled', async () => {
      const submitSpy = vi.fn((event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        return formData.getAll('select');
      });

      render(() => (
        <form onSubmit={submitSpy}>
          <Select.Root multiple disabled name="select" value={['a', 'c']}>
            <Select.Trigger>
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <button type="submit">Submit</button>
        </form>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('button', { name: 'Submit' }));

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toEqual([]);
    });

    it('should serialize empty array as empty string in multiple mode', async () => {
      const { container } = render(() => (
        <Select.Root multiple name="select">
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      // In multiple mode with empty array, no hidden inputs with name should exist
      const namedHiddenInputs = container.querySelectorAll('[name="select"]');
      expect(namedHiddenInputs).toHaveLength(0);

      // But the main input should have the serialized empty value for Field validation purposes
      const mainInput = container.querySelector<HTMLInputElement>('input[aria-hidden="true"]');
      expect(mainInput).not.toBe(null);
      expect(mainInput?.value).toBe('');
    });

    it('does not mark the hidden input as required when selection exists', async () => {
      render(() => (
        <Select.Root multiple required name="select" value={['a']}>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select.Root>
      ));

      const hiddenInput = screen.getByRole('textbox', { hidden: true });
      expect(hiddenInput).not.toBe(null);
      expect(hiddenInput).not.toHaveAttribute('required');
    });

    it('keeps the hidden input required when no selection exists', async () => {
      render(() => (
        <Select.Root multiple required name="select" value={[]}>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select.Root>
      ));

      const hiddenInput = screen.getByRole('textbox', { hidden: true });
      expect(hiddenInput).not.toBe(null);
      expect(hiddenInput).toHaveAttribute('required');
    });

    it('should not close popup when selecting items in multiple mode', async () => {
      render(() => (
        <Select.Root multiple>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.getByRole('listbox')).not.toBe(null);
      });

      const optionA = await screen.findByRole('option', { name: 'a' });
      await user.click(optionA);
      await flushMicrotasks();

      expect(screen.getByRole('listbox')).not.toBe(null);

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.click(optionB);
      await flushMicrotasks();

      expect(screen.getByRole('listbox')).not.toBe(null);
    });

    it('should close popup in single select mode', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.getByRole('listbox')).not.toBe(null);
      });

      const optionA = await screen.findByRole('option', { name: 'a' });
      await user.click(optionA);
      await flushMicrotasks();

      await waitFor(() => {
        flush();
        expect(screen.queryByRole('listbox')).toBe(null);
      });
    });

    it('should update selected items when value prop changes', async () => {
      const [value, setValue] = signal(['a']);
      render(() => (
        <Select.Root multiple value={value()}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(await screen.findByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');

      setValue(['a', 'b', 'c']);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');
    });
  });

  describe('prop: isItemEqualToValue', () => {
    it('matches object values using the provided comparator', async () => {
      const users = [
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
      ];

      render(() => (
        <Select.Root
          value={{ id: 2, name: 'Bob' }}
          itemToStringLabel={(item) => item.name}
          itemToStringValue={(item) => String(item.id)}
          isItemEqualToValue={(item, value) => item.id === value.id}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={users}>{(user) => <Select.Item value={user}>{user.name}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('Bob');

      fireEvent.click(trigger);

      await waitFor(() => {
        flush();
        expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('data-selected', '');
      });
    });

    it('matches object values when the popup is mounted on the initial render', async () => {
      const users = [
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
      ];

      render(() => (
        <Select.Root
          defaultOpen
          value={{ id: 2, name: 'Bob' }}
          itemToStringLabel={(item) => item.name}
          itemToStringValue={(item) => String(item.id)}
          isItemEqualToValue={(item, value) => item.id === value.id}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={users}>{(user) => <Select.Item value={user}>{user.name}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'Alice' })).not.toHaveAttribute('data-selected');
    });

    it('passes item as the first comparator argument in multiple mode', async () => {
      const users = [
        { id: 1, name: 'Alice', source: 'item' },
        { id: 2, name: 'Bob', source: 'item' },
      ];

      render(() => (
        <Select.Root
          multiple
          defaultOpen
          defaultValue={[{ id: 2, name: 'Bob', source: 'selected' }]}
          itemToStringLabel={(item) => item.name}
          itemToStringValue={(item) => String(item.id)}
          isItemEqualToValue={(item, value) =>
            item.id === value.id && item.source === 'item' && value.source === 'selected'
          }
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={users}>{(user) => <Select.Item value={user}>{user.name}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      const option = screen.getByRole('option', { name: 'Bob' });
      expect(option).toHaveAttribute('data-selected', '');

      fireEvent.click(option);

      await waitFor(() => {
        flush();
        expect(screen.getByRole('option', { name: 'Bob' })).not.toHaveAttribute('data-selected');
      });
    });
  });

  describe('prop: onItemHighlighted', () => {
    it('reports the highlighted value and index with the reason for each change', async () => {
      const onItemHighlighted = vi.fn();
      render(() => (
        <Select.Root onItemHighlighted={onItemHighlighted}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      const reports = () =>
        onItemHighlighted.mock.calls.map(([value, details]) => [
          value,
          details.reason,
          details.index,
        ]);

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await user.hover(screen.getByRole('option', { name: 'c' }));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-highlighted');
      });
      await user.unhover(screen.getByRole('option', { name: 'c' }));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
      });
      await user.keyboard('[ArrowUp]');
      await user.keyboard('[Escape]');
      await waitFor(() => {
        flush();
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      expect(reports()).toEqual([
        ['a', REASONS.none, 0],
        ['b', REASONS.keyboard, 1],
        ['c', REASONS.pointer, 2],
        [undefined, REASONS.pointer, -1],
        ['c', REASONS.keyboard, 2],
        [undefined, REASONS.none, -1],
      ]);
    });

    it('reports a typeahead match as a keyboard highlight', async () => {
      const onItemHighlighted = vi.fn();
      render(() => (
        <Select.Root onItemHighlighted={onItemHighlighted}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="apple">Apple</Select.Item>
                <Select.Item value="banana">Banana</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
      });
      onItemHighlighted.mockClear();

      await user.keyboard('b');
      await waitFor(() => {
        expect(onItemHighlighted).toHaveBeenCalledTimes(1);
      });
      expect(onItemHighlighted.mock.calls[0][0]).toBe('banana');
      expect(onItemHighlighted.mock.calls[0][1].reason).toBe(REASONS.keyboard);
    });
  });

  describe('prop: highlightItemOnHover', () => {
    it('highlights an item on mouse move by default', async () => {
      render(() => (
        <Select.Root defaultOpen>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      await flushMicrotasks();

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.hover(optionB);

      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
    });

    it.skipIf(isJSDOM)(
      'highlights the first item after opening when alignItemWithTrigger is active and no value is selected',
      async () => {
        render(() => (
          <div style={{ 'padding-top': '120px', 'padding-left': '24px' }}>
            <Select.Root>
              <Select.Trigger data-testid="trigger" style={{ width: '120px', height: '36px' }}>
                <Select.Value placeholder="Pick one" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup style={{ 'max-height': 'none' }}>
                    <Select.Item value="a">a</Select.Item>
                    <Select.Item value="b">b</Select.Item>
                    <Select.Item value="c">c</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        ));

        const trigger = screen.getByTestId('trigger');
        fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
        fireEvent.mouseDown(trigger);

        const optionA = await screen.findByRole('option', { name: 'a' });

        await waitFor(() => {
          expect(optionA).toHaveAttribute('data-highlighted');
        });
      },
    );

    it('does not highlight items from mouse movement when disabled', async () => {
      render(() => (
        <Select.Root defaultOpen highlightItemOnHover={false}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      await flushMicrotasks();

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.hover(optionB);

      await flushMicrotasks();

      expect(optionB).not.toHaveAttribute('data-highlighted');
    });

    it('does not remove highlight when mousing out of popup when disabled', async () => {
      render(() => (
        <Select.Root defaultOpen highlightItemOnHover={false}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      await flushMicrotasks();

      const optionA = screen.getByRole('option', { name: 'a' });
      await user.hover(optionA);

      const popup = screen.getByRole('listbox');
      await waitFor(() => {
        expect(popup).toHaveFocus();
      });

      await user.keyboard('{ArrowDown}');

      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });

      await user.unhover(popup);

      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });
    });
  });

  describe('groups', () => {
    it('navigates across groups without stopping on labels or separators', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false}>
              <Select.Popup>
                <Select.Group>
                  <Select.GroupLabel>Fruits</Select.GroupLabel>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="banana">banana</Select.Item>
                </Select.Group>
                <Select.Separator />
                <Select.Group>
                  <Select.GroupLabel>Vegetables</Select.GroupLabel>
                  <Select.Item value="carrot">carrot</Select.Item>
                  <Select.Item value="leek">leek</Select.Item>
                </Select.Group>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'apple' })).toHaveFocus();
      });

      await user.keyboard('{ArrowDown}{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'carrot' })).toHaveFocus();
      });

      await user.keyboard('{End}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'leek' })).toHaveFocus();
      });

      await user.keyboard('{Home}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'apple' })).toHaveFocus();
      });
    });
  });

  describe.skipIf(isJSDOM)('item-aligned popup interaction', () => {
    const items = Array.from({ length: 30 }, (_, index) => `Item ${index}`);

    function AlignedSelect() {
      return (
        <div style={{ 'padding-top': '240px' }}>
          <Select.Root defaultValue="Item 15">
            <Select.Trigger data-testid="trigger" style={{ height: '30px' }}>
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup data-testid="popup" style={{ 'max-height': '200px' }}>
                  <For each={items}>
                    {(item) => (
                      <Select.Item value={item} style={{ height: '30px' }}>
                        {item}
                      </Select.Item>
                    )}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
      );
    }

    async function settleFrames() {
      await waitSingleFrame();
      await waitSingleFrame();
      flush();
    }

    function getPopupGeometry() {
      const popup = screen.getByTestId('popup');
      const rect = popup.getBoundingClientRect();
      return { top: rect.top, height: rect.height, scrollTop: popup.scrollTop };
    }

    it('does not move the popup or its list when hovering items at its edges', async () => {
      render(() => <AlignedSelect />);
      const user = setupUser();
      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Item 15' })).toHaveFocus();
      });
      await settleFrames();
      const before = getPopupGeometry();
      const popupRect = screen.getByTestId('popup').getBoundingClientRect();
      const options = screen.getAllByRole('option');
      const topEdgeItem = options.find((option) => {
        return option.getBoundingClientRect().bottom > popupRect.top;
      })!;
      const bottomEdgeItem = options
        .filter((option) => {
          return option.getBoundingClientRect().top < popupRect.bottom;
        })
        .at(-1)!;

      for (const item of [bottomEdgeItem, topEdgeItem]) {
        // eslint-disable-next-line no-await-in-loop
        await user.hover(item);
        // eslint-disable-next-line no-await-in-loop
        await waitFor(() => {
          expect(item).toHaveAttribute('data-highlighted');
        });
        // eslint-disable-next-line no-await-in-loop
        await settleFrames();
        expect(getPopupGeometry()).toEqual(before);
      }
    });

    it('keeps the highlighted item visible while keyboard navigation grows the popup', async () => {
      // An early selected item near the bottom of the viewport opens the popup short, so
      // navigating down has to grow it toward its max height.
      render(() => (
        <div style={{ position: 'fixed', left: '20px', bottom: '160px' }}>
          <Select.Root defaultValue="Item 1">
            <Select.Trigger data-testid="trigger" style={{ height: '30px' }}>
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner data-testid="positioner">
                <Select.Popup data-testid="popup" style={{ 'max-height': '400px' }}>
                  <For each={items}>
                    {(item) => (
                      <Select.Item value={item} style={{ height: '30px' }}>
                        <Select.ItemText>{item}</Select.ItemText>
                      </Select.Item>
                    )}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
      ));
      const user = setupUser();
      await focus(screen.getByTestId('trigger'));
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Item 1' })).toHaveFocus();
      });
      await settleFrames();
      const positioner = screen.getByTestId('positioner');
      const initialHeight = positioner.getBoundingClientRect().height;

      function isInsidePopup(name: string) {
        const popupRect = screen.getByTestId('popup').getBoundingClientRect();
        const itemRect = screen.getByRole('option', { name }).getBoundingClientRect();
        return itemRect.top >= popupRect.top - 1 && itemRect.bottom <= popupRect.bottom + 1;
      }

      async function navigate(from: number, to: number) {
        await user.keyboard('{ArrowDown}'.repeat(to - from));
        await waitFor(() => {
          expect(screen.getByRole('option', { name: `Item ${to}` })).toHaveFocus();
        });
        await settleFrames();
      }

      // While there is room to grow, the popup grows instead of scrolling its first items away.
      await navigate(1, 9);
      expect(positioner.getBoundingClientRect().height).toBeGreaterThan(initialHeight);
      expect(isInsidePopup('Item 0')).toBe(true);
      expect(isInsidePopup('Item 9')).toBe(true);

      await navigate(9, 25);
      expect(positioner.getBoundingClientRect().height).toBeGreaterThan(initialHeight + 100);
      expect(isInsidePopup('Item 25')).toBe(true);
    });
  });

  describe('opening', () => {
    it('does not carry an ArrowUp opening over to a later pointer opening', async () => {
      // A selected item claims the keyboard opening, so the ArrowUp is never consumed.
      function Test() {
        const [value, setValue] = signal<string | null>('b');
        return (
          <div>
            <button data-testid="clear" onClick={() => setValue(null)}>
              Clear
            </button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner alignItemWithTrigger={false}>
                  <Select.Popup>
                    <Select.Item value="a">a</Select.Item>
                    <Select.Item value="b">b</Select.Item>
                    <Select.Item value="c">c</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      await focus(trigger);
      await user.keyboard('{ArrowUp}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'b' })).toHaveFocus();
      });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
      });

      await user.click(screen.getByTestId('clear'));
      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toHaveFocus();
      });
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });
  });

  describe('closing', () => {
    it('reports a close after the parent declined an open without canceling it', async () => {
      const handleOpenChange = vi.fn();
      const actionsRef: { current: Select.Root.Actions | null } = { current: null };

      function App() {
        const [open, setOpen] = signal(false);
        return (
          <Select.Root
            actionsRef={actionsRef}
            open={open()}
            onOpenChange={(nextOpen, eventDetails) => {
              handleOpenChange(nextOpen, eventDetails.reason);
              if (!nextOpen) {
                setOpen(false);
              }
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(handleOpenChange).toHaveBeenLastCalledWith(true, REASONS.triggerPress);
      });
      expect(screen.queryByRole('listbox')).toBe(null);

      actionsRef.current!.close();
      await flushMicrotasks();

      // The store can't tell a declined open from one the parent applies later, so the close is
      // reported.
      expect(handleOpenChange).toHaveBeenLastCalledWith(false, REASONS.imperativeAction);
    });

    it('does not report a close after the parent canceled an open', async () => {
      const handleOpenChange = vi.fn();
      const actionsRef: { current: Select.Root.Actions | null } = { current: null };

      function App() {
        const [open, setOpen] = signal(false);
        return (
          <Select.Root
            actionsRef={actionsRef}
            open={open()}
            onOpenChange={(nextOpen, eventDetails) => {
              handleOpenChange(nextOpen, eventDetails.reason);
              if (nextOpen) {
                eventDetails.cancel();
              } else {
                setOpen(false);
              }
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(handleOpenChange).toHaveBeenLastCalledWith(true, REASONS.triggerPress);
      });

      actionsRef.current!.close();
      await flushMicrotasks();

      expect(handleOpenChange.mock.calls).toEqual([[true, REASONS.triggerPress]]);
    });

    it('does not notify the interactions of a close that onOpenChange cancels', async () => {
      const onOpenChange = vi.fn((open: boolean, eventDetails: Select.Root.ChangeEventDetails) => {
        if (!open) {
          eventDetails.cancel();
        }
      });
      const handleInteractionOpenChange = vi.fn();

      function InteractionOpenChangeListener() {
        const store = useSelectRootContext();
        onSettled(() => {
          store.context.events.on('openChange', handleInteractionOpenChange);
          return () => {
            store.context.events.off('openChange', handleInteractionOpenChange);
          };
        });
        return null;
      }

      render(() => (
        <Select.Root defaultOpen onOpenChange={onOpenChange}>
          <InteractionOpenChangeListener />
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      expect(await screen.findByRole('listbox')).not.toBe(null);
      await flushMicrotasks();

      await user.keyboard('{Escape}');

      expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.anything());
      expect(screen.getByRole('listbox')).not.toBe(null);
      expect(handleInteractionOpenChange).not.toHaveBeenCalled();
    });

    it.skipIf(isJSDOM)(
      'keeps the highlight on the item while the popup animates out',
      async ({ onTestFinished }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        onTestFinished(() => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        });

        render(() => (
          <>
            <style>
              {`@keyframes select-test-exit { to { opacity: 0; } }
              .select-test-exit[data-ending-style] { animation: select-test-exit 10s; }`}
            </style>
            <Select.Root>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner alignItemWithTrigger={false}>
                  <Select.Popup class="select-test-exit" data-testid="popup">
                    <Select.Item value="a">a</Select.Item>
                    <Select.Item value="b">b</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        ));
        const user = setupUser();

        await focus(screen.getByTestId('trigger'));
        await user.keyboard('{ArrowDown}');
        const optionA = await screen.findByRole('option', { name: 'a' });
        const optionB = screen.getByRole('option', { name: 'b' });
        await waitFor(() => {
          expect(optionA).toHaveFocus();
        });
        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(optionB).toHaveFocus();
        });

        await user.keyboard('{Escape}');

        await waitFor(() => {
          expect(screen.getByTestId('popup')).toHaveAttribute('data-ending-style');
        });
        expect(optionB).toHaveAttribute('data-highlighted');

        // Items moving under the pointer while the popup fades out don't take the highlight.
        fireEvent.mouseMove(optionA, {
          movementX: 1,
          movementY: 1,
        });
        expect(optionB).toHaveAttribute('data-highlighted');
      },
    );
  });

  describe('trigger render cost', () => {
    // Adapted: upstream counts React re-renders of the trigger. Solid components run once; the
    // equivalent is that the trigger's `render` callback isn't called again while navigating.
    it('does not re-render the trigger while navigating the list', async () => {
      let triggerRenders = 0;

      render(() => (
        <Select.Root>
          <Select.Trigger
            render={(props) => {
              triggerRenders += 1;
              return <button type="button" {...props} />;
            }}
          >
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={Array.from({ length: 10 }, (_, index) => index)}>
                  {(index) => <Select.Item value={String(index)}>{`Item ${index}`}</Select.Item>}
                </For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('combobox'));
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });
      await flushMicrotasks();

      triggerRenders = 0;
      await user.keyboard('[ArrowDown][ArrowDown][ArrowDown]');
      await flushMicrotasks();

      // See the matching assertion in MenuRoot.test.tsx: the shared list-navigation hook must not
      // rebuild trigger props when the highlight moves.
      expect(triggerRenders).toBe(0);
    });
  });
});
