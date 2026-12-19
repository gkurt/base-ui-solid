// Port of packages/react/src/scroll-area/viewport/ScrollAreaViewportContext.ts
import { createContext, useContext } from 'solid-js';

/**
 * Recomputes the scrollbar measurements from the viewport's current geometry.
 */
export type ScrollAreaViewportContext = () => void;

export const ScrollAreaViewportContext = createContext<ScrollAreaViewportContext | null>(null);

export function useScrollAreaViewportContext() {
  const context = useContext(ScrollAreaViewportContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'ScrollAreaViewportContext missing. ScrollAreaViewport parts must be placed within <ScrollArea.Viewport>.',
    );
  }
  return context;
}
