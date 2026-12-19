// Port of packages/react/src/popover/portal/PopoverPortalContext.ts
// Solid: the context defaults to `null` (see PORTING.md), and the value is an accessor, so
// `keepMounted` can change without remounting the portal's content.
import { createContext, useContext, type Accessor } from 'solid-js';

export const PopoverPortalContext = createContext<Accessor<boolean> | null>(null);

export function usePopoverPortalContext() {
  const value = useContext(PopoverPortalContext) ?? undefined;
  if (value === undefined) {
    throw new Error('<Popover.Portal> is missing.');
  }
  return value;
}
