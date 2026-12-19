// Port of packages/react/src/checkbox/root/CheckboxRootContext.ts
// Solid: `createContext<T | null>(null)`, read with `?? undefined`. The value is the root's state,
// an object with getters (read it lazily).
import { createContext, useContext } from 'solid-js';
import type { CheckboxRootState } from './CheckboxRoot';

export type CheckboxRootContext = CheckboxRootState;

export const CheckboxRootContext = createContext<CheckboxRootContext | null>(null);

export function useCheckboxRootContext() {
  const context = useContext(CheckboxRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'CheckboxRootContext is missing. Checkbox parts must be placed within <Checkbox.Root>.',
    );
  }

  return context;
}
