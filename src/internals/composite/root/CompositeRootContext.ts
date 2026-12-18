// Port of packages/react/src/internals/composite/root/CompositeRootContext.ts
// Solid: `highlightedIndex` and `highlightItemOnHover` are getters on the value `CompositeRoot`
// provides, so items read them lazily and never destructure them at setup. The context defaults
// to `null`: Solid 2 throws when reading a context whose default is `undefined` without a
// provider, and `useCompositeRootContext(true)` must return `undefined` there, as upstream.
import { createContext, useContext } from 'solid-js';

export interface CompositeRootContext {
  highlightedIndex: number;
  onHighlightedIndexChange: (index: number, shouldScrollIntoView?: boolean) => void;
  highlightItemOnHover: boolean;
  /**
   * Makes it possible to control composite components using events that don't originate from their children.
   * For example, a Menubar with detached triggers may define its Menu.Root outside of CompositeRoot.
   * Keyboard events that occur within this menu won't normally be captured by the CompositeRoot,
   * so they need to be forwarded manually using this function.
   */
  relayKeyboardEvent: (event: KeyboardEvent) => void;
  /**
   * Moves the tab stop back to the active item, or off an item that became disabled.
   * Call it when an item's active or disabled state changes after mount.
   */
  syncTabStop: () => void;
}

export const CompositeRootContext = createContext<CompositeRootContext | null>(null);

export function useCompositeRootContext(optional: true): CompositeRootContext | undefined;
export function useCompositeRootContext(optional?: false): CompositeRootContext;
export function useCompositeRootContext(optional?: boolean) {
  const context = useContext(CompositeRootContext) ?? undefined;
  if (context === undefined && !optional) {
    throw new Error(
      'CompositeRootContext is missing. Composite parts must be placed within <Composite.Root>.',
    );
  }

  return context;
}
