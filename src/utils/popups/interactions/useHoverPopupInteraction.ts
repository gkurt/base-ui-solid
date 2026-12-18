// Port of packages/react/src/utils/popups/interactions/useHoverPopupInteraction.ts
//
// Solid: runs once at setup. `parameters` is read lazily, so pass getters for values that change.
// Layout and passive effects become two-phase effects whose compute reads every dependency; the
// unmount-only effect becomes `onCleanup`.
import { createEffect, onCleanup } from 'solid-js';
import { addEventListener } from '../../../base-utils/addEventListener';
import { mergeCleanups } from '../../../base-utils/mergeCleanups';
import { useTimeout } from '../../../base-utils/useTimeout';
import { isElement } from '@floating-ui/utils/dom';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import type { PopupInteractionStore } from '../types';
import { getHoverIntent } from './hoverIntent';

export type UseHoverPopupInteractionProps = {
  /**
   * Whether the Hook is enabled, including all internal Effects and event
   * handlers.
   * @default true
   */
  enabled?: boolean | undefined;
  /**
   * Waits for the specified time when the event listener runs before changing
   * the `open` state.
   * @default 0
   */
  closeDelay?: number | (() => number) | undefined;
};

/**
 * Provides hover interactions that should be attached to the popup's positioner element.
 */
export function useHoverPopupInteraction(
  store: PopupInteractionStore,
  parameters: UseHoverPopupInteractionProps = {},
): void {
  const enabled = () => parameters.enabled ?? true;
  const closeDelayProp = () => parameters.closeDelay ?? 0;

  const open = store.useState('open');
  const positionerElement = store.useState('positionerElement');
  const anchorElement = store.useState('anchorElement');

  const tree = store.useState('popupTree');
  // The node whose open descendants keep this popup open: its own node, or for a popup that
  // doesn't register one, the node it's nested in.
  const nodeId = store.useState('popupNodeId');
  const parentNodeId = store.useState('popupParentNodeId');
  const ownerNodeId = () => nodeId() ?? parentNodeId();
  const intent = getHoverIntent(store);

  const childClosedTimeout = useTimeout();

  createEffect(open, (isOpen) => {
    if (!isOpen) {
      intent.reset();
    }
  });

  onCleanup(() => {
    intent.cancelPendingOpen();
    intent.restoreOutsidePointerEvents();
  });

  createEffect(
    () =>
      [enabled(), open(), anchorElement(), positionerElement(), tree(), ownerNodeId()] as const,
    ([isEnabled, isOpen, anchor, positioner, currentTree, currentOwnerNodeId]) => {
      if (!isEnabled) {
        return undefined;
      }

      if (
        isOpen &&
        isElement(anchor) &&
        positioner &&
        intent.blockOutsidePointerEventsForPopup(
          anchor as HTMLElement | SVGSVGElement,
          positioner,
          currentTree,
          currentOwnerNodeId,
        )
      ) {
        return intent.restoreOutsidePointerEvents;
      }

      return undefined;
    },
  );

  createEffect(
    () => [enabled(), positionerElement(), closeDelayProp(), tree(), ownerNodeId()] as const,
    ([isEnabled, positioner, closeDelay, currentTree, currentOwnerNodeId]) => {
      if (!isEnabled) {
        return undefined;
      }

      function hasParentChildren() {
        return !!(currentOwnerNodeId && currentTree?.descendants(currentOwnerNodeId).length);
      }

      function onFloatingMouseEnter() {
        intent.onPopupMouseEnter();
        childClosedTimeout.clear();
        currentTree?.events.off('nodeHoverClose', onNodeClosed);
      }

      function onFloatingMouseLeave(event: MouseEvent) {
        if (hasParentChildren() && currentTree) {
          currentTree.events.on('nodeHoverClose', onNodeClosed);
          return;
        }

        intent.onPopupMouseLeave(event, closeDelay);
      }

      function onPopupPointerDown(event: PointerEvent) {
        intent.onPopupPointerDown(event);
      }

      function onNodeClosed(event: MouseEvent) {
        if (!currentTree || !currentOwnerNodeId || hasParentChildren()) {
          return;
        }
        // Allow the mouseenter event to fire in case child was closed because mouse moved into parent.
        childClosedTimeout.start(0, () => {
          currentTree.events.off('nodeHoverClose', onNodeClosed);
          store.setOpen(false, createChangeEventDetails(REASONS.triggerHover, event));
          currentTree.events.emit('nodeHoverClose', event);
        });
      }

      const floating = positioner;
      return mergeCleanups(
        floating && addEventListener(floating, 'mouseenter', onFloatingMouseEnter),
        floating && addEventListener(floating, 'mouseleave', onFloatingMouseLeave),
        floating && addEventListener(floating, 'pointerdown', onPopupPointerDown, true),
        () => {
          currentTree?.events.off('nodeHoverClose', onNodeClosed);
        },
      );
    },
  );
}
