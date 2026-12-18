// Port of packages/react/src/utils/useStoreIdSetter.ts
// Solid: the setter is stable as is (no `useStableCallback`).
import type { Store } from '../base-utils/store';

type SetStateAction<T> = T | ((prev: T) => T);

type OptionalIdKey<State> = {
  [Key in keyof State]: State[Key] extends string | undefined
    ? undefined extends State[Key]
      ? Key
      : never
    : never;
}[keyof State];

/**
 * Returns a stable setter for an optional id in a store, which also accepts an updater function.
 */
export function useStoreIdSetter<State, Key extends OptionalIdKey<State>>(
  store: Store<State>,
  key: Key,
): (action: SetStateAction<string | undefined>) => void {
  return (action: SetStateAction<string | undefined>) => {
    const id =
      typeof action === 'function' ? action(store.state[key] as string | undefined) : action;
    store.set(key, id as State[Key]);
  };
}
