// Port of packages/utils/src/store/useStore.ts
//
// Solid: components run once, so instead of a value that re-renders the component, `useStore`
// returns an accessor. Reading it in a reactive scope tracks exactly the state keys the selector
// reads (see Store.state). For selector arguments that change, call
// `() => selector(store.state, arg())` (or `store.select(key, arg())`) instead.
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
  // React-only: useSyncExternalStore / fastHooks instance bookkeeping.
  return () => selector(store.state, a1, a2, a3);
}
