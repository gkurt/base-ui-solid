// Port of packages/react/src/popover/utils/closePart.tsx
// Solid: the context defaults to `null` (see PORTING.md); `hasClosePart` is an accessor, and the
// layout effect that registers a close part becomes `onSettled`.
import { createContext, onSettled, useContext } from 'solid-js';
import { signal } from '../../base-utils/signal';

export const ClosePartContext = createContext<(() => () => void) | null>(null);

export function useClosePartCount() {
  const [closePartCount, setClosePartCount] = signal(0);

  const register = () => {
    setClosePartCount((count) => count + 1);
    return () => setClosePartCount((count) => count - 1);
  };

  return { register, hasClosePart: () => closePartCount() > 0 };
}

export function useClosePartRegistration() {
  const register = useContext(ClosePartContext);

  onSettled(() => register?.());
}
