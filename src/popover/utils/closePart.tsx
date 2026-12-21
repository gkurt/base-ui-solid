// Port of packages/react/src/popover/utils/closePart.tsx
// Solid: the context defaults to `null` (see PORTING.md), and the layout effect that registers a
// close part becomes `onSettled`.
import { createContext, onSettled, useContext } from 'solid-js';

export const ClosePartContext = createContext<(() => () => void) | null>(null);

export function useClosePartRegistration() {
  const register = useContext(ClosePartContext);

  onSettled(() => register?.());
}
