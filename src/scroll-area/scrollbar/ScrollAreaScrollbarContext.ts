// Port of packages/react/src/scroll-area/scrollbar/ScrollAreaScrollbarContext.ts
import { createContext, useContext } from 'solid-js';

export type ScrollAreaScrollbarContext = 'horizontal' | 'vertical';

export const ScrollAreaScrollbarContext = createContext<ScrollAreaScrollbarContext | null>(null);

export function useScrollAreaScrollbarContext() {
  const context = useContext(ScrollAreaScrollbarContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'ScrollAreaScrollbarContext is missing. ScrollAreaScrollbar parts must be placed within <ScrollArea.Scrollbar>.',
    );
  }
  return context;
}
