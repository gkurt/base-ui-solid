import { createSignal, untrack, type Accessor } from 'solid-js';

/**
 * Equivalent of Base UI's `useControlled`: reads from the controlled prop when it's defined,
 * falls back to internal state otherwise. The setter only touches internal state; components
 * call the `on*Change` callback themselves (so it can be canceled via event details).
 */
export function createControllableSignal<T>(options: {
  value: () => T | undefined;
  defaultValue: () => T;
}): [Accessor<T>, (next: T) => void, Accessor<boolean>] {
  const [internal, setInternal] = createSignal<T>(untrack(options.defaultValue));
  const isControlled = () => options.value() !== undefined;
  const value = () => (isControlled() ? (options.value() as T) : internal());
  const set = (next: T) => {
    if (!untrack(isControlled)) setInternal(() => next);
  };
  return [value, set, isControlled];
}
