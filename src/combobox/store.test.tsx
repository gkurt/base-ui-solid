// Port of packages/react/src/combobox/store.test.tsx
// - `setProps` becomes signals read through prop getters; `React.memo` probes become effects.
// - The earliest-command probe dispatches from `onSettled` instead of its ref (see the case).
// 'keeps form value ownership across hydration' renders store.fixtures.tsx on the server.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEffect, onSettled, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, renderToString, screen, waitFor } from 'test-utils';
import { OutsidePopupAutocomplete } from './store.fixtures';
import { signal } from '../base-utils/signal';
import { Combobox } from '.';
import { Autocomplete } from '../autocomplete';
import { useComboboxRootContext } from './root/ComboboxRootContext';
import type { ComboboxStore } from './store';
import { setupUser } from './testUtils';

describe('combobox store synchronization', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  /**
   * Every rendered control carrying the form name. Queried by attribute rather than by role
   * because the controls that can carry it span three shapes: the visible `combobox` input, the
   * visually hidden `textbox`, and the `type="hidden"` inputs that `multiple` mode renders, which
   * expose no role at all.
   */
  function namedControls(name: string) {
    return Array.from(document.querySelectorAll(`[name="${name}"]`));
  }

  function StoreProbe(props: { storeRef: { current: ComboboxStore | null } }) {
    // eslint-disable-next-line solid/reactivity
    props.storeRef.current = useComboboxRootContext();
    return null;
  }

  function InlineOwnershipFixture(props: {
    inline: boolean;
    storeRef: { current: ComboboxStore | null };
    children?: JSX.Element;
    withPopupInput?: boolean;
  }) {
    return (
      <Autocomplete.Root items={['alpha', 'beta']} inline={props.inline} name="search">
        <StoreProbe storeRef={props.storeRef} />
        {props.children}
        <Autocomplete.Trigger data-testid="trigger" />
        <Autocomplete.Portal keepMounted>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Show when={props.withPopupInput ?? true}>
                <Autocomplete.Input data-testid="popup-input" />
              </Show>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    );
  }

  it('publishes an inline transition in a single store transaction', () => {
    const storeRef: { current: ComboboxStore | null } = { current: null };
    const [inline, setInline] = signal(false);

    render(() => <InlineOwnershipFixture inline={inline()} storeRef={storeRef} />);

    const store = storeRef.current!;

    const snapshots: Array<{ inline: boolean; inputOwnsFormValue: boolean }> = [];
    const unsubscribe = store.subscribe((state) => {
      snapshots.push({ inline: state.inline, inputOwnsFormValue: state.inputOwnsFormValue });
    });

    try {
      setInline(true);
      flush();
    } finally {
      unsubscribe();
    }

    // Catches a forward split (inline published before ownership).
    expect(snapshots.some((snapshot) => snapshot.inline && !snapshot.inputOwnsFormValue)).toBe(
      false,
    );

    // Catches a reverse-order split (ownership published before inline).
    const changed = snapshots.filter(
      (snapshot, index) =>
        index === 0 ||
        snapshot.inline !== snapshots[index - 1].inline ||
        snapshot.inputOwnsFormValue !== snapshots[index - 1].inputOwnsFormValue,
    );

    expect(changed).toHaveLength(1);
  });

  it('settles inputOwnsFormValue through the useStore path when inline is set', () => {
    const storeRef: { current: ComboboxStore | null } = { current: null };
    const observed: string[] = [];
    const [inline, setInline] = signal(false);

    function OwnershipProbe() {
      const store = useComboboxRootContext();
      const inlineState = store.useState('inline');
      const inputOwnsFormValue = store.useState('inputOwnsFormValue');
      createEffect(
        () => `${inlineState()}:${inputOwnsFormValue()}`,
        (value) => {
          observed.push(value);
        },
      );
      return null;
    }

    render(() => (
      <InlineOwnershipFixture inline={inline()} storeRef={storeRef}>
        <OwnershipProbe />
      </InlineOwnershipFixture>
    ));

    observed.length = 0;
    setInline(true);
    flush();

    expect(observed[observed.length - 1]).toBe('true:true');
  });

  it('exposes real commands to a descendant ref callback on the first commit', () => {
    const handleOpenChange = vi.fn();
    let dispatched = false;

    // Solid: refs run before the element's handlers are attached (and before it is connected,
    // which delegated events need), so the probe dispatches from its own `onSettled`, the
    // earliest moment the handler can run; the Root assigns its commands at setup.
    function EarliestCommandProbe() {
      let trigger: HTMLElement | undefined;
      onSettled(() => {
        if (trigger && !dispatched) {
          dispatched = true;
          trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        }
      });
      return (
        <Autocomplete.Trigger
          data-testid="trigger"
          ref={(element: HTMLElement) => {
            trigger = element;
          }}
        />
      );
    }

    render(() => (
      <Autocomplete.Root items={['alpha', 'beta']} onOpenChange={handleOpenChange}>
        <EarliestCommandProbe />
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.Input />
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    expect(dispatched).toBe(true);
    expect(handleOpenChange).toHaveBeenCalled();
    expect(handleOpenChange.mock.calls[0][0]).toBe(true);
  });

  it('gives form value ownership to the hidden input when the input is inside the popup', () => {
    const storeRef: { current: ComboboxStore | null } = { current: null };
    const [withPopupInput, setWithPopupInput] = signal(true);

    render(() => (
      <InlineOwnershipFixture
        inline={false}
        storeRef={storeRef}
        withPopupInput={withPopupInput()}
      />
    ));

    const store = storeRef.current!;

    expect(store.state.inputInsidePopup).toBe(true);
    expect(store.state.inputOwnsFormValue).toBe(false);
    expect(screen.getByTestId('popup-input')).not.toHaveAttribute('name');
    expect(namedControls('search')).toHaveLength(1);
    expect(namedControls('search')[0]).toHaveAttribute('aria-hidden', 'true');

    setWithPopupInput(false);
    flush();
    expect(namedControls('search')).toHaveLength(1);

    setWithPopupInput(true);
    flush();
    expect(store.state.inputOwnsFormValue).toBe(false);
    expect(screen.getByTestId('popup-input')).not.toHaveAttribute('name');
    expect(namedControls('search')).toHaveLength(1);
    expect(namedControls('search')[0]).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps form value ownership across hydration', async () => {
    // The input is not inside a popup, so it owns the form value itself.
    const { hydrate } = await renderToString(OutsidePopupAutocomplete);

    expect(screen.getByTestId('input')).toHaveAttribute('role', 'combobox');
    expect(namedControls('search')).toHaveLength(1);
    expect(namedControls('search')[0]).toBe(screen.getByTestId('input'));

    hydrate();

    expect(screen.getByTestId('input')).toHaveAttribute('role', 'combobox');
    expect(namedControls('search')).toHaveLength(1);
    expect(namedControls('search')[0]).toBe(screen.getByTestId('input'));
  });

  describe('interaction anchor', () => {
    it('follows the input, and returns to it after a trigger press or a change of open state', async () => {
      let store!: ComboboxStore;

      function Probe() {
        store = useComboboxRootContext();
        return null;
      }

      const user = setupUser();
      render(() => (
        <Combobox.Root items={['apple', 'banana']}>
          <Probe />
          <Combobox.Input data-testid="input" />
          <Combobox.Trigger data-testid="trigger">Open</Combobox.Trigger>
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  {(item: string) => <Combobox.Item value={item}>{item}</Combobox.Item>}
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      const input = screen.getByTestId('input');
      const trigger = screen.getByTestId('trigger');

      expect(store.select('anchorElement')).toBe(input);

      // A trigger press opens the popup, and the anchor stays on the input.
      fireEvent.mouseDown(trigger);
      await screen.findByRole('listbox');
      await waitFor(() => {
        expect(store.select('anchorElement')).toBe(input);
      });

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
      expect(store.select('anchorElement')).toBe(input);

      // Positioning clears the anchor while a closed popup stays mounted; reopening restores it.
      store.clearPositioning();
      flush();
      expect(store.select('anchorElement')).toBe(null);
      await user.click(input);
      await screen.findByRole('listbox');
      expect(store.select('anchorElement')).toBe(input);
    });
  });
});
