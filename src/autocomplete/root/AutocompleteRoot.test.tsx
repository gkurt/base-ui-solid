// Port of packages/react/src/autocomplete/root/AutocompleteRoot.test.tsx (lines 1-1017: from the
// start up to and including `highlight when items change`). The later lines live in
// AutocompleteRoot.part2/part3.test.tsx.
// Dropped:
// - 'keeps the opt-out when a controlled close is applied in a transition': `React.startTransition`
//   has no Solid counterpart.
// Adapted: `setProps` becomes signals read through getters, React state becomes signals,
// `act(fn)` becomes `fn(); flush()` or the `act` helper, `React.createRef` becomes a
// `{ current }` object, `key`ed `.map` lists become function children, and `autoComplete` on the
// input becomes `autocomplete`. `input inside popup composition` keeps upstream's jsdom branch
// (`keepMounted={false}`).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flush } from 'solid-js';
import { fireEvent, render, screen, waitFor } from '../../../test/utils';
import { signal } from '../../base-utils/signal';
import { Autocomplete, AutocompleteSeparatorDataAttributes } from '..';
import { Field } from '../../field';
import { REASONS } from '../../internals/reasons';
import { act, flushMicrotasks, focus, setupUser } from '../../combobox/testUtils';

function StringList(props: { label?: (item: string) => string }) {
  return (
    <Autocomplete.List>
      {(item: string) => (
        <Autocomplete.Item value={item}>{props.label?.(item) ?? item}</Autocomplete.Item>
      )}
    </Autocomplete.List>
  );
}

