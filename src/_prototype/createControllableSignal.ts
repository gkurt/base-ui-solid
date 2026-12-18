import { untrack, type Accessor } from 'solid-js';
import { signal } from '../base-utils/signal';

/**
 * Equivalent of Base UI's `useControlled`: reads from the controlled prop when it's defined,
 * falls back to internal state otherwise. The setter only touches internal state; components
 * call the `on*Change` callback themselves (so it can be canceled via event details).
 *
 * Solid 2.0: writes become visible after the next flush, so code that needs the new value
 * right after setting should use the value it just computed rather than re-reading.
 */
export function createControllableSignal<T>(options: {
  value: () => T | undefined;
  defaultValue: () => T;
}): [Accessor<T>, (next: T) => void, Accessor<boolean>] {
  const [internal, setInternal] = signal<{ v: T }>({ v: untrack(options.defaultValue) });
  const isControlled = () => options.value() !== undefined;
  const value = () => (isControlled() ? (options.value() as T) : internal().v);
  const set = (next: T) => {
    if (!untrack(isControlled)) setInternal({ v: next });
  };
  return [value, set, isControlled];
}
