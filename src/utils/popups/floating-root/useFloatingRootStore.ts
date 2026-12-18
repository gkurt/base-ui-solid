// Port of packages/react/src/utils/popups/floating-root/useFloatingRootStore.ts
//
// Solid: runs once at setup. `options` is read lazily, so pass getters for values that change.
// The layout effect that syncs the open state and elements stays an effect: a key left `undefined`
// keeps whatever positioning wrote to the store (see `clearPositioning`), which a derived key could
// not do. `onOpenChange` is assigned through `useContextCallback` instead of during render.
import { createEffect, untrack } from 'solid-js';
import { useId } from '../../../base-utils/useId';
import { PopupTriggerMap } from '../popupTriggerMap';
import type { BaseUIChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { usePopupParentNodeId, usePopupTree } from '../tree/PopupTree';
import { FloatingRootStore } from './FloatingRootStore';
import type { FloatingRootState as State } from './FloatingRootStore';

/**
 * What `useFloatingRootStore` syncs into its store.
 */
export interface UseFloatingRootStoreOptions {
  /**
   * Whether the popup is open. Positioning clears the anchor while the popup isn't mounted, and
   * syncs it in again only when `open` or `elements.anchor` changes, so `open` must follow
   * `mounted`.
   * @default false
   */
  open?: boolean | undefined;
  /**
   * Called when an interaction hook requests an open change.
   */
  onOpenChange?(open: boolean, eventDetails: BaseUIChangeEventDetails<string>): void;
  /**
   * The elements to sync into the store. A key left `undefined` keeps the store's current value.
   */
  elements?:
    | {
        /**
         * The DOM element the popup is anchored to. To position against a virtual element, pass it
         * as `useAnchorPositioning`'s `anchor` instead.
         */
        anchor?: Element | null | undefined;
        /**
         * The popup's positioner element, or the popup itself when it has no positioner.
         */
        positionerElement?: HTMLElement | null | undefined;
      }
    | undefined;
  /**
   * The id of the popup's node in the popup tree, if it registers one.
   */
  nodeId?: string | undefined;
}

/**
 * Creates a `FloatingRootStore` for components that manage their open state without a popup
 * store. The open state, anchor and positioner element are synced into it from a layout effect
 * whenever they change; `onOpenChange` and the nesting flag are updated during render.
 */
export function useFloatingRootStore(options: UseFloatingRootStoreOptions): FloatingRootStore {
  const defaultPopupId = useId();
  const popupTree = usePopupTree();
  const popupParentNodeId = usePopupParentNodeId();

  const store = untrack(
    () =>
      new FloatingRootStore({
        open: options.open ?? false,
        onOpenChange: options.onOpenChange,
        anchorElement: options.elements?.anchor ?? null,
        positionerElement: options.elements?.positionerElement ?? null,
        triggerElements: new PopupTriggerMap(),
        defaultPopupId: defaultPopupId(),
        popupTree,
        popupNodeId: options.nodeId,
        popupParentNodeId,
      }),
  );

  createEffect(
    () => ({
      open: options.open ?? false,
      defaultPopupId: defaultPopupId(),
      anchor: options.elements?.anchor,
      positionerElement: options.elements?.positionerElement,
    }),
    ({ open, defaultPopupId: popupId, anchor, positionerElement }) => {
      const valuesToSync = { open, defaultPopupId: popupId } as Pick<
        State,
        'open' | 'defaultPopupId' | 'anchorElement' | 'positionerElement'
      >;

      if (anchor !== undefined) {
        valuesToSync.anchorElement = anchor;
      }

      if (positionerElement !== undefined) {
        valuesToSync.positionerElement = positionerElement;
      }

      store.update(valuesToSync);
    },
  );

  store.useSyncedValues({
    popupTree,
    get popupNodeId() {
      return options.nodeId;
    },
    popupParentNodeId,
  });

  store.useContextCallback('onOpenChange', () => options.onOpenChange);

  return store;
}
