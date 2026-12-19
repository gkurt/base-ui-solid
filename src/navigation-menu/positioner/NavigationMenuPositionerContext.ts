// Port of packages/react/src/navigation-menu/positioner/NavigationMenuPositionerContext.ts
// Solid: the context defaults to `null` (see PORTING.md). The value reads through to
// `useAnchorPositioning`'s getters. `popupSizeRef` also takes `null`, which the popup passes when
// it unmounts (Solid never calls refs with `null`).
import { createContext, useContext } from 'solid-js';
import type { UseAnchorPositioningReturnValue } from '../../internals/useAnchorPositioning';

export interface NavigationMenuPositionerContext extends UseAnchorPositioningReturnValue {
  /**
   * Connects the popup to the positioner's size transitions.
   */
  popupSizeRef: (element: HTMLElement | null) => void;
}

export const NavigationMenuPositionerContext =
  createContext<NavigationMenuPositionerContext | null>(null);

export function useNavigationMenuPositionerContext(
  optional: true,
): NavigationMenuPositionerContext | undefined;
export function useNavigationMenuPositionerContext(
  optional?: false,
): NavigationMenuPositionerContext;
export function useNavigationMenuPositionerContext(optional = false) {
  const context = useContext(NavigationMenuPositionerContext);
  if (!context && !optional) {
    throw new Error(
      'NavigationMenuPositionerContext is missing. NavigationMenuPositioner parts must be placed within <NavigationMenu.Positioner>.',
    );
  }
  return context ?? undefined;
}
