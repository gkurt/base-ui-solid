// Port of packages/react/src/scroll-area/root/ScrollAreaRootContext.ts
// Solid: the context value is a static object with getters; refs are `{ current }` objects.
import { createContext, useContext } from 'solid-js';
import type { HiddenState, OverflowEdges, Size, ScrollAreaRootState } from './ScrollAreaRoot';

type SetStateAction<T> = T | ((prev: T) => T);
type Dispatch<T> = (value: SetStateAction<T>) => void;
type RefObject<T> = { current: T };

export interface ScrollAreaRootContext {
  cornerSize: Size;
  setCornerSize: Dispatch<Size>;
  thumbSize: Size;
  setThumbSize: Dispatch<Size>;
  hasMeasuredScrollbar: boolean;
  setHasMeasuredScrollbar: Dispatch<boolean>;
  touchModality: boolean;
  hovering: boolean;
  setHovering: Dispatch<boolean>;
  scrollingX: boolean;
  scrollingY: boolean;
  viewportRef: RefObject<HTMLDivElement | null>;
  scrollbarYRef: RefObject<HTMLDivElement | null>;
  thumbYRef: RefObject<HTMLDivElement | null>;
  scrollbarXRef: RefObject<HTMLDivElement | null>;
  thumbXRef: RefObject<HTMLDivElement | null>;
  cornerRef: RefObject<HTMLDivElement | null>;
  handlePointerDown: (event: PointerEvent) => void;
  handlePointerMove: (event: PointerEvent) => void;
  handlePointerUp: (event: PointerEvent) => void;
  handleScroll: (viewportEl: HTMLElement) => void;
  disableViewportSnap: () => void;
  rootId: string | undefined;
  hiddenState: HiddenState;
  setHiddenState: Dispatch<HiddenState>;
  setOverflowEdges: Dispatch<OverflowEdges>;
  viewportState: ScrollAreaRootState;
  overflowEdgeThreshold: {
    xStart: number;
    xEnd: number;
    yStart: number;
    yEnd: number;
  };
}

export const ScrollAreaRootContext = createContext<ScrollAreaRootContext | null>(null);

export function useScrollAreaRootContext() {
  const context = useContext(ScrollAreaRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'ScrollAreaRootContext is missing. ScrollArea parts must be placed within <ScrollArea.Root>.',
    );
  }
  return context;
}
