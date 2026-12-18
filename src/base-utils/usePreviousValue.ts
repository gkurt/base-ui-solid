// Port of packages/utils/src/usePreviousValue.ts
// Solid: takes an accessor and returns one.
import { createMemo, type Accessor } from 'solid-js';

/**
 * Returns a previous value of its argument.
 * @param value Current value.
 * @returns Previous value, or null if there is no previous value.
 */
export function usePreviousValue<T>(value: Accessor<T>): Accessor<T | null> {
  const state = createMemo<{ current: T; previous: T | null }>((prev) => {
    const current = value();
    if (prev === undefined) {
      return { current, previous: null };
    }
    if (!Object.is(current, prev.current)) {
      return { current, previous: prev.current };
    }
    return prev;
  });

  return () => state().previous;
}
