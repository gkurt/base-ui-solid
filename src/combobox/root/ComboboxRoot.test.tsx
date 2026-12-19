// Port of packages/react/src/combobox/root/ComboboxRoot.test.tsx (lines 1-4059: from the start up
// to and including `selection behavior`; the rest lives in ComboboxRoot.part2/3/4.test.tsx).
// Dropped:
// - `popupConformanceTests` / `popupDismissConformanceTests` / `popupListConformanceTests`
//   (shared conformance suites are not ported).
// - `server-side rendering` (renderToString / hydration).
// - `skipIf(isJSDOM)` browser-only cases (they need real layout, scrolling or CSS animations).
// - 'keeps the opt-out when a controlled close is applied in a transition': `React.startTransition`
//   has no Solid counterpart.
// - 'does not dismiss when pressing portalled content inside the popup but outside the list' and
//   'does not navigate the list with arrow keys from portalled controls inside the popup': they
//   rely on React synthetic events propagating through `ReactDOM.createPortal`; a Solid `<Portal>`
//   has no such tree propagation.
// Adapted: `setProps` becomes signals read through getters, `act(fn)` becomes `fn(); flush()`,
// `useIsoLayoutEffect` becomes `onSettled` / `createEffect`, and `key`ed `.map` lists become
// `<For>`.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEffect, For, onSettled, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from '../../../test/utils';
import { signal } from '../../base-utils/signal';
import { Combobox, ComboboxSeparatorDataAttributes } from '..';
import { Popover } from '../../popover';
import { REASONS } from '../../internals/reasons';
import { useComboboxRootContext } from './ComboboxRootContext';
import { act, flushMicrotasks, setupUser } from '../testUtils';

function ItemsList(props: { testId?: string }) {
  return (
    <Combobox.List data-testid={props.testId}>
      {(item: string) => <Combobox.Item value={item}>{item}</Combobox.Item>}
    </Combobox.List>
  );
}

