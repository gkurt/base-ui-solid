// Port of packages/react/src/internals/useValueChanged.ts
// Solid: `value` is an accessor; the layout effect becomes a two-phase `createEffect`. Its apply
// reads the value untracked instead of taking the compute's result: `onChange` runs side effects
// of the change (validation that reads the control's DOM validity, focus moves, user callbacks),
// not a copy of the value, so Solid reports the readers they re-run as the cost of the side
// effect (`info`) rather than as derivable state (EFFECT_RELAY_TEAR).
import { createEffect, untrack, type Accessor } from 'solid-js';

export function useValueChanged<T>(value: Accessor<T>, onChange: (previousValue: T) => void) {
  const valueRef = { current: untrack(value) };

  createEffect(value, () => {
    const nextValue = untrack(value);
    if (valueRef.current !== nextValue) {
      onChange(valueRef.current);
    }

    valueRef.current = nextValue;
  });
}
