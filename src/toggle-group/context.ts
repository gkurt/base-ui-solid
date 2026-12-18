import { createContext, useContext, type Accessor } from 'solid-js';
import type { createComposite } from '../utils';

export interface ToggleGroupContextValue {
  value: Accessor<readonly string[]>;
  disabled: Accessor<boolean>;
  toggle(value: string, pressed: boolean, event: Event): void;
  composite: ReturnType<typeof createComposite>;
}
export const ToggleGroupContext = createContext<ToggleGroupContextValue | null>(null);
export const useToggleGroupContext = () => useContext(ToggleGroupContext) ?? undefined;
