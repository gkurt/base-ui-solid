// Port of packages/react/src/combobox/portal/ComboboxPortalContext.tsx
// Solid: the context holds an accessor of `keepMounted`, and defaults to `null` (see PORTING.md).
import { createContext, useContext, type Accessor } from 'solid-js';

export const ComboboxPortalContext = createContext<Accessor<boolean> | null>(null);

export function useComboboxPortalContext() {
  const context = useContext(ComboboxPortalContext);
  if (context === null) {
    throw new Error('<Combobox.Portal> is missing.');
  }
  return context;
}
