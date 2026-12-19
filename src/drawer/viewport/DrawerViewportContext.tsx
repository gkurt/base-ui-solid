// Port of packages/react/src/drawer/viewport/DrawerViewportContext.tsx
// Solid: the value is a static object; `swiping` and `swipeStrength` are getters.
import { createContext, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

interface DrawerViewportContextValue {
  swiping: boolean;
  getDragStyles: () => JSX.CSSProperties;
  swipeStrength: number | null;
  setSwipeDismissed: (dismissed: boolean) => void;
}

export const DrawerViewportContext = createContext<DrawerViewportContextValue | null>(null);

export function useDrawerViewportContext() {
  return useContext(DrawerViewportContext);
}
