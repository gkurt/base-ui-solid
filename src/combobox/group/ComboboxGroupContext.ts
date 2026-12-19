// Port of packages/react/src/combobox/group/ComboboxGroupContext.ts
// Solid: `createContext<T | null>(null)` (see PORTING.md); the setter is a signal setter.
import { createContext, useContext } from 'solid-js';

export const ComboboxGroupContext = createContext<
  ((value: string | undefined | ((prev: string | undefined) => string | undefined)) => void) | null
>(null);

export function useComboboxGroupContext() {
  const context = useContext(ComboboxGroupContext);
  if (context === null) {
    throw new Error(
      'ComboboxGroupContext is missing. ComboboxGroup parts must be placed within <Combobox.Group>.',
    );
  }
  return context;
}
