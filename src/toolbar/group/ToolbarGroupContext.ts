// Port of packages/react/src/toolbar/group/ToolbarGroupContext.ts
// Solid: the context value is a static object with getters.
import { createContext, useContext } from 'solid-js';

export interface ToolbarGroupContext {
  disabled: boolean;
}

export const ToolbarGroupContext = createContext<ToolbarGroupContext | null>(null);

export function useToolbarGroupContext(): ToolbarGroupContext | undefined {
  return useContext(ToolbarGroupContext) ?? undefined;
}
