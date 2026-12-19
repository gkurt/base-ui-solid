// Port of packages/react/src/context-menu/root/ContextMenuRootContext.ts
//
// Solid: the context defaults to `null` (see PORTING.md). The provider's value is a static object;
// `anchor` is a getter.
import { createContext, useContext } from 'solid-js';
import type { ContextMenuRoot } from './ContextMenuRoot';

export interface ContextMenuRootContext {
  anchor: { getBoundingClientRect: () => DOMRect };
  setAnchor: (
    value:
      | ContextMenuRootContext['anchor']
      | ((prev: ContextMenuRootContext['anchor']) => ContextMenuRootContext['anchor']),
  ) => void;
  backdropRef: { current: HTMLDivElement | null };
  internalBackdropRef: { current: HTMLDivElement | null };
  actionsRef: {
    current: {
      setOpen: (nextOpen: boolean, eventDetails: ContextMenuRoot.ChangeEventDetails) => void;
    } | null;
  };
  positionerRef: { current: HTMLElement | null };
  allowMouseUpTriggerRef: { current: boolean };
  initialCursorPointRef: { current: { x: number; y: number } | null };
  rootId: string | undefined;
}

export const ContextMenuRootContext = createContext<ContextMenuRootContext | null>(null);

export function useContextMenuRootContext(optional: false): ContextMenuRootContext;
export function useContextMenuRootContext(optional?: true): ContextMenuRootContext | undefined;
export function useContextMenuRootContext(optional = true) {
  const context = useContext(ContextMenuRootContext) ?? undefined;
  if (context === undefined && !optional) {
    throw new Error(
      'ContextMenuRootContext is missing. ContextMenu parts must be placed within <ContextMenu.Root>.',
    );
  }
  return context;
}
