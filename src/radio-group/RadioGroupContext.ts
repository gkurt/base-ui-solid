// Port of packages/react/src/radio-group/RadioGroupContext.ts
// Solid: `createContext<T | null>(null)`, read with `?? undefined`. The values that change are
// getters on the value `<RadioGroup>` provides (read them lazily); functions are stable.
import { createContext, useContext } from 'solid-js';
import type { UseFieldValidationReturnValue } from '../field/root/useFieldValidation';
import type { BaseUIChangeEventDetails } from '../internals/createBaseUIEventDetails';
import type { BaseUIEventReasons } from '../internals/reasons';

type SetStateAction<T> = T | ((prev: T) => T);
type Dispatch<A> = (value: A) => void;

export interface RadioGroupContext<Value> {
  disabled: boolean | undefined;
  readOnly: boolean | undefined;
  required: boolean | undefined;
  form: string | undefined;
  name: string | undefined;
  checkedValue: Value | undefined;
  setCheckedValue: (
    value: Value,
    eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
  ) => void;
  touched: boolean;
  setTouched: Dispatch<SetStateAction<boolean>>;
  validation?: UseFieldValidationReturnValue | undefined;
  /**
   * Solid: the return type names the cleanup the radio runs when its input unmounts (React runs
   * it as a ref cleanup).
   */
  registerInputRef: (element: HTMLInputElement | null) => void | (() => void);
}

export const RadioGroupContext = createContext<RadioGroupContext<any> | null>(null);

export function useRadioGroupContext() {
  return useContext(RadioGroupContext) ?? undefined;
}
