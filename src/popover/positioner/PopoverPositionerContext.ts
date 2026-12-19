// Port of packages/react/src/popover/positioner/PopoverPositionerContext.ts
// Solid: the context defaults to `null` (see PORTING.md). The value is the positioner's
// `useAnchorPositioning` result, whose fields are getters; `arrowRef` takes `null` explicitly
// (see PORTING.md), and `arrowStyles` is a Solid style object.
import { createContext, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { Side, Align } from '../../internals/useAnchorPositioning';
import type { PopupPositioningContext } from '../../utils/popups/types';

export interface PopoverPositionerContext {
  side: Side;
  align: Align;
  arrowRef: (element: Element | null) => void;
  arrowUncentered: boolean;
  arrowStyles: JSX.CSSProperties;
  context: PopupPositioningContext;
}

export const PopoverPositionerContext = createContext<PopoverPositionerContext | null>(null);

export function usePopoverPositionerContext() {
  const context = useContext(PopoverPositionerContext);
  if (!context) {
    throw new Error(
      'PopoverPositionerContext is missing. PopoverPositioner parts must be placed within <Popover.Positioner>.',
    );
  }
  return context;
}
