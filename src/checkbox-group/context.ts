import { createContext, useContext, type Accessor } from 'solid-js';

export interface CheckboxGroupContextValue {
  value: Accessor<readonly string[]>;
  allValues: Accessor<readonly string[] | undefined>;
  disabled: Accessor<boolean>;
  setItem(value: string, checked: boolean, event: Event): void;
  setAll(checked: boolean, event: Event): void;
}
export const CheckboxGroupContext = createContext<CheckboxGroupContextValue | null>(null);
export const useCheckboxGroupContext = () => useContext(CheckboxGroupContext) ?? undefined;
