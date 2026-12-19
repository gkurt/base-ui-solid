// Port of packages/utils/src/useControlled.ts
// Solid: `controlled` is an accessor, the returned value is an accessor, and the setter keeps
// upstream's "ignore while controlled" rule. The mode is fixed at setup, as upstream.
import { createEffect, untrack, type Accessor } from 'solid-js';
import { error } from './error';
import { signal } from './signal';

export interface UseControlledProps<T = unknown> {
  /**
   * Holds the component value when it's controlled.
   */
  controlled: Accessor<T | undefined>;
  /**
   * The default value when uncontrolled, and the fallback if a controlled value later becomes `undefined`.
   */
  default: T | undefined;
  /**
   * The component name displayed in warnings.
   */
  name: string;
  /**
   * The name of the state variable displayed in warnings.
   */
  state?: string | undefined;
}

type SetStateAction<T> = T | ((prev: T) => T);

// A defined default guarantees a defined value. Otherwise, preserve `undefined`,
// including when callers pass an explicit generic argument.
export function useControlled<T = unknown>(
  props: Omit<UseControlledProps<T>, 'default'> & { default: T },
): [Accessor<T>, (value: SetStateAction<T>) => void];
export function useControlled<T = unknown>(
  props: UseControlledProps<T>,
): [Accessor<T | undefined>, (value: SetStateAction<T | undefined>) => void];
export function useControlled<T = unknown>(props: UseControlledProps<T>): [
  Accessor<T | undefined>,
  (value: SetStateAction<T | undefined>) => void,
] {
  const { controlled, default: defaultProp, name, state = 'value' } = props;
  // isControlled is fixed at setup, as it should never change.
  const isControlled = untrack(controlled) !== undefined;
  // Wrap the value so a function value is stored as-is instead of being called as an updater.
  const [valueState, setValue] = signal<{ v: T | undefined }>({ v: defaultProp });
  // Latest value written in this tick (Solid 2.0: signal writes are visible after a flush).
  let pending: { v: T | undefined } | undefined;
  // Keep the initial mode, but use the initial default if a controlled value disappears.
  // This preserves the defined-default overload while the mode-switch warning is emitted below.
  const value = () => {
    if (isControlled) {
      const c = controlled();
      if (c !== undefined) {
        return c;
      }
    }
    return valueState()!.v;
  };

  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => controlled() !== undefined,
      (nowControlled) => {
        if (isControlled !== nowControlled) {
          error(
            [
              `A component is changing the ${
                isControlled ? '' : 'un'
              }controlled ${state} state of ${name} to be ${isControlled ? 'un' : ''}controlled.`,
              'Elements should not switch from uncontrolled to controlled (or vice versa).',
              `Decide between using a controlled or uncontrolled ${name} ` +
                'element for the lifetime of the component.',
              "The nature of the state is determined during the first render. It's considered controlled if the value is not `undefined`.",
              'More info: https://fb.me/react-controlled-components',
            ].join('\n'),
          );
        }
      },
    );

    const defaultValue = defaultProp;

    // Solid: `default` is read once above; a caller that passes it as a getter (as a prop) is
    // tracked here, so a later change warns as upstream's `[defaultProp]` effect does.
    createEffect(
      () => props.default,
      (nextDefault) => {
        if (
          !isControlled &&
          serializeToDevModeString(defaultValue) !== serializeToDevModeString(nextDefault)
        ) {
          error(
            [
              `A component is changing the default ${state} state of an uncontrolled ${name} after being initialized. ` +
                `To suppress this warning opt to use a controlled ${name}.`,
            ].join('\n'),
          );
        }
      },
      { defer: true },
    );
  }

  const setValueIfUncontrolled = (newValue: SetStateAction<T | undefined>) => {
    if (!isControlled) {
      const previous = pending ? pending.v : untrack(valueState)!.v;
      const next =
        typeof newValue === 'function'
          ? (newValue as (prev: T | undefined) => T | undefined)(previous)
          : newValue;
      pending = { v: next };
      queueMicrotask(() => {
        pending = undefined;
      });
      setValue(pending);
    }
  };

  return [value, setValueIfUncontrolled];
}

function serializeToDevModeString(input: unknown) {
  let nextId = 0;
  const seen = new WeakMap<object, number>();

  try {
    const result = JSON.stringify(input, function replacer(key, value) {
      if (key === '_owner' && this != null && typeof this === 'object' && '$$typeof' in this) {
        return undefined;
      }

      if (typeof value === 'bigint') {
        return `__bigint__:${value}`;
      }

      if (value !== null && typeof value === 'object') {
        const id = seen.get(value);
        if (id !== undefined) {
          return `__object__:${id}`;
        }

        seen.set(value, nextId);
        nextId += 1;
      }

      return value;
    });

    return result ?? `__top__:${typeof input}`;
  } catch {
    return '__unserializable__';
  }
}
