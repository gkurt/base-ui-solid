// Port of packages/react/src/menu/positioner/MenuPositionerContext.ts
//
// Solid: the context defaults to `null` (see PORTING.md); the value is a getter object.
import { createContext, useContext } from 'solid-js';
import type { UseAnchorPositioningReturnValue } from '../../internals/useAnchorPositioning';

export type MenuPositionerContext = Pick<
  UseAnchorPositioningReturnValue,
  'side' | 'align' | 'arrowRef' | 'arrowUncentered' | 'arrowStyles' | 'context'
>;

export const MenuPositionerContext = createContext<MenuPositionerContext | null>(null);

export function useMenuPositionerContext() {
  const context = useContext(MenuPositionerContext);
  if (context === null) {
    throw new Error(
      'MenuPositionerContext is missing. MenuPositioner parts must be placed within <Menu.Positioner>.',
    );
  }
  return context;
}
