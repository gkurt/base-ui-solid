// Port of packages/react/src/toast/root/ToastRootContext.ts
// Solid: the context defaults to `null` (see PORTING.md). The value is a static object whose
// changing fields (`toast`, `visibleIndex`, `expanded`) are getters.
import { createContext, useContext } from 'solid-js';
import type { ToastObject } from '../useToastManager';

type SetStateAction<T> = T | ((prev: T) => T);

export interface ToastRootContext {
  toast: ToastObject<any>;
  setTitleId: (value: SetStateAction<string | undefined>) => void;
  setDescriptionId: (value: SetStateAction<string | undefined>) => void;
  visibleIndex: number;
  expanded: boolean;
  recalculateHeight: (flushSync?: boolean) => void;
}

export const ToastRootContext = createContext<ToastRootContext | null>(null);

export function useToastRootContext(): ToastRootContext {
  const context = useContext(ToastRootContext);
  if (!context) {
    throw new Error('ToastRootContext is missing. Toast parts must be used within <Toast.Root>.');
  }
  return context as ToastRootContext;
}
