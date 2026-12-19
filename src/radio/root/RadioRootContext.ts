// Port of packages/react/src/radio/root/RadioRootContext.ts
// Solid: `createContext<T | null>(null)`, read with `?? undefined`. The value is the root's state,
// an object with getters (read it lazily).
import { createContext, useContext } from 'solid-js';
import type { RadioRootState } from './RadioRoot';

export type RadioRootContext = RadioRootState;

export const RadioRootContext = createContext<RadioRootContext | null>(null);

export function useRadioRootContext() {
  const value = useContext(RadioRootContext) ?? undefined;
  if (value === undefined) {
    throw new Error('RadioRootContext is missing. Radio parts must be placed within <Radio.Root>.');
  }

  return value;
}
