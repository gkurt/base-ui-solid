// Port of packages/react/src/navigation-menu/portal/NavigationMenuPortalContext.ts
// Solid: the context defaults to `null` (see PORTING.md), and the value is an accessor, so
// `keepMounted` can change without remounting the portal's content.
import { createContext, useContext, type Accessor } from 'solid-js';

export const NavigationMenuPortalContext = createContext<Accessor<boolean> | null>(null);

export function useNavigationMenuPortalContext() {
  const value = useContext(NavigationMenuPortalContext) ?? undefined;
  if (value === undefined) {
    throw new Error('<NavigationMenu.Portal> is missing.');
  }
  return value;
}
