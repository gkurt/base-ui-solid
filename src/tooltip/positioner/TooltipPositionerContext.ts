// Port of packages/react/src/tooltip/positioner/TooltipPositionerContext.ts
// Solid: the context defaults to `null` (see PORTING.md). The value forwards to the positioner's
// `useAnchorPositioning` result (getters).
import { createContext, useContext } from 'solid-js';
import type { UseAnchorPositioningReturnValue } from '../../internals/useAnchorPositioning';

export type TooltipPositionerContext = Pick<
  UseAnchorPositioningReturnValue,
  'side' | 'align' | 'arrowRef' | 'arrowUncentered' | 'arrowStyles'
>;

export const TooltipPositionerContext = createContext<TooltipPositionerContext | null>(null);

export function useTooltipPositionerContext() {
  const context = useContext(TooltipPositionerContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'TooltipPositionerContext is missing. TooltipPositioner parts must be placed within <Tooltip.Positioner>.',
    );
  }
  return context;
}
