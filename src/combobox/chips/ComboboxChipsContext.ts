// Port of packages/react/src/combobox/chips/ComboboxChipsContext.ts
// Solid: `createContext<T | null>(null)`, read as `T | undefined` (see PORTING.md).
import { createContext, useContext } from 'solid-js';

export const ComboboxChipsContext = createContext<{
  current: Array<HTMLElement | null>;
} | null>(null);

export function useComboboxChipsContext() {
  return useContext(ComboboxChipsContext) ?? undefined;
}
