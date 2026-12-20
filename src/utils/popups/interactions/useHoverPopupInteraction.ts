// Port of packages/react/src/utils/popups/interactions/useHoverPopupInteraction.ts
//
// Solid: runs once at setup. `parameters` is read lazily, so pass getters for values that change.
// Layout and passive effects become two-phase effects whose compute reads every dependency; the
// `[intent]` cleanup effect becomes an effect on `intent` that only returns a cleanup.
// - The store may be an accessor: NavigationMenu.List passes the active trigger's store, which
//   changes (upstream re-runs the hook with the new store, and `store`/`intent` are in its effects'
//   deps). The state reads, `intent` and every effect read the current store, so they tear down
//   and re-subscribe against the new one; `childClosedTimeout` (a `useTimeout` ref) survives the
//   switch.
import { createEffect, createMemo, type Accessor } from 'solid-js';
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
  storeParam: PopupInteractionStore | Accessor<PopupInteractionStore>,
  parameters: UseHoverPopupInteractionProps = {},
): void {
  // Solid: see the file header.
  const store =
    typeof storeParam === 'function' ? storeParam : (): PopupInteractionStore => storeParam;
  const enabled = () => parameters.enabled ?? true;
  const closeDelayProp = () => parameters.closeDelay ?? 0;

  const open = () => store().select('open');
  const positionerElement = () => store().select('positionerElement');
  const anchorElement = () => store().select('anchorElement');

  const tree = () => store().select('popupTree');
  // The node whose open descendants keep this popup open: its own node, or for a popup that
  // doesn't register one, the node it's nested in.
  const nodeId = () => store().select('popupNodeId');
  const parentNodeId = () => store().select('popupParentNodeId');
  const ownerNodeId = () => nodeId() ?? parentNodeId();
  const intent = createMemo(() => getHoverIntent(store()));

  const childClosedTimeout = useTimeout();

  createEffect(
    () => [open(), intent()] as const,
    ([isOpen, currentIntent]) => {
      if (!isOpen) {
        currentIntent.reset();
      }
    },
  );

  createEffect(intent, (currentIntent) => () => {
    currentIntent.cancelPendingOpen();
    currentIntent.restoreOutsidePointerEvents();
  });

  createEffect(
    () =>
      [
        enabled(),
        open(),
        anchorElement(),
        positionerElement(),
        intent(),
        tree(),
        ownerNodeId(),
      ] as const,
    ([isEnabled, isOpen, anchor, positioner, currentIntent, currentTree, currentOwnerNodeId]) => {
      if (!isEnabled) {
        return undefined;
      }

      if (
        isOpen &&
        isElement(anchor) &&
        positioner &&
        currentIntent.blockOutsidePointerEventsForPopup(
          anchor as HTMLElement | SVGSVGElement,
          positioner,
          currentTree,
          currentOwnerNodeId,
        )
      ) {
        return currentIntent.restoreOutsidePointerEvents;
      }

      return undefined;
    },
  );

  createEffect(
    () =>
      [
        enabled(),
        positionerElement(),
        store(),
        closeDelayProp(),
        intent(),
        tree(),
        ownerNodeId(),
      ] as const,
    ([
      isEnabled,
      positioner,
      currentStore,
      closeDelay,
      currentIntent,
      currentTree,
      currentOwnerNodeId,
    ]) => {
      if (!isEnabled) {
        return undefined;
      }

      function hasParentChildren() {
        return !!(currentOwnerNodeId && currentTree?.descendants(currentOwnerNodeId).length);
      }

      function onFloatingMouseEnter() {
        currentIntent.onPopupMouseEnter();
        childClosedTimeout.clear();
        currentTree?.events.off('nodeHoverClose', onNodeClosed);
      }

      function onFloatingMouseLeave(event: MouseEvent) {
        if (hasParentChildren() && currentTree) {
          currentTree.events.on('nodeHoverClose', onNodeClosed);
          return;
        }

        currentIntent.onPopupMouseLeave(event, closeDelay);
      }

      function onPopupPointerDown(event: PointerEvent) {
        currentIntent.onPopupPointerDown(event);
      }

      function onNodeClosed(event: MouseEvent) {
        if (!currentTree || !currentOwnerNodeId || hasParentChildren()) {
          return;
        }
        // Allow the mouseenter event to fire in case child was closed because mouse moved into parent.
        childClosedTimeout.start(0, () => {
          currentTree.events.off('nodeHoverClose', onNodeClosed);
          currentStore.setOpen(false, createChangeEventDetails(REASONS.triggerHover, event));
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
