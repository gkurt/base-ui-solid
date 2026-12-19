// Port of packages/react/src/navigation-menu/item/NavigationMenuItemContext.ts
// Solid: the context defaults to `null` (see PORTING.md); `value` is a getter on a static object.
import { createContext, useContext } from 'solid-js';

export interface NavigationMenuItemContextValue {
  value: any;
}

export const NavigationMenuItemContext = createContext<NavigationMenuItemContextValue | null>(
  null,
);

export function useNavigationMenuItemContext() {
  const value = useContext(NavigationMenuItemContext);
  if (!value) {
    throw new Error('NavigationMenuItem parts must be used within a <NavigationMenu.Item>.');
  }
  return value;
}
