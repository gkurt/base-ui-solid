// Port of packages/react/src/toolbar/root/ToolbarRootContext.ts
// Solid: the context value is a static object with getters.
import { createContext, useContext } from 'solid-js';
import type { Orientation } from '../../internals/types';

export interface ToolbarRootContext {
  disabled: boolean;
  orientation: Orientation;
}

export const ToolbarRootContext = createContext<ToolbarRootContext | null>(null);

export function useToolbarRootContext(optional?: false): ToolbarRootContext;
export function useToolbarRootContext(optional: true): ToolbarRootContext | undefined;
export function useToolbarRootContext(optional?: boolean) {
  const context = useContext(ToolbarRootContext) ?? undefined;
  if (context === undefined && !optional) {
    throw new Error(
      'ToolbarRootContext is missing. Toolbar parts must be placed within <Toolbar.Root>.',
    );
  }

  return context;
}
