// Port of packages/react/src/select/positioner/SelectPositionerContext.ts
// Solid: the context value is a static object whose changing fields are getters.
import { createContext, useContext } from 'solid-js';
import type { Side, UseAnchorPositioningReturnValue } from '../../internals/useAnchorPositioning';

type SetStateAction<T> = T | ((prev: T) => T);

export interface SelectPositionerContext extends Omit<UseAnchorPositioningReturnValue, 'side'> {
  side: 'none' | Side;
  alignItemWithTriggerActive: boolean;
  setControlledAlignItemWithTrigger: (action: SetStateAction<boolean>) => void;
}

export const SelectPositionerContext = createContext<SelectPositionerContext | null>(null);

export function useSelectPositionerContext() {
  const context = useContext(SelectPositionerContext);
  if (!context) {
    throw new Error(
      'SelectPositionerContext is missing. SelectPositioner parts must be placed within <Select.Positioner>.',
    );
  }
  return context;
}
