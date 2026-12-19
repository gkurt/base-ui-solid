// Port of packages/react/src/select/store.test.tsx
// `setProps` becomes signals read through prop getters. Solid refs run once (at mount), never
// again on a later render, so in 'synchronizes an updated disabled prop after descendant ref
// callbacks' the item is clicked right after the `disabled` write, before the flush, which is the
// moment upstream's re-attached ref callback runs (before the root's layout effect syncs it).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { signal } from '../base-utils/signal';
import { Select } from '.';
import { useSelectRootContext } from './root/SelectRootContext';
import type { SelectStore } from './store';
import { createChangeEventDetails } from '../internals/createBaseUIEventDetails';
import { REASONS } from '../internals/reasons';
import { setupUser } from './testUtils';

describe('select store synchronization', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  function StoreProbe(props: { storeRef: { current: SelectStore | null } }) {
    // eslint-disable-next-line solid/reactivity
    props.storeRef.current = useSelectRootContext();
    return null;
  }

  function SynchronizationFixture(props: {
    id: string;
    modal: boolean;
    disabled: boolean;
    storeRef: { current: SelectStore | null };
  }) {
    return (
      <Select.Root id={props.id} modal={props.modal} disabled={props.disabled}>
        <StoreProbe storeRef={props.storeRef} />
        <Select.Trigger />
      </Select.Root>
    );
  }

  it('publishes synchronized values in a single store transaction', () => {
    const storeRef: { current: SelectStore | null } = { current: null };
    const [props, setProps] = signal({ id: 'first', modal: true, disabled: false });
    render(() => (
      <SynchronizationFixture
        id={props().id}
        modal={props().modal}
        disabled={props().disabled}
        storeRef={storeRef}
      />
    ));

    const store = storeRef.current!;
    const snapshots: Array<{ id: string | undefined; modal: boolean; disabled: boolean }> = [];
    const unsubscribe = store.subscribe((state) => {
      snapshots.push({ id: state.id, modal: state.modal, disabled: state.disabled });
    });

    try {
      setProps({ id: 'second', modal: false, disabled: true });
      flush();
    } finally {
      unsubscribe();
    }

    expect(snapshots.some((snapshot) => snapshot.id === 'second' && snapshot.modal)).toBe(false);
    expect(snapshots.some((snapshot) => snapshot.id === 'first' && !snapshot.modal)).toBe(false);
    expect(snapshots.some((snapshot) => snapshot.id === 'second' && !snapshot.disabled)).toBe(
      false,
    );
    expect(snapshots.some((snapshot) => snapshot.id === 'first' && snapshot.disabled)).toBe(false);
    expect(snapshots).toContainEqual({ id: 'second', modal: false, disabled: true });
  });

  it('provides setOpen to a descendant ref callback on the first commit', () => {
    const handleOpenChange = vi.fn();
    let invoked = false;

    function CommandProbe() {
      const store = useSelectRootContext();

      return (
        <div
          ref={(element) => {
            if (element && !invoked) {
              invoked = true;
              store.setOpen(true, createChangeEventDetails(REASONS.none));
            }
          }}
        />
      );
    }

    render(() => (
      <Select.Root onOpenChange={handleOpenChange}>
        <CommandProbe />
        <Select.Trigger />
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="alpha">alpha</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    expect(invoked).toBe(true);
    expect(handleOpenChange).toHaveBeenCalled();
    expect(handleOpenChange.mock.calls[0][0]).toBe(true);
  });

  it('synchronizes an updated disabled prop after descendant ref callbacks', async () => {
    const handleValueChange = vi.fn();
    let item!: HTMLElement;
    const [disabled, setDisabled] = signal(false);

    function Fixture(props: { disabled: boolean }) {
      return (
        <Select.Root defaultOpen disabled={props.disabled} onValueChange={handleValueChange}>
          <Select.Trigger />
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item
                  data-testid="item"
                  value="alpha"
                  ref={(element: HTMLElement) => {
                    item = element;
                  }}
                >
                  alpha
                </Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      );
    }

    render(() => <Fixture disabled={disabled()} />);
    const user = setupUser();
    await user.hover(screen.getByTestId('item'));

    // Solid: upstream's ref callback clicks the item in the commit that renders `disabled`,
    // before the root syncs it; here that is right after the write, before the flush.
    setDisabled(true);
    item.click();
    flush();

    expect(handleValueChange).toHaveBeenCalledTimes(1);
    expect(handleValueChange.mock.calls[0][0]).toBe('alpha');
    expect(screen.getByRole('combobox')).toBeDisabled();
  });
});
