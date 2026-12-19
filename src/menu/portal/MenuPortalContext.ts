// Port of packages/react/src/menu/portal/MenuPortalContext.ts
//
// Solid: the context defaults to `null` (see PORTING.md) and holds an accessor of `keepMounted`, so
// the static value follows the prop.
import { createContext, useContext, type Accessor } from 'solid-js';

export const MenuPortalContext = createContext<Accessor<boolean> | null>(null);

export function useMenuPortalContext() {
  const value = useContext(MenuPortalContext);
  if (value === null) {
    throw new Error('<Menu.Portal> is missing.');
  }
  return value;
}
