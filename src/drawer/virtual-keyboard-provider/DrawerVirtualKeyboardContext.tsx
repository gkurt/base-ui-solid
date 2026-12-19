// Port of packages/react/src/drawer/virtual-keyboard-provider/DrawerVirtualKeyboardContext.tsx
// Solid: the context defaults to `null` (see PORTING.md); handlers receive native events.
import { createContext, useContext } from 'solid-js';

export interface DrawerVirtualKeyboardContext {
  onTouchStart: (event: TouchEvent) => void;
  // Driven by the viewport's native `touchmove` listener so it still fires when the
  // swipe gesture claims the event with `stopPropagation()`.
  onTouchMove: (event: TouchEvent) => void;
  onTouchEnd: (event: TouchEvent) => void;
  onTouchCancel: () => void;
}

export const DrawerVirtualKeyboardContext = createContext<DrawerVirtualKeyboardContext | null>(
  null,
);

export function useDrawerVirtualKeyboardContext() {
  return useContext(DrawerVirtualKeyboardContext) ?? undefined;
}
