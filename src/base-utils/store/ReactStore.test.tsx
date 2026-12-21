// Port of packages/utils/src/store/ReactStore.test.tsx
//
// Solid: the `use*` methods run once at component setup and take accessors, so `setProps` becomes
// a signal write and "the store changes" remounts the hook under a keyed `<Show>` (a Solid
// component re-creates its hooks for a new store). `useStableStore` (`useRefWithInit`) becomes a
// plain `new ReactStore`. StrictMode's doubled dev warnings are expected once.
// - 'useSyncedValues depends on entries instead of object identity': the port derives each key
//   from the getter object, so no `update` call exists to spy on; the case counts store
//   notifications instead.
// - 'useStateSetter returns a stable callback ...': there is no re-render; the case checks that
//   the setter obtained at setup still updates the state after the setup effect used it.
// - 'updates useState result when selector arguments change in a fast component': `fastComponent`
//   is React-only; changing selector arguments use `store.select(key, arg())` (see useStore.ts).
// - 'moves between one and multiple stores in a fast component': `fastComponent` is React-only;
//   the component reads the changing store through `useSelection`. The `unsubscribe` spy is
//   dropped: upstream checks the fastHooks instance's merged store subscription, while Solid
//   tracks the keys each read touches and never subscribes a listener (see useStore.ts).
//
// Dropped (React-only):
// - 'warns if useSyncedValues keys change between renders': a Solid component runs once, so the
//   getter object's keys cannot change between renders.
//
// Solid-only cases (the port's derived keys) follow upstream's.
import { describe, expect, it, vi } from 'vitest';
import { createEffect, createRoot, createSignal, flush, Show } from 'solid-js';
import { render, screen } from 'test-utils';
import { ReactStore } from './ReactStore';
import { createSelector } from './createSelector';
import { useSelection } from './useStore';

type TestState = { value: number; label: string };

