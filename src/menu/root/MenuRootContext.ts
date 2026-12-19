// Port of packages/react/src/menu/root/MenuRootContext.ts
//
// Solid: contexts default to `null` (see PORTING.md). The context value is a static object;
// `generatedPopupId` is a getter.
import { createContext, useContext } from 'solid-js';
import type { MenuStore } from '../store/MenuStore';
import type { MenuParent, MenuRoot } from './MenuRoot';

export interface MenuRootContext<Payload = unknown> {
  store: MenuStore<Payload>;
  parent: MenuParent;
  orientation: MenuRoot.Orientation;
  loopFocus: boolean;
  /** Whether arrow keys can step from either end of the list back to a virtual focus owner. */
  allowEscape: boolean;
  generatedPopupId: string | undefined;
  /** Records the id the popup rendered with, when it differs from `generatedPopupId`. */
  setRenderedPopupId: (id: string | undefined) => void;
  virtualFocus: boolean;
  parentVirtualFocus: boolean;
  /** Re-emits `onItemHighlighted` after the item registry settles. */
  syncHighlightedItem: () => void;
}

export const MenuRootContext = createContext<MenuRootContext | null>(null);

// The store syncs `disabled` in a layout effect, one commit late. The trigger reads this instead
// so it is enabled before effects in the commit that re-enables the menu try to focus it.
// Solid: the store reads the prop in the same flush; the context still carries it, as upstream.
// The value is an accessor so the static context follows the prop.
export const MenuDisabledContext = createContext<() => boolean>(() => false);

export function useMenuRootContext(optional?: false): MenuRootContext;
export function useMenuRootContext(optional: true): MenuRootContext | undefined;
export function useMenuRootContext(optional?: boolean) {
  const context = useContext(MenuRootContext) ?? undefined;
  if (context === undefined && !optional) {
    throw new Error('MenuRootContext is missing. Menu parts must be placed within <Menu.Root>.');
  }

  return context;
}
