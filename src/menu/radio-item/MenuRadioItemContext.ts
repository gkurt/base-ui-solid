// Port of packages/react/src/menu/radio-item/MenuRadioItemContext.ts
//
// Solid: the context defaults to `null` (see PORTING.md); the value is the item's state, a getter
// object.
import { createContext, useContext } from 'solid-js';

export interface MenuRadioItemContext {
  checked: boolean;
  highlighted: boolean;
  disabled: boolean;
}

export const MenuRadioItemContext = createContext<MenuRadioItemContext | null>(null);

export function useMenuRadioItemContext() {
  const context = useContext(MenuRadioItemContext);
  if (context === null) {
    throw new Error(
      'MenuRadioItemContext is missing. MenuRadioItem parts must be placed within <Menu.RadioItem>.',
    );
  }

  return context;
}
