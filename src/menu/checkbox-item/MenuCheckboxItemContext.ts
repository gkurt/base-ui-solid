// Port of packages/react/src/menu/checkbox-item/MenuCheckboxItemContext.ts
//
// Solid: the context defaults to `null` (see PORTING.md); the value is the item's state, a getter
// object.
import { createContext, useContext } from 'solid-js';

export interface MenuCheckboxItemContext {
  checked: boolean;
  highlighted: boolean;
  disabled: boolean;
}

export const MenuCheckboxItemContext = createContext<MenuCheckboxItemContext | null>(null);

export function useMenuCheckboxItemContext() {
  const context = useContext(MenuCheckboxItemContext);
  if (context === null) {
    throw new Error(
      'MenuCheckboxItemContext is missing. MenuCheckboxItem parts must be placed within <Menu.CheckboxItem>.',
    );
  }

  return context;
}
