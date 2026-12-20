// Port of packages/react/src/navigation-menu/trigger/NavigationMenuTrigger.tsx
//
// Solid: runs once.
// - Props and the root context are read lazily; handlers read them when they run (`untrack`).
// - `pointerType` is also kept in a plain variable that handlers read: a `pointerdown` and the
//   `click` after it can run before Solid flushes the write (React re-renders between them).
// - `safePolygon` is rebuilt when `pointerType` changes (upstream rebuilds it every render).
// - `ReactDOM.flushSync(fn)` becomes `fn(); flush()`.
// - The focus guards are inserted after the trigger from a `<Show>`; their `{ current }` refs are
//   cleared when they unmount (Solid never calls refs with `null`).
// - Events are native, so `event.nativeEvent` is the event itself. The component's `ref` stays in
//   its element props.
import { createEffect, createMemo, flush, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createElementRef, signal } from '../../base-utils/signal';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useTimeout } from '../../base-utils/useTimeout';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { closest, contains } from '../../base-utils/shadowDom';
import { safePolygon } from '../../utils/popups/interactions/safePolygon';
import { useClick } from '../../utils/popups/interactions/useClick';
import { useFloatingRootStore } from '../../utils/popups/floating-root/useFloatingRootStore';
import { useHoverTriggerInteraction } from '../../utils/popups/interactions/useHoverTriggerInteraction';
import { getHoverIntent } from '../../utils/popups/interactions/hoverIntent';
import {
  getTabbableNearElement,
  getNextTabbable,
  getPreviousTabbable,
  isOutsideEvent,
} from '../../utils/popups/focus/tabbable';
import { stopEvent } from '../../utils/popups/event';
import type { HandleCloseContextBase } from '../../utils/popups/interactions/useHoverShared';
import type { BaseUIComponentProps, NativeButtonProps, HTMLProps } from '../../internals/types';
import { useNavigationMenuItemContext } from '../item/NavigationMenuItemContext';
import {
  useNavigationMenuRootContext,
  useNavigationMenuTreeContext,
} from '../root/NavigationMenuRootContext';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { ownerVisuallyHidden, PATIENT_CLICK_THRESHOLD } from '../../internals/constants';
import { FocusGuard } from '../../utils/popups/focus/FocusGuard';
import { pressableTriggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { CompositeItem } from '../../internals/composite/item/CompositeItem';
import { useButton } from '../../internals/use-button';
import type { NavigationMenuRoot } from '../root/NavigationMenuRoot';
import { NAVIGATION_MENU_TRIGGER_IDENTIFIER } from '../utils/constants';
import { useFocusOutClose } from '../utils/useFocusOutClose';
import { useNavigationMenuDismissContext } from '../list/NavigationMenuDismissContext';
import { mergeProps } from '../../merge-props';
import { useDirection } from '../../internals/direction-context/DirectionContext';

type PointerType = 'mouse' | 'touch' | 'pen' | '';

/**
 * Opens the navigation menu popup when hovered or clicked, revealing the
 * associated content.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuTrigger(componentProps: NavigationMenuTrigger.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'nativeButton',
    'disabled',
  );
  const nativeButton = () => componentProps.nativeButton ?? true;
  const disabled = () => componentProps.disabled ?? false;

  const rootContext = useNavigationMenuRootContext();
  const itemContext = useNavigationMenuItemContext();
  const itemValue = () => itemContext.value;
  const nodeId = useNavigationMenuTreeContext();
  const handleBlur = useFocusOutClose();
  const dismissProps = useNavigationMenuDismissContext();
  const direction = useDirection();

  const stickIfOpenTimeout = useTimeout();

  // Solid: published after mount (see PORTING.md: element refs that upstream keeps in state).
  const triggerElementState = createElementRef<HTMLElement>();
  const triggerElement = () => triggerElementState.el() ?? null;
  const [stickIfOpen, setStickIfOpen] = signal(true);
  const [pointerType, setPointerTypeState] = signal<PointerType>('');
  // Solid: see the file header.
  let currentPointerType: PointerType = '';
  const setPointerType = (value: PointerType) => {
    currentPointerType = value;
    setPointerTypeState(value);
  };

  const triggerElementRef: { current: HTMLElement | null } = { current: null };

  const isActiveItem = () => rootContext.open && rootContext.value === itemValue();
  const interactionsEnabled = () =>
    (rootContext.positionerElement != null || rootContext.value == null) && !disabled();
  const hoverPopupElement = () => rootContext.positionerElement || rootContext.viewportElement;
  const hoverInteractionsEnabled = () =>
    (hoverPopupElement() != null || rootContext.value == null) && !disabled();

  createEffect(
    () => rootContext.open,
    (open) => {
      if (!open) {
        stickIfOpenTimeout.clear();
        setPointerType('');
      }
    },
  );

  function handleOpenChange(
    nextOpen: boolean,
    eventDetails: Omit<NavigationMenuRoot.ChangeEventDetails, 'preventUnmountOnClose'>,
  ) {
    const isHover = eventDetails.reason === REASONS.triggerHover;

    if (
      !untrack(interactionsEnabled) ||
      (currentPointerType === 'touch' && isHover) ||
      (!nextOpen && untrack(() => rootContext.value !== itemValue()))
    ) {
      return;
    }

    function changeState() {
      if (isHover) {
        // Only allow "patient" clicks to close the popup if it's open.
        // If they clicked within 500ms of the popup opening, keep it open.
        setStickIfOpen(true);
        stickIfOpenTimeout.start(PATIENT_CLICK_THRESHOLD, () => {
          setStickIfOpen(false);
        });
      }

      rootContext.setValue(nextOpen ? untrack(itemValue) : null, eventDetails);

      if (!nextOpen) {
        setPointerType('');
      }
    }

    if (isHover) {
      changeState();
      flush();
    } else {
      changeState();
    }
  }

  const floatingRootStore = useFloatingRootStore({
    get open() {
      return rootContext.open;
    },
    onOpenChange: handleOpenChange as never,
    elements: {
      get anchor() {
        return triggerElement();
      },
      get positionerElement() {
        return hoverPopupElement();
      },
    },
    nodeId,
  });

  const hoverIntent = getHoverIntent(floatingRootStore);
  const shouldBlockSafePolygonPointerEvents = () => pointerType() !== 'touch';

  // Solid: upstream's passive effect also restores outside pointer events when the menu opens,
  // which in React runs a commit before the List's layout effect blocks them for the new store.
  // Here the List's effect runs first in the same flush (the store is derived, see
  // `registerTriggerStore`), so the restore is only registered while open. Nothing blocks them
  // while the menu is closed, so the open-time restore had nothing to undo.
  createEffect(
    () => rootContext.open,
    (open) => {
      if (!open) {
        floatingRootStore.context.openEvent = undefined;
        hoverIntent.reset();
        hoverIntent.cancelPendingOpen();
        return undefined;
      }

      return hoverIntent.restoreOutsidePointerEvents;
    },
  );

  const getInlineHandleCloseContext = (): HandleCloseContextBase | null => {
    const anchor = triggerElementRef.current;
    const { nested, positionerElement, popupElement } = untrack(() => ({
      nested: rootContext.nested,
      positionerElement: rootContext.positionerElement,
      popupElement: hoverPopupElement(),
    }));

    if (!nested || positionerElement || !anchor || !popupElement) {
      return null;
    }

    return {
      placement: getPlacementFromElements(anchor, popupElement),
      elements: { domReference: anchor, floating: popupElement },
    };
  };

  function getScope() {
    if (rootContext.nested && untrack(() => rootContext.positionerElement)) {
      return null;
    }

    return closest(triggerElementRef.current, 'ul');
  }

  // Solid: see the file header.
  const handleClose = createMemo(() =>
    safePolygon({
      blockPointerEvents: shouldBlockSafePolygonPointerEvents(),
      getScope,
    }),
  );

  const hoverProps = useHoverTriggerInteraction(floatingRootStore, {
    get enabled() {
      return hoverInteractionsEnabled();
    },
    move: false,
    get handleClose() {
      return handleClose();
    },
    get restMs() {
      return rootContext.mounted && rootContext.positionerElement ? 0 : rootContext.delay;
    },
    get delay() {
      return { close: rootContext.closeDelay };
    },
    triggerElementRef,
    getHandleCloseContext: getInlineHandleCloseContext,
  });

  // Solid: upstream's `useClick` handler closes over the `toggle` of the render before the click.
  // `handleOpenEvent` runs first and flushes, so the handler would otherwise read the new value
  // and close a popup the click just moved to this trigger.
  let toggleForClick: boolean | undefined;

  const click = useClick(floatingRootStore, {
    get enabled() {
      return interactionsEnabled();
    },
    stickIfOpen: () => stickIfOpen(),
    get toggle() {
      return toggleForClick ?? isActiveItem();
    },
  });
  const referenceProps = mergeProps(
    createLiveProps(() => (click.reference ?? EMPTY_OBJECT) as Record<string, any>),
    hoverProps,
  );

  // Solid: the Root derives `floatingRootStore` from its value and the registered trigger stores
  // (see `registerTriggerStore`); upstream's layout effect sets it while this item is active.
  onCleanup(rootContext.registerTriggerStore({ value: itemValue, store: floatingRootStore }));

  createEffect(
    () => [isActiveItem(), triggerElement()] as const,
    ([active, element]) => {
      if (active) {
        rootContext.prevTriggerElementRef.current = element;
      }
    },
  );

  function handleOpenEvent(event: MouseEvent | KeyboardEvent) {
    if (untrack(disabled)) {
      return;
    }

    // ReactDOM.flushSync(...)
    untrack(() => {
      const currentTarget = event.currentTarget as HTMLElement;
      const { mounted, orientation, value, nested, positionerElement } = rootContext;
      const popupElement = hoverPopupElement();
      const currentTriggerElement = triggerElement();
      const prevTriggerRect = rootContext.prevTriggerElementRef.current?.getBoundingClientRect();

      if (mounted && prevTriggerRect && currentTriggerElement) {
        const nextTriggerRect = currentTriggerElement.getBoundingClientRect();

        if (orientation === 'horizontal' && nextTriggerRect.left !== prevTriggerRect.left) {
          rootContext.setActivationDirection(
            nextTriggerRect.left > prevTriggerRect.left ? 'right' : 'left',
          );
        } else if (orientation === 'vertical' && nextTriggerRect.top !== prevTriggerRect.top) {
          rootContext.setActivationDirection(
            nextTriggerRect.top > prevTriggerRect.top ? 'down' : 'up',
          );
        }
      }

      // Reset the `openEvent` to `undefined` when the active item changes so that a
      // `click` -> `hover` on new trigger -> `hover` back to old trigger doesn't unexpectedly
      // cause the popup to remain stuck open when leaving the old trigger.
      if (event.type !== 'click' && value != null) {
        floatingRootStore.context.openEvent = undefined;
      }

      if (currentPointerType === 'touch' && event.type !== 'click') {
        return;
      }

      // Keyboard open events reach this activation path after `onKeyDown` has already set
      // the value with the `listNavigation` reason.
      if (value != null && event.type !== 'keydown') {
        rootContext.setValue(
          itemValue(),
          createChangeEventDetails(
            event.type === 'mouseenter' ? REASONS.triggerHover : REASONS.triggerPress,
            event as never,
          ),
        );
      }

      if (
        event.type === 'mouseenter' &&
        currentPointerType !== 'touch' &&
        (!nested || !positionerElement) &&
        popupElement
      ) {
        const applyPointerEventsMutation = () => {
          const scopeElement = getScope() ?? currentTarget.ownerDocument.body;

          hoverIntent.blockOutsidePointerEvents({
            scopeElement,
            triggerElement: currentTarget,
            positionerElement: popupElement,
          });
        };

        if (value != null && value !== itemValue()) {
          queueMicrotask(applyPointerEventsMutation);
        } else {
          applyPointerEventsMutation();
        }
      }
    });
    flush();
  }

  const state: NavigationMenuTriggerState = {
    get open() {
      return isActiveItem();
    },
    get disabled() {
      return disabled();
    },
  };

  function handleSetPointerType(event: PointerEvent) {
    setPointerType(event.pointerType as PointerType);
  }

  const defaultProps = {
    tabindex: 0,
    onMouseEnter: handleOpenEvent,
    onClick(event: MouseEvent) {
      // Solid: see `toggleForClick`.
      toggleForClick = untrack(isActiveItem);
      queueMicrotask(() => {
        toggleForClick = undefined;
      });
      handleOpenEvent(event);
    },
    onPointerEnter: handleSetPointerType,
    onPointerDown(event: PointerEvent) {
      handleSetPointerType(event);
      hoverIntent.restoreOutsidePointerEvents();
    },
    get 'aria-expanded'() {
      return isActiveItem() ? 'true' : 'false';
    },
    get 'aria-controls'() {
      return isActiveItem() ? rootContext.popupElement?.id : undefined;
    },
    [NAVIGATION_MENU_TRIGGER_IDENTIFIER as string]: '',
    onFocus() {
      if (untrack(isActiveItem)) {
        rootContext.setViewportInert(false);
      }
    },
    onMouseLeave() {
      if (untrack(() => rootContext.value) == null) {
        hoverIntent.restoreOutsidePointerEvents();
      }
    },
    onKeyDown(event: KeyboardEvent) {
      // For nested (submenu) triggers, don't intercept arrow keys that are used for
      // navigation in the parent content. The arrow keys should be handled by the
      // parent's CompositeRoot for navigating between items.
      if (rootContext.nested) {
        return;
      }

      const orientation = untrack(() => rootContext.orientation);
      const verticalOpenKey = untrack(direction) === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      const openHorizontal = orientation === 'horizontal' && event.key === 'ArrowDown';
      const openVertical = orientation === 'vertical' && event.key === verticalOpenKey;

      if (openHorizontal || openVertical) {
        rootContext.setValue(
          untrack(itemValue),
          createChangeEventDetails(REASONS.listNavigation, event),
        );
        handleOpenEvent(event);
        stopEvent(event);
      }
    },
    onBlur: handleBlur,
  } as HTMLProps;

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    focusableWhenDisabled: true,
    get native() {
      return nativeButton();
    },
  });

  return (
    <>
      <CompositeItem
        tag="button"
        render={componentProps.render}
        class={componentProps.class}
        style={componentProps.style}
        state={state}
        stateAttributesMapping={pressableTriggerOpenStateMapping}
        refs={[
          (element: HTMLElement | null) => {
            triggerElementRef.current = element;
            triggerElementState.ref(element as HTMLElement);
          },
          buttonRef,
        ]}
        props={[
          referenceProps,
          createLiveProps(
            () => (dismissProps?.()?.reference ?? EMPTY_OBJECT) as Record<string, any>,
          ),
          defaultProps,
          elementProps,
          getButtonProps,
        ]}
      />
      <Show when={isActiveItem()}>
        <GuardWithRef
          guardRef={rootContext.beforeOutsideRef}
          onFocus={(event) => {
            const popupElement = untrack(hoverPopupElement);
            if (popupElement && isOutsideEvent(event, popupElement)) {
              rootContext.beforeInsideRef.current?.focus();
            } else {
              getPreviousTabbable(untrack(triggerElement))?.focus();
            }
          }}
        />
        <span aria-owns={rootContext.viewportElement?.id} style={ownerVisuallyHidden} />
        <GuardWithRef
          guardRef={rootContext.afterOutsideRef}
          onFocus={(event) => {
            const popupElement = untrack(hoverPopupElement);
            const currentTriggerElement = untrack(triggerElement);
            if (popupElement && isOutsideEvent(event, popupElement)) {
              rootContext.setViewportInert(false);
              flush();
              (rootContext.afterInsideRef.current || currentTriggerElement)?.focus();
            } else {
              const { nested, positionerElement } = untrack(() => ({
                nested: rootContext.nested,
                positionerElement: rootContext.positionerElement,
              }));
              let nextTabbable = getNextTabbable(currentTriggerElement);

              if (
                nested &&
                !positionerElement &&
                popupElement &&
                nextTabbable &&
                contains(popupElement, nextTabbable)
              ) {
                nextTabbable = getTabbableNearElement(rootContext.afterInsideRef.current, 1);
              }

              nextTabbable?.focus();

              if (
                (!nested || positionerElement) &&
                !contains(rootContext.rootRef.current, nextTabbable)
              ) {
                rootContext.setValue(null, createChangeEventDetails(REASONS.focusOut, event));
              }
            }
          }}
        />
      </Show>
    </>
  );
}

/**
 * Solid-only: a `FocusGuard` whose element is kept in a `{ current }` ref and cleared when it
 * unmounts (Solid never calls refs with `null`). Its handler listens to `focusin`, as React's
 * `onFocus` does: the Positioner's capture `focusin` listener must re-enable the tabbables inside
 * the popup before the guard moves focus among them (native `focus` fires before `focusin`).
 */
function GuardWithRef(props: {
  guardRef: { current: HTMLSpanElement | null };
  onFocus: (event: FocusEvent) => void;
}) {
  let element: HTMLSpanElement | null = null;
  onCleanup(() => {
    if (props.guardRef.current === element) {
      props.guardRef.current = null;
    }
  });
  return (
    <FocusGuard
      ref={(node: HTMLSpanElement) => {
        element = node;
        props.guardRef.current = node;
      }}
      onFocusIn={(event: FocusEvent) => props.onFocus(event)}
    />
  );
}

export interface NavigationMenuTriggerState {
  /**
   * If `true`, the popup is open and the item is active.
   */
  open: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
}

export interface NavigationMenuTriggerProps
  extends NativeButtonProps, BaseUIComponentProps<'button', NavigationMenuTriggerState> {
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
}

export namespace NavigationMenuTrigger {
  export type State = NavigationMenuTriggerState;
  export type Props = NavigationMenuTriggerProps;
}

function getPlacementFromElements(
  anchorElement: Element,
  positionerElement: HTMLElement,
): HandleCloseContextBase['placement'] {
  const reference = anchorElement.getBoundingClientRect();
  const floating = positionerElement.getBoundingClientRect();
  const deltaX = floating.left + floating.width / 2 - (reference.left + reference.width / 2);
  const deltaY = floating.top + floating.height / 2 - (reference.top + reference.height / 2);

  if (Math.abs(deltaX) >= Math.abs(deltaY)) {
    return deltaX >= 0 ? 'right' : 'left';
  }

  return deltaY >= 0 ? 'bottom' : 'top';
}
