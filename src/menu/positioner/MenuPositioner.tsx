// Port of packages/react/src/menu/positioner/MenuPositioner.tsx
//
// Solid:
// - The component runs once. The positioning parameters that depend on the menu's parent are
//   getters, so they follow the store's `parent`.
// - `usePopupPositioner` renders the element, so it is called inside the providers' children
//   (see PORTING.md): the popup and items resolve `MenuPositionerContext`, `PopupTreeNode` and
//   `CompositeList` from there. The positioner context forwards to its result (see the
//   WORKAROUND below).
// - Effects are two-phase `createEffect`s whose compute reads the dependencies.
import { createEffect, onCleanup, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { inertValue } from '../../base-utils/inertValue';
import { useTimeout } from '../../base-utils/useTimeout';
import { signal } from '../../base-utils/signal';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { PopupTreeNode } from '../../utils/popups/tree/PopupTree';
import { MenuPositionerContext } from './MenuPositionerContext';
import { useMenuRootContext } from '../root/MenuRootContext';
import type { MenuRoot } from '../root/MenuRoot';
import type {
  Align,
  Side,
  UseAnchorPositioningReturnValue,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import { InternalBackdrop } from '../../utils/popups/InternalBackdrop';
import { useMenuPortalContext } from '../portal/MenuPortalContext';
import { DROPDOWN_COLLISION_AVOIDANCE, POPUP_COLLISION_AVOIDANCE } from '../../internals/constants';
import { useContextMenuRootContext } from '../../context-menu/root/ContextMenuRootContext';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { getMenuTreeEvents } from '../utils/menuTreeEvents';
import type { MenuNodeOpenChangeDetails } from '../utils/menuTreeEvents';
import { useTriggerSwitchTransition } from '../../internals/useTriggerSwitchTransition';
import { usePopupPositioner } from '../../utils/popups/popupPositioner';
import { useAnchoredPopupScrollLock } from '../../utils/popups/useAnchoredPopupScrollLock';

/**
 * WORKAROUND(shared bug): `usePopupPositioner` publishes `positionerElement` from the element's ref,
 * which Solid runs before the positioner's children are created. `FloatingFocusManager` derives
 * the element it focuses from `positionerElement`, so it settles on the positioner instead of the
 * popup inside it: a pointer open then focuses its own focus guard, which moves focus on to the
 * trigger's focus guard and closes the menu. Upstream sets the ref in the commit, once the popup is
 * attached. This publishes the element once the positioner's subtree has settled (as the Popover
 * port does; see PORTING.md).
 */
function deferPositionerElement<S extends object>(store: S): S {
  let element: HTMLElement | null = null;
  let settled = false;
  const target = store as S & { set(key: 'positionerElement', value: HTMLElement | null): void };
  onSettled(() => {
    settled = true;
    if (element) {
      target.set('positionerElement', element);
    }
  });
  // Solid: refs are never called with `null`, so the element is cleared on unmount.
  onCleanup(() => {
    target.set('positionerElement', null);
  });
  return new Proxy(store, {
    get(obj, key) {
      if (key === 'useStateSetter') {
        return (stateKey: string) => {
          const setter = (obj as any).useStateSetter(stateKey);
          if (stateKey !== 'positionerElement') {
            return setter;
          }
          return (value: HTMLElement | null) => {
            element = value;
            if (settled) {
              setter(value);
            }
          };
        };
      }
      const value = Reflect.get(obj, key, obj);
      return typeof value === 'function' ? value.bind(obj) : value;
    },
  });
}

/**
 * Positions the menu popup against the trigger.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuPositioner(componentProps: MenuPositioner.Props): JSX.Element {
  const { store, virtualFocus, syncHighlightedItem } = useMenuRootContext();
  const keepMounted = useMenuPortalContext();
  const contextMenuContext = useContextMenuRootContext(true);

  const parent = store.useState('parent');
  const floatingTreeRoot = store.useState('popupTree');
  const menuEvents = () => getMenuTreeEvents(floatingTreeRoot());
  const modal = store.useState('modal');
  const openMethod = store.useState('openMethod');
  const triggerElement = store.useState('activeTriggerElement');
  const positionerElement = store.useState('positionerElement');
  const lastOpenChangeReason = store.useState('lastOpenChangeReason');
  const floatingNodeId = store.useState('popupNodeId');
  const floatingParentNodeId = store.useState('popupParentNodeId');
  const domReference = store.useState('anchorElement');
  // Solid: read from the store; `usePopupPositioner` (which returns the same values) runs inside
  // the providers' children below.
  const open = store.useState('open');
  const mounted = store.useState('mounted');

  // Upstream: `let { anchor, side, sideOffset, align, alignOffset } = componentProps` with the
  // defaults below, recomputed on every render.
  const placement = () => {
    let { anchor, side, sideOffset, align, alignOffset } = componentProps;
    const currentParent = parent();
    if (currentParent.type !== undefined) {
      align ??= 'start';
    }
    if (currentParent.type === 'context-menu') {
      anchor ??= currentParent.context?.anchor;
      if (!side && align !== 'center') {
        alignOffset ??= 2;
        sideOffset ??= -5;
      }
    } else if (currentParent.type === 'menu') {
      side ??= 'inline-end';
    } else if (currentParent.type === 'menubar') {
      side ??= currentParent.context.orientation === 'vertical' ? 'inline-end' : 'bottom';
    }
    return { anchor, side, sideOffset, align, alignOffset };
  };

  const defaultCollisionAvoidance = () =>
    parent().type === 'menu' ? POPUP_COLLISION_AVOIDANCE : DROPDOWN_COLLISION_AVOIDANCE;
  const collisionAvoidance = () =>
    componentProps.collisionAvoidance ?? defaultCollisionAvoidance();

  const contextMenu = () => parent().type === 'context-menu';

  // WORKAROUND(shared bug): `usePopupPositioner` renders the element, children included, before it
  // returns the positioning those children read through `MenuPositionerContext`. The context reads
  // it from a signal set once the hook returns; until then it reports the requested placement.
  const [positioning, setPositioning] = signal<UseAnchorPositioningReturnValue | undefined>(
    undefined,
  );
  const positionerContext: MenuPositionerContext = {
    get side() {
      return positioning()?.side ?? (placement().side as Side | undefined) ?? 'bottom';
    },
    get align() {
      return positioning()?.align ?? placement().align ?? 'center';
    },
    // The parts below can take the ref before the positioning is set.
    arrowRef: (element) => untrack(positioning)?.arrowRef(element),
    get arrowUncentered() {
      return positioning()?.arrowUncentered ?? false;
    },
    get arrowStyles() {
      return positioning()?.arrowStyles ?? EMPTY_OBJECT;
    },
    get context() {
      return positioning()?.context as UseAnchorPositioningReturnValue['context'];
    },
  };

  const renderElement = () =>
    untrack(() => {
      const result = usePopupPositioner(deferPositionerElement(store), componentProps, {
        get keepMounted() {
          return keepMounted();
        },
        positioning: {
          get anchor() {
            return placement().anchor;
          },
          get collisionAvoidance() {
            return collisionAvoidance();
          },
          get positionMethod() {
            return contextMenuContext ? 'fixed' : componentProps.positionMethod;
          },
          get side() {
            return placement().side;
          },
          get sideOffset() {
            return placement().sideOffset;
          },
          get align() {
            return placement().align;
          },
          get alignOffset() {
            return placement().alignOffset;
          },
          get arrowPadding() {
            return contextMenu() ? 0 : componentProps.arrowPadding;
          },
          get shift() {
            const avoidance = collisionAvoidance();
            return contextMenu()
              ? {
                  crossAxis: !('side' in avoidance && avoidance.side === 'flip'),
                  rootBoundary: 'layoutViewport' as const,
                }
              : undefined;
          },
          lazyFlip: virtualFocus ? 'placement' : false,
        },
        state: {
          get nested() {
            return parent().type === 'menu';
          },
        },
      });
      setPositioning(() => result.positioning);
      return result.element;
    });

  createEffect(
    () => [menuEvents(), floatingNodeId()] as const,
    ([events, nodeId]) => {
      function onMenuOpenChange(details: MenuNodeOpenChangeDetails) {
        if (details.open) {
          if (details.parentNodeId === nodeId) {
            store.set('hoverEnabled', false);
          }
          // A submenu that is already closed has nothing to close, and a dropped close would
          // cancel a hover open it has pending. This mirrors the drop rule in `setOpen`.
          if (
            details.nodeId !== nodeId &&
            details.parentNodeId === store.select('popupParentNodeId') &&
            (store.state.open || store.state.openProp)
          ) {
            store.setOpen(false, createChangeEventDetails(REASONS.siblingOpen));
          }
        }
      }

      events.on('nodeOpenChange', onMenuOpenChange);

      return () => {
        events.off('nodeOpenChange', onMenuOpenChange);
      };
    },
  );

  createEffect(menuEvents, (events) => {
    if (store.select('popupParentNodeId') == null) {
      return undefined;
    }

    function onParentClose(details: MenuNodeOpenChangeDetails) {
      if (details.open || details.nodeId !== store.select('popupParentNodeId')) {
        return;
      }

      const reason: MenuRoot.ChangeEventReason = details.reason ?? REASONS.siblingOpen;
      store.setOpen(false, createChangeEventDetails(reason));
    }

    events.on('nodeOpenChange', onParentClose);

    return () => {
      events.off('nodeOpenChange', onParentClose);
    };
  });

  const closeTimeout = useTimeout();

  // Clear pending close timeout when the menu closes.
  createEffect(open, (isOpen) => {
    if (!isOpen) {
      closeTimeout.clear();
    }
  });

  // Close unrelated child submenus when hovering a different item in the parent menu.
  createEffect(
    () => [menuEvents(), open(), triggerElement()] as const,
    ([events, isOpen, currentTriggerElement]) => {
      function onItemHover(event: { nodeId: string | undefined; target: Element | null }) {
        // If an item within our parent menu is hovered, and this menu's trigger is not that item,
        // close this submenu. This ensures hovering a different item in the parent closes other branches.
        if (!isOpen || event.nodeId !== store.select('popupParentNodeId')) {
          return;
        }

        if (event.target && currentTriggerElement && currentTriggerElement !== event.target) {
          const delay = store.select('closeDelay');
          if (delay > 0) {
            if (!closeTimeout.isStarted()) {
              closeTimeout.start(delay, () => {
                store.setOpen(false, createChangeEventDetails(REASONS.siblingOpen));
              });
            }
          } else {
            store.setOpen(false, createChangeEventDetails(REASONS.siblingOpen));
          }
        } else {
          // User re-hovered the submenu trigger, cancel pending close.
          closeTimeout.clear();
        }
      }

      events.on('nodeItemHover', onItemHover);
      return () => {
        events.off('nodeItemHover', onItemHover);
      };
    },
  );

  createEffect(
    () => [menuEvents(), open(), floatingNodeId(), floatingParentNodeId()] as const,
    ([events, isOpen, nodeId, parentNodeId]) => {
      const eventDetails: MenuNodeOpenChangeDetails = {
        open: isOpen,
        nodeId,
        parentNodeId,
        reason: store.select('lastOpenChangeReason'),
      };

      events.emit('nodeOpenChange', eventDetails);
    },
  );

  useTriggerSwitchTransition({
    store,
    get domReference() {
      return domReference();
    },
    get positionerElement() {
      return positionerElement();
    },
    get open() {
      return open();
    },
  });

  // The `modal` state is only true for a root or context menu, so the two cases don't overlap.
  const isModal = () => {
    const currentParent = parent();
    return (
      (currentParent.type === 'menubar' && currentParent.context.modal) ||
      (modal() && lastOpenChangeReason() !== REASONS.triggerHover)
    );
  };

  useAnchoredPopupScrollLock(
    () => open() && isModal(),
    () => openMethod() === 'touch',
    positionerElement,
    triggerElement,
  );

  // cuts a hole in the backdrop to allow pointer interaction with the menubar or dropdown menu trigger element
  const backdropCutout = (): HTMLElement | null => {
    const currentParent = parent();
    if (currentParent.type === 'menubar') {
      return currentParent.context.contentElement;
    }
    if (currentParent.type === undefined) {
      return triggerElement() as HTMLElement | null;
    }
    return null;
  };

  const backdropRef = (element: HTMLDivElement) => {
    const currentParent = untrack(parent);
    if (currentParent.type === 'context-menu') {
      currentParent.context.internalBackdropRef.current = element;
    }
  };

  return (
    <MenuPositionerContext value={positionerContext}>
      <Show when={mounted() && isModal()}>
        <InternalBackdrop
          ref={backdropRef}
          inert={inertValue(!open())}
          cutout={backdropCutout()}
        />
      </Show>
      <PopupTreeNode id={untrack(floatingNodeId)}>
        <CompositeList
          elementsRef={store.context.itemDomElements}
          labelsRef={store.context.itemLabels}
          onMapChange={syncHighlightedItem}
        >
          {renderElement()}
        </CompositeList>
      </PopupTreeNode>
    </MenuPositionerContext>
  );
}

export interface MenuPositionerState {
  /**
   * Whether the menu is currently open.
   */
  open: boolean;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side;
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the anchor element is hidden.
   */
  anchorHidden: boolean;
  /**
   * Whether the component is nested.
   */
  nested: boolean;
  /**
   * Whether CSS transitions should be disabled.
   */
  instant: string | undefined;
}

export interface MenuPositionerProps
  extends
    Omit<UseAnchorPositioningSharedParameters, 'side' | 'align'>,
    BaseUIComponentProps<'div', MenuPositionerState> {
  /**
   * How to align the popup relative to the specified side.
   *
   * Submenus and menubars default to `'start'`.
   * @default 'center'
   */
  align?: UseAnchorPositioningSharedParameters['align'] | undefined;
  /**
   * Which side of the anchor element to align the popup against.
   * May automatically change to avoid collisions.
   *
   * Submenus and vertical menubars default to `'inline-end'`.
   * @default 'bottom'
   */
  side?: UseAnchorPositioningSharedParameters['side'] | undefined;
}

export namespace MenuPositioner {
  export type State = MenuPositionerState;
  export type Props = MenuPositionerProps;
}
