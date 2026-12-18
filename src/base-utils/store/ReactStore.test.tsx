// Port of packages/utils/src/store/ReactStore.test.tsx (behaviours rewritten for Solid).
import { describe, expect, it, vi } from 'vitest';
import { createEffect, createRoot, createSignal, flush } from 'solid-js';
import { ReactStore } from './ReactStore';
import { createSelector } from './createSelector';

type State = { open: boolean; value: number; label: string | undefined };

const selectors = {
  open: createSelector((state: State) => state.open),
  value: createSelector((state: State) => state.value),
  valuePlus: createSelector((state: State, n: number) => state.value + n),
};

function makeStore(state: Partial<State> = {}) {
  return new ReactStore<State, { onChange?: (v: number) => void }, typeof selectors>(
    { open: false, value: 0, label: undefined, ...state },
    {},
    selectors,
  );
}

describe('ReactStore', () => {
  it('create() constructs a fully wired ReactStore instance', () => {
    const store = makeStore({ value: 3 });
    expect(store.state.value).toBe(3);
    expect(store.select('valuePlus', 2)).toBe(5);
  });

  it('syncs internal state from controlled prop in the same flush', () => {
    createRoot((dispose) => {
      const [open, setOpen] = createSignal<boolean | undefined>(true, { ownedWrite: true });
      const store = makeStore();
      store.useControlledProp('open', open);
      expect(store.state.open).toBe(true);

      const seen: boolean[] = [];
      createEffect(store.useState('open'), (v) => {
        seen.push(v);
      });
      flush();

      setOpen(false);
      flush();
      expect(store.state.open).toBe(false);
      expect(seen).toEqual([true, false]);

      // An internal write does not override the controlled value.
      store.set('open', true);
      expect(store.state.open).toBe(false);
      dispose();
    });
  });

  it('falls back to the stored value when uncontrolled', () => {
    createRoot((dispose) => {
      const store = makeStore();
      store.useControlledProp('open', () => undefined);
      store.set('open', true);
      expect(store.state.open).toBe(true);
      dispose();
    });
  });

  it('warns on switching from uncontrolled to controlled', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    createRoot((dispose) => {
      const [open, setOpen] = createSignal<boolean | undefined>(undefined, { ownedWrite: true });
      makeStore().useControlledProp('open', open);
      flush();
      setOpen(true);
      flush();
      dispose();
    });
    expect(error.mock.calls[0][0]).toMatch(/uncontrolled state of open to be controlled/);
    error.mockRestore();
  });

  it('useSyncedValue updates a single key when the passed value changes', () => {
    createRoot((dispose) => {
      const [value, setValue] = createSignal(1, { ownedWrite: true });
      const store = makeStore();
      store.useSyncedValue('value', value);
      expect(store.state.value).toBe(1);
      setValue(2);
      flush();
      expect(store.state.value).toBe(2);
      dispose();
    });
  });

  it('useSyncedValues applies multiple keys from a getter object', () => {
    createRoot((dispose) => {
      const [value, setValue] = createSignal(1, { ownedWrite: true });
      const store = makeStore();
      store.useSyncedValues({
        get value() {
          return value();
        },
        get label() {
          return `#${value()}`;
        },
      });
      expect(store.state.label).toBe('#1');
      setValue(4);
      flush();
      expect([store.state.value, store.state.label]).toEqual([4, '#4']);
      dispose();
    });
  });

  it('useSyncedValueWithCleanup synchronizes value and resets on cleanup', () => {
    const store = makeStore();
    createRoot((dispose) => {
      store.useSyncedValueWithCleanup('label', () => 'x');
      expect(store.state.label).toBe('x');
      dispose();
    });
    expect(store.state.label).toBe(undefined);
  });

  it('useStateSetter returns a callback that updates the store state', () => {
    const store = makeStore();
    const setValue = store.useStateSetter('value');
    setValue(7);
    expect(store.state.value).toBe(7);
  });

  it('useState tracks only the keys its selector reads', () => {
    createRoot((dispose) => {
      const store = makeStore();
      const runs = vi.fn();
      createEffect(store.useState('value'), runs);
      flush();
      store.set('label', 'changed');
      flush();
      expect(runs).toHaveBeenCalledTimes(1);
      store.set('value', 1);
      flush();
      expect(runs).toHaveBeenCalledTimes(2);
      dispose();
    });
  });

  it('useContextCallback always calls the latest handler', () => {
    createRoot((dispose) => {
      const store = makeStore();
      const first = vi.fn();
      const second = vi.fn();
      let handler = first;
      store.useContextCallback('onChange', () => handler);
      store.context.onChange!(1);
      handler = second;
      store.context.onChange!(2);
      expect(first).toHaveBeenCalledWith(1);
      expect(second).toHaveBeenCalledWith(2);
      dispose();
    });
  });

  it('readers that tracked a key before syncing started switch to the source', () => {
    createRoot((dispose) => {
      const store = makeStore();
      const seen: number[] = [];
      createEffect(store.useState('value'), (v) => {
        seen.push(v);
      });
      flush();
      store.useSyncedValue('value', () => 9);
      flush();
      expect(seen).toEqual([0, 9]);
      dispose();
    });
  });

  it('keeps the last synced value after the owner is disposed', () => {
    const store = makeStore();
    createRoot((dispose) => {
      const [value] = createSignal(4, { ownedWrite: true });
      store.useSyncedValue('value', value);
      dispose();
    });
    expect(store.state.value).toBe(4);
    store.set('value', 5);
    expect(store.state.value).toBe(5);
  });

  describe('observe', () => {
    it('calls the listener immediately and when the selected value changes', () => {
      const store = makeStore();
      const listener = vi.fn();
      store.observe('value', listener);
      store.set('label', 'x');
      store.set('value', 2);
      expect(listener.mock.calls.map((c) => [c[0], c[1]])).toEqual([
        [0, 0],
        [2, 0],
      ]);
    });

    it('is notified when a synced key changes at its source', () => {
      createRoot((dispose) => {
        const [value, setValue] = createSignal(1, { ownedWrite: true });
        const store = makeStore();
        store.useSyncedValue('value', value);
        const listener = vi.fn();
        store.observe('value', listener);
        setValue(5);
        flush();
        expect(listener).toHaveBeenLastCalledWith(5, 1, store);
        dispose();
      });
    });
  });
});
