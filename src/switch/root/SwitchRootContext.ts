// Port of packages/react/src/switch/root/SwitchRootContext.ts
// Solid: `createContext<T | null>(null)`, read with `?? undefined`. The value is the root's state,
// an object with getters (read it lazily).
import { createContext, useContext } from 'solid-js';
import type { SwitchRootState } from './SwitchRoot';

export type SwitchRootContext = SwitchRootState;

export const SwitchRootContext = createContext<SwitchRootContext | null>(null);

export function useSwitchRootContext() {
  const context = useContext(SwitchRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'SwitchRootContext is missing. Switch parts must be placed within <Switch.Root>.',
    );
  }

  return context;
}