describe('<Autocomplete.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('exposes the orientation attribute rendered by Separator', async () => {
    render(() => <Autocomplete.Separator orientation="vertical" />);

    const separator = screen.getByRole('presentation');
    expect(separator).toHaveAttribute(AutocompleteSeparatorDataAttributes.orientation, 'vertical');
  });

  describe('manual unmount lifecycle', () => {
    type PopupProps = Pick<
      Autocomplete.Root.Props<string>,
      'open' | 'defaultOpen' | 'onOpenChange' | 'onOpenChangeComplete' | 'actionsRef'
    >;

    function Popup(props: PopupProps) {
      const [open, setOpen] = signal(props.defaultOpen ?? false);
      return (
        <Autocomplete.Root
          defaultOpen={props.defaultOpen}
          actionsRef={props.actionsRef}
          onOpenChangeComplete={props.onOpenChangeComplete}
          openOnInputClick
          open={props.open ?? open()}
          onOpenChange={(nextOpen, details) => {
            props.onOpenChange?.(nextOpen, details);
            if (!details.isCanceled) {
              setOpen(nextOpen);
            }
          }}
        >
          <Autocomplete.Input />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  <Autocomplete.Item value="apple">Apple</Autocomplete.Item>
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      );
    }

    function createActionsRef() {
      return { current: null } as { current: Autocomplete.Root.Actions | null };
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

    it('does not call `onOpenChange` when the `close` action is called while closed', async () => {
      const actionsRef = createActionsRef();
      const onOpenChange = vi.fn();
      render(() => <Popup actionsRef={actionsRef} onOpenChange={onOpenChange} />);

      actionsRef.current!.close();
      flush();
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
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

  describe('keyboard interactions', () => {
    // Browsers report keyCode 229 for every keydown an IME handles, including the committing Enter.
    it('does not fill the input with the highlighted item on an Enter that commits IME text', async () => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['apple', 'banana']} onValueChange={onValueChange}>
          <Autocomplete.Input data-testid="input" />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <StringList />
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));
      const input = screen.getByTestId('input');
      await focus(input);
      await user.keyboard('{ArrowDown}{ArrowDown}');
      const apple = screen.getByRole('option', { name: 'apple' });
      await waitFor(() => {
        expect(apple).toHaveAttribute('data-highlighted');
      });

      fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, which: 229 });
      await flushMicrotasks();

      expect(input).toHaveValue('');
      expect(onValueChange).not.toHaveBeenCalled();
      expect(input).toHaveAttribute('aria-expanded', 'true');
    });

    it('closes popup on Tab after selecting with Enter and typing again', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['alpha', 'alpine', 'beta']} autoHighlight>
          <Autocomplete.Input />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <StringList />
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
          <button />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.click(input);
      await user.type(input, 'al');

      const firstOption = await screen.findByRole('option', { name: 'alpha' });
      expect(firstOption).toHaveAttribute('data-highlighted');

      await user.keyboard('{Enter}');
      expect(input.value).toBe('alpha');

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      await user.clear(input);
      await user.type(input, 'a');

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });

      await user.tab();

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
    });

    it('fills the input with the highlighted item on Space while the input is empty', async () => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['alpha', 'beta']} onValueChange={onValueChange}>
          <Autocomplete.Input />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <StringList />
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(input);
      await user.keyboard('{ArrowDown}');
      const alpha = await screen.findByRole('option', { name: 'alpha' });
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(alpha).toHaveAttribute('data-highlighted');
      });
      expect(input.value).toBe('');

      await user.keyboard(' ');

      expect(input.value).toBe('alpha');
      expect(onValueChange.mock.lastCall?.[0]).toBe('alpha');
    });
  });

  describe('input inside popup composition', () => {
    function PopupInputAutocomplete(props: { onValueChange?: (value: string) => void; autoHighlight?: boolean }) {
      return (
        <Autocomplete.Root
          items={['alpha', 'alpine', 'beta']}
          autoHighlight={props.autoHighlight}
          onValueChange={props.onValueChange}
        >
          <Autocomplete.Trigger data-testid="trigger">
            <Autocomplete.Value />
          </Autocomplete.Trigger>
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup aria-label="Commands">
                <Autocomplete.Input data-testid="input" />
                <StringList />
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      );
    }

    it('commits a keyboard selection, restores trigger focus, and preserves it on reopen', async () => {
      const user = setupUser();
      render(() => <PopupInputAutocomplete autoHighlight />);

      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);

      const input = await screen.findByTestId('input');
      await waitFor(() => expect(input).toHaveFocus());
      await user.type(input, 'al');

      const alpha = screen.getByRole('option', { name: 'alpha' });
      await waitFor(() => expect(alpha).toHaveAttribute('data-highlighted'));
      await user.keyboard('{Enter}');

      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
      expect(trigger).toHaveFocus();
      expect(trigger).toHaveTextContent('alpha');

      await user.click(trigger);

      expect(await screen.findByTestId('input')).toHaveValue('alpha');
      expect(await screen.findByRole('option', { name: 'alpha' })).not.toBe(null);

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    });

    it('preserves the typed value when the popup is dismissed with Escape', async () => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => <PopupInputAutocomplete onValueChange={onValueChange} />);

      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);
      const input = await screen.findByTestId('input');
      await waitFor(() => expect(input).toHaveFocus());
      await user.type(input, 'al');
      await user.keyboard('{Escape}');

      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
      expect(trigger).toHaveFocus();
      expect(trigger).toHaveTextContent('al');
      expect(onValueChange.mock.lastCall?.[0]).toBe('al');

      await user.click(trigger);

      expect(await screen.findByTestId('input')).toHaveValue('al');
      expect(await screen.findByRole('option', { name: 'alpha' })).not.toBe(null);
      expect(await screen.findByRole('option', { name: 'alpine' })).not.toBe(null);
      await waitFor(() => expect(screen.queryByRole('option', { name: 'beta' })).toBe(null));

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    });
  });

  it('applies hidden-input autofill to the popup input value', async () => {
    const onValueChange = vi.fn();
    render(() => (
      <Autocomplete.Root name="search" onValueChange={onValueChange}>
        <Autocomplete.Trigger>
          <Autocomplete.Value />
        </Autocomplete.Trigger>
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.Input />
              <Autocomplete.List>
                <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                <Autocomplete.Item value="beta">beta</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    const hidden = screen.getByRole<HTMLInputElement>('textbox', { hidden: true });
    expect(hidden).toHaveAttribute('name', 'search');

    fireEvent.change(hidden, { target: { value: 'beta' } });
    await flushMicrotasks();

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange.mock.calls[0][0]).toBe('beta');
    expect(onValueChange.mock.calls[0][1].reason).toBe('none');
    expect(screen.getByRole('combobox')).toHaveTextContent('beta');
  });

  // https://github.com/mui/base-ui/issues/6495
  it('ignores hidden-input autofill when the visible input owns the form value', async () => {
    const onValueChange = vi.fn();
    render(() => (
      <Field.Root name="addressLine1">
        <Autocomplete.Root items={['1 Main St']} onValueChange={onValueChange}>
          <Autocomplete.Input data-testid="input" autocomplete="address-line1" />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <StringList />
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      </Field.Root>
    ));

    const input = screen.getByTestId<HTMLInputElement>('input');
    expect(input).toHaveAttribute('name', 'addressLine1');

    fireEvent.input(input, { target: { value: '1 Test St' } });
    flush();
    expect(input).toHaveValue('1 Test St');

    // Browsers can classify the nameless hidden input as a neighboring field.
    const hidden = screen.getByRole<HTMLInputElement>('textbox', { hidden: true });
    expect(hidden).not.toHaveAttribute('name');
    fireEvent.change(hidden, { target: { value: 'Apt 4B' } });
    await flushMicrotasks();

    expect(input).toHaveValue('1 Test St');
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith(
      '1 Test St',
      expect.objectContaining({ reason: 'input-change' }),
    );
  });

  it.each([{ name: 'readOnly' }, { name: 'disabled' }] as const)(
    'ignores hidden-input autofill when $name',
    async ({ name }) => {
      const onValueChange = vi.fn();
      render(() => (
        <Autocomplete.Root
          name="search"
          readOnly={name === 'readOnly'}
          disabled={name === 'disabled'}
          onValueChange={onValueChange}
        >
          <Autocomplete.Trigger>
            <Autocomplete.Value />
          </Autocomplete.Trigger>
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.Input />
                <Autocomplete.List>
                  <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                  <Autocomplete.Item value="beta">beta</Autocomplete.Item>
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      const hidden = screen.getByRole<HTMLInputElement>('textbox', { hidden: true });
      fireEvent.change(hidden, { target: { value: 'beta' } });
      await flushMicrotasks();

      expect(onValueChange).not.toHaveBeenCalled();
      expect(screen.getByRole('combobox').textContent).toBe('');
    },
  );

  it('opens the list with the arrow keys but does not commit on item press when readOnly', async () => {
    const onValueChange = vi.fn();
    const user = setupUser();
    render(() => (
      <Autocomplete.Root defaultValue="" readOnly onValueChange={onValueChange}>
        <Autocomplete.Input data-testid="input" />
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.List>
                <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                <Autocomplete.Item value="beta">beta</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    const input = screen.getByTestId<HTMLInputElement>('input');
    await user.click(input);
    await user.keyboard('{ArrowDown}');

    expect(await screen.findByRole('listbox')).toHaveAttribute('aria-readonly', 'true');

    await user.click(await screen.findByRole('option', { name: 'beta' }));

    expect(onValueChange).not.toHaveBeenCalled();
    expect(input.value).toBe('');
  });

  it('does not fill the input with the highlighted item when readOnly', async () => {
    const user = setupUser();
    render(() => (
      <Autocomplete.Root defaultValue="" readOnly mode="both">
        <Autocomplete.Input data-testid="input" />
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.List>
                <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                <Autocomplete.Item value="beta">beta</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    const input = screen.getByTestId<HTMLInputElement>('input');
    // Focused without a pointer event so the highlight is reported as keyboard-driven.
    await focus(input);

    await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowDown}');

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'alpha' })).toHaveAttribute('data-highlighted');
    });
    expect(input).toHaveValue('');
  });

  it('drops a pending inline completion when readOnly is turned on', async () => {
    const [readOnly, setReadOnly] = signal(false);
    const user = setupUser();
    render(() => (
      <Autocomplete.Root defaultValue="" mode="both" readOnly={readOnly()}>
        <Autocomplete.Input data-testid="input" />
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.List>
                <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                <Autocomplete.Item value="beta">beta</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    const input = screen.getByTestId<HTMLInputElement>('input');
    await user.click(input);
    await user.keyboard('a');
    await user.keyboard('{ArrowDown}');
    expect(input).toHaveValue('alpha');

    await act(() => setReadOnly(true));
    expect(input).toHaveValue('a');

    // The suppressed completion must not come back when editing is restored.
    await act(() => setReadOnly(false));
    expect(input).toHaveValue('a');
  });

  it('exposes aria-autocomplete="none" when readOnly', async () => {
    render(() => (
      <Autocomplete.Root defaultValue="" readOnly mode="both">
        <Autocomplete.Input data-testid="input" />
      </Autocomplete.Root>
    ));

    expect(screen.getByTestId('input')).toHaveAttribute('aria-autocomplete', 'none');
  });

  it('should pass autoComplete to the visible input', async () => {
    render(() => (
      <Autocomplete.Root name="search">
        <Autocomplete.Input autocomplete="on" />
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.List>
                <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                <Autocomplete.Item value="beta">beta</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    const input = screen.getByRole('combobox');
    const hiddenInput = screen.getByRole('textbox', { hidden: true });

    expect(input).toHaveAttribute('name', 'search');
    expect(input).toHaveAttribute('autocomplete', 'on');
    expect(hiddenInput).not.toHaveAttribute('name');
    expect(hiddenInput).toHaveAttribute('id');
    expect(hiddenInput).not.toHaveAttribute('autocomplete');
  });

  it('does not expose data-placeholder on Trigger or InputGroup', async () => {
    const user = setupUser();
    render(() => (
      <Autocomplete.Root items={['alpha', 'beta']} openOnInputClick>
        <Autocomplete.InputGroup data-testid="group">
          <Autocomplete.Input data-testid="input" />
          <Autocomplete.Trigger data-testid="trigger" />
        </Autocomplete.InputGroup>
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <StringList />
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    const group = screen.getByTestId('group');
    const input = screen.getByTestId('input');
    const trigger = screen.getByTestId('trigger');

    expect(group).not.toHaveAttribute('data-placeholder');
    expect(trigger).not.toHaveAttribute('data-placeholder');

    await user.type(input, 'al');

    expect(group).not.toHaveAttribute('data-placeholder');
    expect(trigger).not.toHaveAttribute('data-placeholder');
  });

  describe('highlight when items change', () => {
    type TestProps = Omit<Autocomplete.Root.Props<string>, 'items'> & { items: string[] };

    /**
     * Upstream `render(<TestAutocomplete {...initial} />)` + `setProps(partial)`: the props live in
     * a signal and are read through getters. A spread fixes its key set when it is created, so the
     * keys that `setProps` adds later are declared up front.
     */
    function renderTestAutocomplete(initial: TestProps) {
      const [props, setProps] = signal<TestProps>({
        value: undefined,
        itemToStringValue: undefined,
        ...initial,
      });
      const rootProps = new Proxy({} as TestProps, {
        get: (_, key) => (props() as any)[key],
        has: (_, key) => key in props(),
        ownKeys: () => Reflect.ownKeys(props()),
        getOwnPropertyDescriptor: (_, key) =>
          key in props()
            ? { enumerable: true, configurable: true, get: () => (props() as any)[key] }
            : undefined,
      });
      render(() => (
        <Autocomplete.Root {...rootProps}>
          <Autocomplete.Input />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  {(item: string) => (
                    <Autocomplete.Item value={item}>
                      {props().itemToStringValue?.(item) ?? item}
                    </Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));
      return {
        setProps: (partial: Partial<TestProps>) =>
          act(() => setProps((prev) => ({ ...prev, ...partial }))),
      };
    }

    it.each([
      { mode: 'inline', keepHighlight: false },
      { mode: 'both', keepHighlight: false },
      { mode: 'inline', keepHighlight: true },
      { mode: 'both', keepHighlight: true },
    ] as const)(
      'preserves the typed input when a hovered item moves in $mode mode (keepHighlight=$keepHighlight)',
      async ({ mode, keepHighlight }) => {
        const onItemHighlighted = vi.fn();
        const user = setupUser();
        const { setProps } = renderTestAutocomplete({
          open: true,
          items: ['Apple', 'Apricot', 'Avocado'],
          mode,
          keepHighlight,
          onItemHighlighted,
        });
        const input = screen.getByRole('combobox');
        await user.type(input, 'a');
        const avocado = screen.getByRole('option', { name: 'Avocado' });
        await user.hover(avocado);
        expect(avocado).toHaveAttribute('data-highlighted');
        expect(input).toHaveValue('a');
        onItemHighlighted.mockClear();

        await setProps({ items: keepHighlight ? ['Avocado'] : ['Avocado', 'Apple', 'Apricot'] });
        if (keepHighlight) {
          // Shrinking the list leaves the stationary pointer outside it.
          await user.unhover(avocado);
        }

        expect(avocado).toHaveAttribute('data-highlighted');
        expect(input).toHaveValue('a');
        expect(onItemHighlighted.mock.calls).toEqual([
          ['Avocado', expect.objectContaining({ index: 0, reason: REASONS.none })],
        ]);

        await user.keyboard('{Enter}');
        expect(input).toHaveValue('Avocado');
      },
    );

    it.each([{ mode: 'inline' as const }, { mode: 'both' as const }])(
      'updates the $mode keyboard completion when a moved item changes its label',
      async ({ mode }) => {
        const user = setupUser();
        const { setProps } = renderTestAutocomplete({
          open: true,
          mode,
          items: ['Apple', 'Apricot'],
        });
        const input = screen.getByRole('combobox');
        await user.type(input, 'a');
        await user.keyboard('{ArrowDown}{ArrowDown}');
        expect(screen.getByRole('option', { name: 'Apricot' })).toHaveAttribute('data-highlighted');
        expect(input).toHaveValue('Apricot');

        await setProps({
          items: ['Apricot', 'Apple'],
          itemToStringValue: (item: string) => (item === 'Apricot' ? 'Ripe apricot' : item),
        });

        expect(screen.getByRole('option', { name: 'Ripe apricot' })).toHaveAttribute(
          'data-highlighted',
        );
        expect(input).toHaveValue('Ripe apricot');
      },
    );

    it.each([
      { name: 'autoHighlight after typing', autoHighlight: true, defaultValue: 'a' },
      {
        name: 'autoHighlight="always" on open',
        autoHighlight: 'always' as const,
        defaultValue: 'ap',
      },
    ])('accepts the first async result with $name', async ({ autoHighlight, defaultValue }) => {
      const user = setupUser();
      const { setProps } = renderTestAutocomplete({
        open: true,
        defaultValue,
        autoHighlight,
        items: ['Apple', 'Avocado', 'Apricot'],
        filter: null,
      });
      const input = screen.getByRole('combobox');
      await user.click(input);
      if (defaultValue === 'a') {
        await user.keyboard('p');
      }
      expect(input).toHaveValue('ap');
      expect(screen.getByRole('option', { name: 'Apple' })).toHaveAttribute('data-highlighted');

      await setProps({ items: ['Apricot', 'Apple'] });

      expect(screen.getByRole('option', { name: 'Apricot' })).toHaveAttribute('data-highlighted');
      await user.keyboard('{Enter}');
      expect(input).toHaveValue('Apricot');
    });

    it('resets a keyboard highlight when typing restarts autoHighlight under the same trimmed query', async () => {
      const user = setupUser();
      const { setProps } = renderTestAutocomplete({
        open: true,
        autoHighlight: true,
        items: ['Apple', 'Apricot'],
        filter: null,
      });
      const input = screen.getByRole('combobox');
      await user.type(input, 'ap');
      await user.keyboard('{ArrowDown}{ArrowUp}');
      const apple = screen.getByRole('option', { name: 'Apple' });
      expect(apple).toHaveAttribute('data-highlighted');

      // The input edit resets to the first match before fresh results arrive.
      await user.keyboard(' ');
      expect(input).toHaveValue('ap ');
      expect(apple).toHaveAttribute('data-highlighted');
      await setProps({ items: ['Apricot', 'Apple'] });

      expect(screen.getByRole('option', { name: 'Apricot' })).toHaveAttribute('data-highlighted');
    });

    it.each([
      { name: 'keeps the item under the same query', query: 'ap', expected: 'Apple' },
      { name: 'keeps the index under a new query', query: 'a', expected: 'Apricot' },
    ])('$name when refreshed results reorder the matches', async ({ query, expected }) => {
      const user = setupUser();
      const { setProps } = renderTestAutocomplete({
        open: true,
        mode: 'inline',
        autoHighlight: true,
        value: 'ap',
        items: ['Apple', 'Apricot'],
      });
      const input = screen.getByRole('combobox');
      await user.click(input);
      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('option', { name: 'Apple' })).toHaveAttribute('data-highlighted');

      await setProps({ value: query, items: ['Apricot', 'Apple'] });

      expect(screen.getByRole('option', { name: expected })).toHaveAttribute('data-highlighted');
    });
  });
});
