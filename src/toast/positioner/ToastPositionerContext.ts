// Port of packages/react/src/toast/positioner/ToastPositionerContext.ts
// Solid: the context defaults to `null` (see PORTING.md); the value forwards to the positioning
// result through getters.
import { createContext, useContext } from 'solid-js';
import type { UseAnchorPositioningReturnValue } from '../../internals/useAnchorPositioning';

export type ToastPositionerContext = Pick<
  UseAnchorPositioningReturnValue,
  'side' | 'align' | 'arrowRef' | 'arrowUncentered' | 'arrowStyles'
>;

export const ToastPositionerContext = createContext<ToastPositionerContext | null>(null);

export function useToastPositionerContext() {
  const context = useContext(ToastPositionerContext);
  if (context == null) {
    throw new Error(
      'ToastPositionerContext is missing. ToastPositioner parts must be placed within <Toast.Positioner>.',
    );
  }
  return context;
}
