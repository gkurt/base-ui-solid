// Port of packages/utils/src/store/useStore.ts
//
// Solid: components run once, so instead of a value that re-renders the component, `useStore`
// returns an accessor. Reading it in a reactive scope tracks exactly the state keys the selector
// reads (see Store.state). For selector arguments that change, call
// `useSelection(() => store.select(key, arg()))` instead.
//
// Upstream's `useSyncExternalStore` re-renders a component only when `Object.is` says a selected
// value changed. `useSelection` keeps that gate: a tracked read goes through a memo, so a reader
// re-runs only when the selected value changes, not whenever a state key the selector reads does.
//
// React-only, not ported: the fastHooks instance's merged subscription over every store a
// component reads (one store subscribed directly, several merged with `mergeCleanups`), and
// `useStoreLegacy`, the React 17/18 path that caches a selection per snapshot for
// `useSyncExternalStore`. Here each read tracks the keys it touches, whatever store they are on.
import { createMemo, getObserver } from 'solid-js';
import type { ReadonlyStore } from './Store';

export function useStore<State, Value>(
  store: ReadonlyStore<State>,
  selector: (state: State) => Value,
): () => Value;
export function useStore<State, Value, A1>(
  store: ReadonlyStore<State>,
  selector: (state: State, a1: A1) => Value,
  a1: A1,
): () => Value;
export function useStore<State, Value, A1, A2>(
  store: ReadonlyStore<State>,
  selector: (state: State, a1: A1, a2: A2) => Value,
  a1: A1,
  a2: A2,
): () => Value;
export function useStore<State, Value, A1, A2, A3>(
  store: ReadonlyStore<State>,
  selector: (state: State, a1: A1, a2: A2, a3: A3) => Value,
  a1: A1,
  a2: A2,
  a3: A3,
): () => Value;
export function useStore(
  store: ReadonlyStore<unknown>,
  selector: Function,
  a1?: unknown,
  a2?: unknown,
  a3?: unknown,
): () => unknown {
  // React-only: fastHooks instance bookkeeping.
  return useSelection(() => selector(store.state, a1, a2, a3));
}

/**
 * Solid-only: the `Object.is` gate that `useSyncExternalStore` gives each `useStore` call
 * (upstream recomputes the selection on every store change and re-renders only if it differs).
 *
 * A tracked read (JSX, memo, effect compute) reads a lazy memo over `compute`, so its readers
 * re-run only when the result changes. An untracked read (handlers, effect bodies) calls `compute`
 * directly: a memo would still hold the value from before the last flush, while upstream's
 * handlers read `store.state` synchronously after a write.
 *
 * Use it for selectors whose arguments change (`useSelection(() => store.select('x', index()))`).
 */
export function useSelection<Value>(compute: () => Value): () => Value {
  const memo = createMemo(compute, { lazy: true });
  return () => (getObserver() != null ? memo() : compute());
}
