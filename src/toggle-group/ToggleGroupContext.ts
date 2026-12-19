// Port of packages/react/src/toggle-group/ToggleGroupContext.ts
// Solid: the context value is a static object with getters (PORTING.md); the context is optional,
// so its default is `null`.
import { createContext, useContext } from 'solid-js';
import type { BaseUIChangeEventDetails } from '../internals/createBaseUIEventDetails';
import type { BaseUIEventReasons } from '../internals/reasons';

export interface ToggleGroupContext<Value> {
  value: readonly Value[];
  setGroupValue: (
    newValue: Value,
    nextPressed: boolean,
    eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
  ) => void;
  disabled: boolean;
  /**
   * Indicates whether the value has been initialized via `value` or `defaultValue` props.
   * Used to determine if Toggle should warn users about data inconsistency problems.
   */
  isValueInitialized: boolean;
}

export const ToggleGroupContext = createContext<ToggleGroupContext<any> | null>(null);

export function useToggleGroupContext<Value>() {
  return (useContext(ToggleGroupContext) ?? undefined) as ToggleGroupContext<Value> | undefined;
}
