// Port of packages/react/src/combobox/item/ComboboxItemContext.ts
// Solid: the context holds an accessor of whether the item is selected, since context values are
// fixed for a provider's lifetime.
import { createContext, useContext, type Accessor } from 'solid-js';

export const ComboboxItemContext = createContext<Accessor<boolean> | null>(null);

export function useComboboxItemContext() {
  const context = useContext(ComboboxItemContext);
  if (context === null) {
    throw new Error(
      'ComboboxItemContext is missing. ComboboxItem parts must be placed within <Combobox.Item>.',
    );
  }
  return context;
}
