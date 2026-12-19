// Port of packages/react/src/tooltip/portal/TooltipPortalContext.ts
// Solid: the context defaults to `null` (see PORTING.md), and the value is an accessor, so
// `keepMounted` can change without remounting the portal's content.
import { createContext, useContext, type Accessor } from 'solid-js';

export const TooltipPortalContext = createContext<Accessor<boolean> | null>(null);

export function useTooltipPortalContext() {
  const value = useContext(TooltipPortalContext) ?? undefined;
  if (value === undefined) {
    throw new Error('<Tooltip.Portal> is missing.');
  }
  return value;
}
