// Port of packages/react/src/utils/popups/tree/PopupTree.tsx
//
// Solid: contexts default to `null` (see PORTING.md). `useRegisterPopupNode` takes an accessor for
// the id; the layout effect becomes a two-phase effect.
import { createContext, createEffect, useContext, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useId } from '../../../base-utils/useId';
import { PopupTreeRegistry } from './PopupTreeRegistry';

const PopupTreeNodeContext = createContext<string | null | undefined>(null);
/**
 * Provides a popup tree the caller owns, such as a menu that moves between trees.
 */
export const PopupTreeContext = createContext<PopupTreeRegistry | null>(null);

/**
 * Returns the parent node id for nested floating elements, if available.
 * Returns `null` for top-level floating elements.
 */
export const usePopupParentNodeId = (): string | null => useContext(PopupTreeNodeContext) || null;

/**
 * Returns the nearest popup tree, if available.
 */
export const usePopupTree = (): PopupTreeRegistry | null => useContext(PopupTreeContext);

/**
 * Registers a node into the `PopupTree`, returning its id.
 * @see https://floating-ui.com/docs/FloatingTree
 */
export function usePopupNodeId(): string | undefined {
  const id = useId();
  useRegisterPopupNode(id);
  return id();
}

/**
 * Registers a node with the given id into the `PopupTree`, under the node this hook renders in.
 *
 * Solid: `id` is an accessor.
 */
export function useRegisterPopupNode(id: Accessor<string | undefined>): void {
  const tree = usePopupTree();
  const parentId = usePopupParentNodeId();

  createEffect(id, (nodeId) => {
    if (!nodeId) {
      return undefined;
    }

    const node = { id: nodeId, parentId };
    tree?.addNode(node);
    return () => {
      tree?.removeNode(node);
    };
  });
}

export interface PopupTreeNodeProps {
  children?: JSX.Element;
  id: string | undefined;
}

/**
 * Provides parent node context for nested floating elements.
 * @see https://floating-ui.com/docs/FloatingTree
 * @internal
 */
export function PopupTreeNode(props: PopupTreeNodeProps): JSX.Element {
  return <PopupTreeNodeContext value={props.id}>{props.children}</PopupTreeNodeContext>;
}

export interface PopupTreeProps {
  children?: JSX.Element;
}

/**
 * Provides context for nested floating elements when they are not children of
 * each other on the DOM.
 * This is not necessary in all cases, except when there must be explicit communication between parent and child floating elements. It is necessary for:
 * - The `bubbles` option in the `useDismiss()` Hook
 * - Nested virtual list navigation
 * - Nested floating elements that each open on hover
 * - Custom communication between parent and child floating elements
 * @see https://floating-ui.com/docs/FloatingTree
 * @internal
 */
export function PopupTree(props: PopupTreeProps): JSX.Element {
  const tree = new PopupTreeRegistry();
  return <PopupTreeContext value={tree}>{props.children}</PopupTreeContext>;
}
