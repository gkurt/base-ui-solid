// Port of packages/react/src/collapsible/root/CollapsibleRootContext.ts
// Solid: the context value is the static object returned by `useCollapsibleRoot` (getters).
import { createContext, useContext } from 'solid-js';
import type { UseCollapsibleRootReturnValue } from './useCollapsibleRoot';

export type CollapsibleRootContext = UseCollapsibleRootReturnValue;

export const CollapsibleRootContext = createContext<CollapsibleRootContext | null>(null);

export function useCollapsibleRootContext() {
  const context = useContext(CollapsibleRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'CollapsibleRootContext is missing. Collapsible parts must be placed within <Collapsible.Root>.',
    );
  }

  return context;
}
