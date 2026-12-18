import { createContext, useContext, type Accessor } from 'solid-js';
import type { createComposite } from '../utils';

export interface RadioGroupContextValue {
  value: Accessor<unknown>;
  select(value: unknown, event: Event): void;
  disabled: Accessor<boolean>;
  readOnly: Accessor<boolean>;
  required: Accessor<boolean>;
  name: Accessor<string | undefined>;
  composite: ReturnType<typeof createComposite>;
  registerValue(el: HTMLElement, value: unknown): void;
  touched(): void;
}
export const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);
export const useRadioGroupContext = () => useContext(RadioGroupContext) ?? undefined;