describe('ReactStore', () => {
  it('create() constructs a fully wired ReactStore instance', () => {
    const store = ReactStore.create({ value: 1, label: 'a' });

    expect(store).toBeInstanceOf(ReactStore);
    expect(store.state.value).toBe(1);
    // The static type degrades to `Store` on the generic class (see Store.create).
    expect((store as ReactStore<TestState>).context).toEqual({});
  });

  it('syncs internal state from controlled prop', () => {
    let store!: ReactStore<TestState>;
    const [controlled, setControlled] = createSignal<number | undefined>(1);

    function Test() {
      store = new ReactStore<TestState>({ value: 0, label: '' });
      store.useControlledProp('value', controlled);
      return null;
    }

    render(() => <Test />);
    expect(store.state.value).toBe(1);

    store.update({ label: 'y' });
    flush();
    // Non-controlled keys still update
    expect(store.state.label).toBe('y');

    // Changing the controlled prop updates internal state
    setControlled(7);
    flush();
    expect(store.state.value).toBe(7);
  });

  it('syncs internal state from controlled prop when the store changes', () => {
    const firstStore = new ReactStore<TestState>({ value: 0, label: '' });
    const secondStore = new ReactStore<TestState>({ value: 0, label: '' });
    const [store, setStore] = createSignal(firstStore);

    function Test(props: { store: ReactStore<TestState> }) {
      // eslint-disable-next-line solid/reactivity
      props.store.useControlledProp('value', () => 1);
      return null;
    }

    render(() => <Show when={store()} keyed>{(s) => <Test store={s} />}</Show>);
    expect(firstStore.state.value).toBe(1);
    expect(secondStore.state.value).toBe(0);

    setStore(secondStore);
    flush();
    expect(secondStore.state.value).toBe(1);
  });

  it('warns on switching from uncontrolled to controlled', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const [controlled, setControlled] = createSignal<number | undefined>(undefined);

    function Test() {
      const store = new ReactStore<TestState>({ value: 0, label: '' });
      store.useControlledProp('value', controlled);
      return null;
    }

    try {
      render(() => <Test />);
      setControlled(1);
      flush();

      expect(error.mock.calls.map((call) => call[0])).toEqual([
        'A component is changing the uncontrolled state of value to be controlled. Elements should not switch from uncontrolled to controlled (or vice versa).',
      ]);
    } finally {
      error.mockRestore();
    }
  });

  it('warns on switching from controlled to uncontrolled', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const [controlled, setControlled] = createSignal<number | undefined>(1);

    function Test() {
      const store = new ReactStore<TestState>({ value: 0, label: '' });
      store.useControlledProp('value', controlled);
      return null;
    }

    try {
      render(() => <Test />);
      setControlled(undefined);
      flush();

      expect(error.mock.calls.map((call) => call[0])).toEqual([
        'A component is changing the controlled state of value to be uncontrolled. Elements should not switch from uncontrolled to controlled (or vice versa).',
      ]);
    } finally {
      error.mockRestore();
    }
  });

  it('useProp updates a single key when the passed value changes', () => {
    let store!: ReactStore<TestState>;
    const [value, setValue] = createSignal(1);

    function Test() {
      store = new ReactStore<TestState>({ value: 0, label: '' });
      store.useSyncedValue('value', value);
      return null;
    }

    render(() => <Test />);
    expect(store.state.value).toBe(1);

    setValue(2);
    flush();
    expect(store.state.value).toBe(2);
  });

  it('useProp syncs the same value when the store changes', () => {
    const firstStore = new ReactStore<TestState>({ value: 0, label: '' });
    const secondStore = new ReactStore<TestState>({ value: 0, label: '' });
    const [store, setStore] = createSignal(firstStore);

    function Test(props: { store: ReactStore<TestState> }) {
      // eslint-disable-next-line solid/reactivity
      props.store.useSyncedValue('value', () => 1);
      return null;
    }

    render(() => <Show when={store()} keyed>{(s) => <Test store={s} />}</Show>);
    expect(firstStore.state.value).toBe(1);
    expect(secondStore.state.value).toBe(0);

    setStore(secondStore);
    flush();
    expect(secondStore.state.value).toBe(1);
  });

  it('useProps applies multiple keys from a props object', () => {
    let store!: ReactStore<TestState>;
    const [props, setProps] = createSignal<TestState>({ value: 5, label: 'a' });

    function Test() {
      store = new ReactStore<TestState>({ value: 0, label: '' });
      store.useSyncedValues({
        get value() {
          return props().value;
        },
        get label() {
          return props().label;
        },
      });
      return null;
    }

    render(() => <Test />);
    expect(store.state.value).toBe(5);
    expect(store.state.label).toBe('a');

    setProps({ value: 6, label: 'b' });
    flush();
    expect(store.state.value).toBe(6);
    expect(store.state.label).toBe('b');
  });

  it('useSyncedValues depends on entries instead of object identity', () => {
    let store!: ReactStore<TestState>;
    const listener = vi.fn();
    const [props, setProps] = createSignal<TestState>({ value: 5, label: 'a' });

    function Test() {
      store = new ReactStore<TestState>({ value: 0, label: '' });
      store.subscribe(listener);
      store.useSyncedValues({
        get value() {
          return props().value;
        },
        get label() {
          return props().label;
        },
      });
      return null;
    }

    render(() => <Test />);
    const callsAfterMount = listener.mock.calls.length;

    setProps({ value: 5, label: 'a' });
    flush();

    expect(listener.mock.calls.length).toBe(callsAfterMount);

    setProps({ value: 6, label: 'a' });
    flush();

    expect(listener.mock.calls.length).toBeGreaterThan(callsAfterMount);
    expect(store.state.value).toBe(6);
  });

  it('useSyncedValueWithCleanup synchronizes value and resets on cleanup', () => {
    type CleanupState = { node: HTMLDivElement | undefined };
    let store!: ReactStore<CleanupState>;

    const firstNode = document.createElement('div');
    const secondNode = document.createElement('div');
    const [node, setNode] = createSignal<HTMLDivElement | undefined>(firstNode);

    function Test() {
      store = new ReactStore<CleanupState>({ node: undefined });
      store.useSyncedValueWithCleanup('node', node);
      return null;
    }

    const { unmount } = render(() => <Test />);
    expect(store.state.node).toBe(firstNode);

    setNode(secondNode);
    flush();
    expect(store.state.node).toBe(secondNode);

    unmount();
    expect(store.state.node).toBe(undefined);
  });

  it('useStateSetter returns a stable callback that updates the store state', () => {
    type ElementState = { element: HTMLDivElement | null };
    let store!: ReactStore<ElementState>;
    let lastSetter!: (element: HTMLDivElement | null) => void;

    const element = document.createElement('div');

    function Test() {
      store = new ReactStore<ElementState>({ element: null });
      const setter = store.useStateSetter('element');
      lastSetter = setter;

      createEffect(
        () => setter,
        (set) => {
          set(element);
        },
      );

      return null;
    }

    render(() => <Test />);
    expect(store.state.element).toBe(element);

    lastSetter(null);

    expect(store.state.element).toBe(null);
  });

  it('supports nested stores as state values', async () => {
    type ParentState = { count: number };
    const parentSelectors = { count: (state: ParentState) => state.count };
    type ParentStore = ReactStore<ParentState, Record<string, never>, typeof parentSelectors>;
    type ChildState = { count: number; parent?: ParentStore };

    const childSelectors = {
      count: (state: ChildState) => state.parent?.state.count ?? state.count,
      parent: (state: ChildState) => state.parent,
    };

    const localCountSelector = createSelector((state: ChildState) => state.count);

    const parentStore = new ReactStore<ParentState, Record<string, never>, typeof parentSelectors>(
      { count: 0 },
      undefined,
      parentSelectors,
    );

    const childStore = new ReactStore<ChildState, Record<string, never>, typeof childSelectors>(
      { count: 10 },
      undefined,
      childSelectors,
    );

    let unsubscribeParentHandler: () => void;
    const onParentUpdated = (
      newParent: ParentStore | undefined,
      _: ParentStore | undefined,
      store: ReactStore<ChildState, any, any>,
    ) => {
      if (!newParent) {
        unsubscribeParentHandler?.();
        return;
      }

      unsubscribeParentHandler = newParent.subscribe(() => {
        store.notifyAll();
      });
    };

    const onCountUpdated = (
      newCount: number,
      _: number,
      store: ReactStore<ChildState, any, any>,
    ) => {
      store.state.parent?.set('count', newCount);
    };

    childStore.observe('parent', onParentUpdated);
    childStore.observe(localCountSelector, onCountUpdated);

    function Test() {
      const count = childStore.useState('count');
      return <output data-testid="output">{count()}</output>;
    }

    render(() => <Test />);
    const output = screen.getByTestId('output');

    childStore.set('count', 5);
    flush();
    expect(childStore.state.count).toBe(5);
    expect(output.textContent).toBe('5');

    childStore.set('parent', parentStore);
    flush();
    expect(childStore.state.count).toBe(5);
    expect(childStore.select('count')).toBe(0);
    expect(output.textContent).toBe('0');

    childStore.set('count', 20);
    flush();
    expect(childStore.state.count).toBe(20);
    expect(parentStore.state.count).toBe(20);
    expect(childStore.select('count')).toBe(20);
    expect(output.textContent).toBe('20');

    parentStore.set('count', 15);
    flush();
    expect(parentStore.state.count).toBe(15);
    expect(childStore.state.count).toBe(20);
    expect(childStore.select('count')).toBe(15);
    expect(output.textContent).toBe('15');
  });

  it('updates useState result when selector arguments change in a fast component', () => {
    type State = { values: Record<string, string> };
    const selectors = {
      valueByKey: (state: State, valueKey: string) => state.values[valueKey],
    };
    const store = new ReactStore<State, {}, typeof selectors>(
      { values: { first: 'one', second: 'two', third: 'three' } },
      undefined,
      selectors,
    );
    const [valueKey, setValueKey] = createSignal('first');

    function Test(props: { valueKey: string }) {
      const value = () => store.select('valueByKey', props.valueKey);
      return <output data-testid="output">{value()}</output>;
    }

    render(() => <Test valueKey={valueKey()} />);
    const output = screen.getByTestId('output');

    expect(output.textContent).toBe('one');

    setValueKey('second');
    flush();

    expect(output.textContent).toBe('two');
  });

  it('moves between one and multiple stores in a fast component', () => {
    const first = new ReactStore({ value: 1 });
    const second = new ReactStore({ value: 2 });
    const selectValue = (state: { value: number }) => state.value;
    const [other, setOther] = createSignal(first);

    function Test(props: { other: typeof first }) {
      const left = first.use(selectValue);
      const right = useSelection(() => selectValue(props.other.state));
      return (
        <output>
          {left()}/{right()}
        </output>
      );
    }

    render(() => <Test other={other()} />);
    const output = screen.getByRole('status');
    expect(output.textContent).toBe('1/1');
    first.set('value', 3);
    flush();
    expect(output.textContent).toBe('3/3');

    setOther(second);
    flush();
    expect(output.textContent).toBe('3/2');
    second.set('value', 4);
    flush();
    expect(output.textContent).toBe('3/4');

    setOther(first);
    flush();
    expect(output.textContent).toBe('3/3');
    second.set('value', 6);
    flush();
    expect(output.textContent).toBe('3/3');
    first.set('value', 5);
    flush();
    expect(output.textContent).toBe('5/5');
  });

  describe('observeSelector', () => {
    type CounterState = { count: number; multiplier: number };
    const selectors = {
      count: (state: CounterState) => state.count,
      doubled: (state: CounterState) => state.count * 2,
      multiplied: (state: CounterState) => state.count * state.multiplier,
    };

    it('accepts selector functions', () => {
      const store = new ReactStore<CounterState>({ count: 0, multiplier: 1 });
      const calls: Array<{ newValue: boolean; oldValue: boolean }> = [];

      const unsubscribe = store.observe(
        (state) => state.count > 1,
        (newValue, oldValue) => {
          calls.push({ newValue, oldValue });
        },
      );

      expect(calls).toHaveLength(1);
      expect(calls[0]).toEqual({ newValue: false, oldValue: false });

      store.set('count', 2);
      expect(calls).toHaveLength(2);
      expect(calls[1]).toEqual({ newValue: true, oldValue: false });

      store.set('count', 1);
      expect(calls).toHaveLength(3);
      expect(calls[2]).toEqual({ newValue: false, oldValue: true });

      unsubscribe();

      store.set('count', 3);
      expect(calls).toHaveLength(3);
    });

    it('calls listener immediately with current selector result on subscription', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      const calls: Array<{ newValue: number; oldValue: number }> = [];

      store.observe('doubled', (newValue: number, oldValue: number) => {
        calls.push({ newValue, oldValue });
      });

      expect(calls).toHaveLength(1);
      expect(calls[0]).toEqual({ newValue: 10, oldValue: 10 });
    });

    it('calls listener when selector result changes', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      const calls: Array<{ newValue: number; oldValue: number }> = [];

      store.observe('doubled', (newValue: number, oldValue: number) => {
        calls.push({ newValue, oldValue });
      });

      store.set('count', 10);
      store.set('count', 7);

      expect(calls).toHaveLength(3);
      expect(calls[1]).toEqual({ newValue: 20, oldValue: 10 });
      expect(calls[2]).toEqual({ newValue: 14, oldValue: 20 });
    });

    it('does not call listener when selector result is unchanged', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      const calls: Array<{ newValue: number; oldValue: number }> = [];

      store.observe('doubled', (newValue: number, oldValue: number) => {
        calls.push({ newValue, oldValue });
      });

      store.set('multiplier', 5);

      expect(calls).toHaveLength(1); // Only initial call
    });

    it('calls listener when any dependency of the selector changes', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      const calls: Array<{ newValue: number; oldValue: number }> = [];

      store.observe('multiplied', (newValue: number, oldValue: number) => {
        calls.push({ newValue, oldValue });
      });

      store.set('count', 10);
      store.set('multiplier', 2);

      expect(calls).toHaveLength(3);
      expect(calls[0]).toEqual({ newValue: 15, oldValue: 15 });
      expect(calls[1]).toEqual({ newValue: 30, oldValue: 15 });
      expect(calls[2]).toEqual({ newValue: 20, oldValue: 30 });
    });

    it('provides the store instance to the listener', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      let receivedStore!: ReactStore<CounterState, Record<string, never>, typeof selectors>;

      store.observe('doubled', (_: number, __: number, storeArg) => {
        receivedStore = storeArg;
      });

      expect(receivedStore).toBe(store);
    });

    it('returns an unsubscribe function that stops observing', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      const calls: Array<{ newValue: number; oldValue: number }> = [];

      const unsubscribe = store.observe('doubled', (newValue: number, oldValue: number) => {
        calls.push({ newValue, oldValue });
      });

      store.set('count', 10);
      expect(calls).toHaveLength(2);

      unsubscribe();

      store.set('count', 15);
      expect(calls).toHaveLength(2); // No new calls after unsubscribe
    });

    it('supports multiple observers on the same selector', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      const calls1: number[] = [];
      const calls2: number[] = [];

      store.observe('doubled', (newValue: number) => {
        calls1.push(newValue);
      });

      store.observe('doubled', (newValue: number) => {
        calls2.push(newValue);
      });

      store.set('count', 10);

      expect(calls1).toEqual([10, 20]);
      expect(calls2).toEqual([10, 20]);
    });

    it('supports observers on different selectors', () => {
      const store = new ReactStore<CounterState, Record<string, never>, typeof selectors>(
        { count: 5, multiplier: 3 },
        undefined,
        selectors,
      );
      const doubledCalls: number[] = [];
      const multipliedCalls: number[] = [];

      store.observe('doubled', (newValue: number) => {
        doubledCalls.push(newValue);
      });

      store.observe('multiplied', (newValue: number) => {
        multipliedCalls.push(newValue);
      });

      store.set('count', 10);
      store.set('multiplier', 2);

      expect(doubledCalls).toEqual([10, 20]);
      expect(multipliedCalls).toEqual([15, 30, 20]);
    });
  });

  describe('Solid', () => {
    type State = { open: boolean; value: number; label: string | undefined };

    const selectors = {
      open: createSelector((state: State) => state.open),
      value: createSelector((state: State) => state.value),
    };

    function makeStore() {
      return new ReactStore<State, { onChange?: (v: number) => void }, typeof selectors>(
        { open: false, value: 0, label: undefined },
        {},
        selectors,
      );
    }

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

    it('notifies observers when a synced key changes at its source', () => {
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

    describe('useSyncedValuesOnChange', () => {
      it('derives the keys in the same flush as their source', () => {
        createRoot((dispose) => {
          const [value, setValue] = createSignal(1, { ownedWrite: true });
          const store = makeStore();
          store.useSyncedValuesOnChange(['value'], () => ({ value: value() }));
          const seen: Array<[number, number]> = [];
          createEffect(
            () => [value(), store.state.value] as const,
            ([source, synced]) => {
              seen.push([source, synced]);
            },
          );
          flush();
          setValue(2);
          flush();
          expect(seen).toEqual([
            [1, 1],
            [2, 2],
          ]);
          dispose();
        });
      });

      it('keeps a write until the values change again', () => {
        createRoot((dispose) => {
          const [value, setValue] = createSignal(1, { ownedWrite: true });
          const [label, setLabel] = createSignal('a', { ownedWrite: true });
          const store = makeStore();
          store.useSyncedValuesOnChange(['value', 'label'], () => ({
            value: value(),
            label: label(),
          }));
          const read = createRoot(() => {
            let latest = 0;
            createEffect(
              () => store.state.value,
              (v) => {
                latest = v;
              },
            );
            return () => latest;
          });
          flush();
          store.update({ value: 7 });
          flush();
          expect(store.state.value).toBe(7);
          expect(read()).toBe(7);
          // Any synced value changing re-syncs every key, as upstream's layout effect does.
          setLabel('b');
          flush();
          expect(store.state.value).toBe(1);
          expect(read()).toBe(1);
          store.set('value', 1);
          setValue(3);
          flush();
          expect(store.state.value).toBe(3);
          dispose();
        });
      });

      it('keeps the stored value for a key whose value is undefined', () => {
        createRoot((dispose) => {
          const store = makeStore();
          store.useSyncedValuesOnChange(['value'], () => ({ value: undefined }));
          expect(store.state.value).toBe(0);
          store.set('value', 2);
          expect(store.state.value).toBe(2);
          dispose();
        });
      });
    });
  });
});
