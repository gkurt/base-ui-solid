// Port of packages/utils/src/store/useStore.test.tsx
//
// Dropped (React-only):
// - 'caches object selections per render for legacy React, including an undefined snapshot':
//   it mocks `reactVersion` to force the React 17/18 `useSyncExternalStore` path
//   (`useStoreLegacy`), which the port has no counterpart for (see useStore.ts).
//
// Solid-only: upstream's `useStore` gets its equality gate from `useSyncExternalStore` (a component
// re-renders only when a selected value changes by `Object.is`). The cases below check that the
// port keeps that gate for tracked readers, and that untracked reads stay synchronous like
// upstream's `store.state` reads in handlers.
import { describe, expect, it } from 'vitest';
import { createEffect, createRoot, createSignal, flush } from 'solid-js';
import { Store } from './Store';
import { useSelection, useStore } from './useStore';

type State = { activeIndex: number; label: string };

const isActive = (state: State, index: number) => state.activeIndex === index;

describe('useStore', () => {
  it('re-runs a tracked reader only when the selected value changes', () => {
    const store = new Store<State>({ activeIndex: 0, label: 'a' });
    const runs = [0, 0, 0, 0];
    const dispose = createRoot((disposeRoot) => {
      for (let index = 0; index < runs.length; index += 1) {
        const active = useStore(store, isActive, index);
        createEffect(active, () => {
          runs[index] += 1;
        });
      }
      return disposeRoot;
    });
    flush();
    expect(runs).toEqual([1, 1, 1, 1]);

    // Only the items whose result flips re-run (upstream: only those re-render).
    store.set('activeIndex', 1);
    flush();
    expect(runs).toEqual([2, 2, 1, 1]);

    store.set('activeIndex', 3);
    flush();
    expect(runs).toEqual([2, 3, 1, 2]);

    dispose();
  });

  it('reads the latest state when untracked, before the flush', () => {
    const store = new Store<State>({ activeIndex: 0, label: 'a' });
    const dispose = createRoot((disposeRoot) => {
      const active = useStore(store, isActive, 2);
      // A tracked reader makes the memo hold a value.
      createEffect(active, () => {});
      flush();
      expect(active()).toBe(false);

      // A handler that writes and then reads sees its own write, as upstream's `store.state` does.
      store.set('activeIndex', 2);
      expect(active()).toBe(true);
      return disposeRoot;
    });
    dispose();
  });
});

describe('useSelection', () => {
  it('gates a selection whose arguments change', () => {
    const store = new Store<State>({ activeIndex: 0, label: 'a' });
    const [index, setIndex] = createSignal(1);
    let runs = 0;
    let last: boolean | undefined;
    const dispose = createRoot((disposeRoot) => {
      const active = useSelection(() => isActive(store.state, index()));
      createEffect(active, (value) => {
        runs += 1;
        last = value;
      });
      return disposeRoot;
    });
    flush();
    expect([runs, last]).toEqual([1, false]);

    // A state change that leaves the result as it was doesn't re-run the reader.
    store.set('activeIndex', 2);
    flush();
    expect(runs).toBe(1);

    // The argument changing is tracked too.
    setIndex(2);
    flush();
    expect([runs, last]).toEqual([2, true]);

    dispose();
  });
});
