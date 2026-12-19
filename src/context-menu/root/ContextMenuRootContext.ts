// Port of packages/react/src/context-menu/root/ContextMenuRootContext.ts
//
// Solid: only this context file is ported, for the menu's `MenuParent` type and its context-menu
// branches. `ContextMenuRoot` is not ported yet, so its change event details are typed through
// `MenuRoot`'s (upstream: `ContextMenuRoot.ChangeEventDetails`, an alias of them). The context
// defaults to `null` (see PORTING.md); `anchor` is a getter on a static object.
import { createContext, useContext } from 'solid-js';
import type { MenuRoot } from '../../menu/root/MenuRoot';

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
      setOpen: (nextOpen: boolean, eventDetails: MenuRoot.ChangeEventDetails) => void;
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