function AsyncItemsCombobox() {
  const [items, setItems] = signal(['Apple', 'Banana', 'Cherry']);
  const [selectedValue, setSelectedValue] = signal<string | null>(null);

  return (
    <Combobox.Root
      items={items()}
      onValueChange={(value: string | null) => {
        setSelectedValue(value);
      }}
      onOpenChangeComplete={(open) => {
        if (!open && selectedValue()) {
          setItems([selectedValue()!]);
        }
      }}
    >
      <Combobox.Input data-testid="input" />
      <Combobox.Portal>
        <Combobox.Positioner>
          <Combobox.Popup>
            <ItemsList />
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function SelectedIndexProbe() {
  const store = useComboboxRootContext();
  const selectedIndex = store.useState('selectedIndex');

  return (
    <div data-testid="selected-index">
      {selectedIndex() === null ? 'null' : `${selectedIndex()}`}
    </div>
  );
}

function getHiddenControl() {
  // Outside of forms it's `type="hidden"`, which has no role.
  return document.querySelector<HTMLInputElement>('input[aria-hidden="true"]')!;
}

function ActiveIndexProbe() {
  const store = useComboboxRootContext();
  const activeIndex = store.useState('activeIndex');

  return (
    <div data-testid="active-index">{activeIndex() === null ? 'null' : `${activeIndex()}`}</div>
  );
}

function ClearActiveIndexButton() {
  const store = useComboboxRootContext();

  return (
    <button type="button" onClick={() => store.context.setIndices({ activeIndex: null })}>
      Clear highlight
    </button>
  );
}

function MultiplePopupCombobox(props: {
  items?: readonly string[];
  defaultValue?: string[];
  onItemHighlighted?: Combobox.Root.Props<string, true>['onItemHighlighted'];
}) {
  return (
    <Combobox.Root
      items={props.items ?? ['apple', 'banana', 'cherry']}
      multiple
      defaultValue={props.defaultValue ?? ['apple', 'banana']}
      onItemHighlighted={props.onItemHighlighted}
    >
      <Combobox.Trigger data-testid="trigger">Open</Combobox.Trigger>
      <ActiveIndexProbe />
      <Combobox.Portal>
        <Combobox.Positioner>
          <Combobox.Popup>
            <Combobox.Input data-testid="input" />
            <ItemsList />
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function isElementOrAncestorInert(element: HTMLElement) {
  let current: HTMLElement | null = element;
  while (current) {
    if (
      current.getAttribute('aria-hidden') === 'true' ||
      current.hasAttribute('inert') ||
      current.hasAttribute('data-base-ui-inert')
    ) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

// Silences unused-helper lint for helpers kept for parity with upstream's file header.
void AsyncItemsCombobox;
void SelectedIndexProbe;
void getHiddenControl;
void ClearActiveIndexButton;
void MultiplePopupCombobox;
void isElementOrAncestorInert;

describe('<Combobox.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('closing before the popup attaches', () => {
    it('unmounts the popup when a layout effect closes it on mount', async () => {
      const onOpenChangeComplete = vi.fn();

      function App() {
        const [open, setOpen] = signal(true);
        onSettled(() => {
          setOpen(false);
        });
        return (
          <Combobox.Root
            open={open()}
            onOpenChange={(next) => setOpen(next)}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <Combobox.Input />
            <Combobox.Trigger data-testid="trigger">Open</Combobox.Trigger>
            <Combobox.Portal>
              <Combobox.Positioner>
                <Combobox.Popup>
                  <Combobox.List>
                    <Combobox.Item value="apple">Apple</Combobox.Item>
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>
        );
      }

      render(() => <App />);

      await waitFor(() => {
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });
      expect(screen.queryByRole('listbox', { hidden: true })).toBe(null);
    });

    it('finishes closing when a layout effect closes it right after a press opens it', async () => {
      const onOpenChangeComplete = vi.fn();

      function App() {
        const [open, setOpen] = signal(false);
        createEffect(open, (isOpen) => {
          if (isOpen) {
            setOpen(false);
          }
        });
        return (
          <Combobox.Root
            open={open()}
            onOpenChange={(next) => setOpen(next)}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <Combobox.Input />
            <Combobox.Trigger data-testid="trigger">Open</Combobox.Trigger>
            <Combobox.Portal>
              <Combobox.Positioner>
                <Combobox.Popup>
                  <Combobox.List>
                    <Combobox.Item value="apple">Apple</Combobox.Item>
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>
        );
      }

      const user = setupUser();
      render(() => <App />);
      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
      });
      // The press mounts the list while closed so its items can register; it isn't left closing.
      expect(screen.getByRole('listbox', { hidden: true })).not.toHaveAttribute(
        'data-ending-style',
      );
    });
  });

  it('exposes the orientation attribute rendered by Separator', async () => {
    render(() => <Combobox.Separator orientation="vertical" />);

    const separator = screen.getByRole('presentation');
    expect(separator).toHaveAttribute(ComboboxSeparatorDataAttributes.orientation, 'vertical');
  });

  describe('IME composition', () => {
    // Browsers report keyCode 229 for every keydown an IME handles, including the committing Enter.
    it('does not select the highlighted item with an Enter that commits IME text', async () => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Combobox.Root items={['a', 'b', 'c']} onValueChange={onValueChange}>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <ItemsList />
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      const input = screen.getByTestId('input');
      await act(() => input.focus());
      await user.keyboard('{ArrowDown}');
      const optionA = await screen.findByRole('option', { name: 'a' });
      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });

      fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, which: 229 });
      await flushMicrotasks();

      expect(onValueChange).not.toHaveBeenCalled();
      expect(input).toHaveAttribute('aria-expanded', 'true');
      expect(optionA).toHaveAttribute('data-highlighted');
    });

    it('does not move the highlight with arrow keys that pick an IME candidate', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root items={['a', 'b', 'c']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <ItemsList />
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      const input = screen.getByTestId('input');
      await act(() => input.focus());
      await user.keyboard('{ArrowDown}');
      const optionA = await screen.findByRole('option', { name: 'a' });
      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });

      // Chrome reports keys handled by an active IME composition with keyCode 229.
      fireEvent.keyDown(input, { key: 'ArrowDown', keyCode: 229, which: 229 });
      await flushMicrotasks();

      expect(optionA).toHaveAttribute('data-highlighted');
    });
  });

  it('calls onOpenChangeComplete after the closed popup resets the input', async () => {
    const calls: string[] = [];
    const user = setupUser();
    render(() => (
      <Combobox.Root
        onInputValueChange={(value) => calls.push(`inputValueChange:${value}`)}
        onOpenChangeComplete={(open) => calls.push(`openChangeComplete:${open}`)}
      >
        <Combobox.Input data-testid="input" />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Item value="apple">apple</Combobox.Item>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    await user.type(screen.getByTestId('input'), 'ap');
    await waitFor(() => expect(calls).toContain('openChangeComplete:true'));
    calls.length = 0;

    await user.click(document.body);
    await waitFor(() => expect(calls).toContain('openChangeComplete:false'));
    expect(calls).toEqual(['inputValueChange:', 'openChangeComplete:false']);
  });

  describe('manual unmount lifecycle', () => {
    type PopupProps = Pick<
      Combobox.Root.Props<string>,
      'open' | 'defaultOpen' | 'onOpenChange' | 'onOpenChangeComplete' | 'actionsRef'
    >;

    function Popup(props: PopupProps) {
      const [open, setOpen] = signal(props.defaultOpen ?? false);
      return (
        <Combobox.Root
          defaultOpen={props.defaultOpen}
          actionsRef={props.actionsRef}
          onOpenChangeComplete={props.onOpenChangeComplete}
          open={props.open ?? open()}
          onOpenChange={(nextOpen, details) => {
            props.onOpenChange?.(nextOpen, details);
            if (!details.isCanceled) {
              setOpen(nextOpen);
            }
          }}
        >
          <Combobox.Input />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item value="apple">Apple</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      );
    }

    function createActionsRef() {
      return { current: null } as { current: Combobox.Root.Actions | null };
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
      const [open, setOpenProp] = signal<boolean | undefined>(undefined);
      const user = setupUser();
      render(() => (
        <Popup
          defaultOpen
          open={open()}
          actionsRef={actionsRef}
          onOpenChangeComplete={onOpenChangeComplete}
          onOpenChange={(nextOpen, details) => {
            if (!nextOpen) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      await user.click(screen.getByRole('option'));
      expect(screen.queryByRole('listbox')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      actionsRef.current!.unmount();
      flush();
      expect(screen.queryByRole('listbox')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([o]) => !o)).toHaveLength(1);

      await act(() => setOpenProp(true));
      await screen.findByRole('listbox');
      await act(() => setOpenProp(false));
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
      expect(onOpenChangeComplete.mock.calls.filter(([o]) => !o)).toHaveLength(2);
    });

    it('clears the opt-out when a controlled reopen interrupts a pending unmount', async () => {
      const onOpenChangeComplete = vi.fn();
      const [open, setOpenProp] = signal<boolean | undefined>(undefined);
      const user = setupUser();
      render(() => (
        <Popup
          defaultOpen
          open={open()}
          onOpenChangeComplete={onOpenChangeComplete}
          onOpenChange={(nextOpen, details) => {
            if (!nextOpen) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      await user.click(screen.getByRole('option'));
      expect(screen.queryByRole('listbox')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      await act(() => setOpenProp(true));
      await act(() => setOpenProp(false));
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
      expect(onOpenChangeComplete.mock.calls.filter(([o]) => !o)).toHaveLength(1);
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

  it('does not focus input when closing via trigger click (input inside popup)', async () => {
    const user = setupUser();
    render(() => (
      <Combobox.Root items={['One', 'Two', 'Three']}>
        <Combobox.Trigger data-testid="trigger">
          <Combobox.Value />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup aria-label="Demo">
              <Combobox.Input data-testid="input" aria-label="combobox-input" />
              <ItemsList />
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    await user.click(trigger);

    expect(await screen.findByRole('listbox')).not.toBe(null);

    const input = await screen.findByRole('combobox', { name: 'combobox-input' });
    await waitFor(() => expect(input).toHaveFocus());

    await user.click(trigger);
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  // @@PART2@@
});

// Unused imports kept for later sections.
void For;
void Show;
void Popover;
export type { JSX };
