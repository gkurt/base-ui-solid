// Port of packages/react/src/menu/radio-group/MenuRadioGroupContext.ts
//
// Solid: the context defaults to `null` (see PORTING.md); `value` and `disabled` are getters on
// a static object.
import { createContext, useContext } from 'solid-js';
import type { MenuRoot } from '../root/MenuRoot';

export interface MenuRadioGroupContext {
  value: any;
  setValue: (newValue: any, eventDetails: MenuRoot.ChangeEventDetails) => void;
  disabled: boolean;
}

export const MenuRadioGroupContext = createContext<MenuRadioGroupContext | null>(null);

export function useMenuRadioGroupContext() {
  const context = useContext(MenuRadioGroupContext);
  if (context === null) {
    throw new Error(
      'MenuRadioGroupContext is missing. MenuRadioGroup parts must be placed within <Menu.RadioGroup>.',
    );
  }

  return context;
}
