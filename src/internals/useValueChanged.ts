// Port of packages/react/src/internals/useValueChanged.ts
// Solid: `value` is an accessor; the layout effect becomes a two-phase `createEffect`.
import { createEffect, untrack, type Accessor } from 'solid-js';

export function useValueChanged<T>(value: Accessor<T>, onChange: (previousValue: T) => void) {
  const valueRef = { current: untrack(value) };

  createEffect(value, (nextValue) => {
    if (valueRef.current !== nextValue) {
      onChange(valueRef.current);
    }

    valueRef.current = nextValue;
  });
}
