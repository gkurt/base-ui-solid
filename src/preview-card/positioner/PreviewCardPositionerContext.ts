// Port of packages/react/src/preview-card/positioner/PreviewCardPositionerContext.ts
// Solid: the context defaults to `null` (see PORTING.md). The value forwards to the positioner's
// `useAnchorPositioning` result (getters).
import { createContext, useContext } from 'solid-js';
import type { UseAnchorPositioningReturnValue } from '../../internals/useAnchorPositioning';

export type PreviewCardPositionerContext = Pick<
  UseAnchorPositioningReturnValue,
  'side' | 'align' | 'arrowRef' | 'arrowUncentered' | 'arrowStyles'
>;

export const PreviewCardPositionerContext = createContext<PreviewCardPositionerContext | null>(null);

export function usePreviewCardPositionerContext() {
  const context = useContext(PreviewCardPositionerContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'PreviewCardPositionerContext is missing. PreviewCardPositioner parts must be placed within <PreviewCard.Positioner>.',
    );
  }
  return context;
}
