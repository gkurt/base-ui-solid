// Port of packages/react/src/navigation-menu/list/NavigationMenuDismissContext.ts
// Solid: the context defaults to `null` (see PORTING.md) and holds an accessor, since the List's
// dismiss props follow the active trigger's store (upstream re-provides the value).
import { createContext, useContext, type Accessor } from 'solid-js';
import type { ElementProps } from '../../utils/popups/types';

export const NavigationMenuDismissContext = createContext<Accessor<
  ElementProps | undefined
> | null>(null);

export function useNavigationMenuDismissContext(): Accessor<ElementProps | undefined> | undefined {
  return useContext(NavigationMenuDismissContext) ?? undefined;
}
