// Port of packages/react/src/checkbox-group/CheckboxGroupContext.ts
// Solid: `createContext<T | null>(null)`, read with `?? undefined`. `value`, `allValues` and
// `disabled` change over time, so `<CheckboxGroup>` provides them as getters (read them lazily).
import { createContext, useContext } from 'solid-js';
import type { UseFieldValidationReturnValue } from '../field/root/useFieldValidation';
import type { UseCheckboxGroupParentReturnValue } from './useCheckboxGroupParent';
import type { LabelableContext } from '../internals/labelable-provider/LabelableContext';

export interface CheckboxGroupContext {
  value: string[];
  allValues: string[] | undefined;
  parent: UseCheckboxGroupParentReturnValue;
  disabled: boolean;
  validation: UseFieldValidationReturnValue;
  /**
   * `registerControlId` of the labelable scope the group renders in. A checkbox seeing the same
   * function shares that scope, so the group, not the checkbox, is the field's control.
   */
  registerControlId: LabelableContext['registerControlId'];
}

export const CheckboxGroupContext = createContext<CheckboxGroupContext | null>(null);

export function useCheckboxGroupContext() {
  return useContext(CheckboxGroupContext) ?? undefined;
}
