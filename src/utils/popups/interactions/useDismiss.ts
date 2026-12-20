// Port of packages/react/src/utils/popups/interactions/useDismiss.ts
//
// Solid: runs once. `props` is read lazily (pass getters for values that change), and the store
// reads are accessors. The handlers read the options when they run (upstream's stable callbacks).
// The document listener effect is a two-phase effect on the values upstream lists as dependencies,
// and the unmount-only cleanup effect becomes `onSettled`. The reference and floating props are
// built once; the returned props object follows `enabled` (`createLiveProps`). Events are native,
// so `event.nativeEvent` is the event itself.
//
// Solid has no capture-phase event props (`onClickCapture`, ...; see `solid-js` CHEATSHEET). The
// floating props' capture handlers are instead native capture listeners on the popup's positioner
// element (the popup itself when it has no positioner), attached while the hook is enabled. React
// also runs capture handlers for events from portaled descendants of the floating element's React
// tree; here document capture listeners stand in for them for the popup tree's descendants (nested
// popups), for portals rendered inside the floating element's portal (e.g. a nested Dialog, see
// `isTargetInNestedPortal`) and for content a Solid `<Portal>` renders from inside the floating
// element (`isInSolidPortalTree`). Presses inside floating elements opened later are still owned by their
// layer (see `pressLayers`).
//
// The store may be an accessor: NavigationMenu.List passes the active trigger's store, which
// changes (upstream re-runs the hook with the new store). The handlers read the current store when
// they run (upstream's stable callbacks), and the effects that list `store`, `storeContext` or
// `events` (or state read from the store) as deps track `store()`, so they tear down and subscribe
// again on the new store. The refs, timeouts and `layer` are hook-level, so they survive the switch
// as upstream's do.
import { createEffect, createMemo, onSettled, untrack, type Accessor } from 'solid-js';
import { addEventListener } from '../../../base-utils/addEventListener';
import { mergeCleanups } from '../../../base-utils/mergeCleanups';
import { ownerDocument } from '../../../base-utils/owner';
import { Timeout, useTimeout } from '../../../base-utils/useTimeout';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import {
  getComputedStyle,
  getParentNode,
  isElement,
  isHTMLElement,
  isLastTraversableNode,
  isShadowRoot,
} from '@floating-ui/utils/dom';
import { platform } from '../../../base-utils/platform';
import { contains, getTarget } from '../../../base-utils/shadowDom';
import type { ElementProps, PopupInteractionStore } from '../types';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import type { FloatingUIOpenChangeDetails } from '../../../internals/types';
import { REASONS } from '../../../internals/reasons';
import { createAttribute } from '../createAttribute';
import { isEventTargetWithin, isRootElement } from '../element';
import { isReactEvent, isVirtualClick } from '../event';
import { getPortalNode, isTargetInNestedPortal } from '../portal/FloatingPortal';

type PressType = 'intentional' | 'sloppy';

// Floating elements number themselves when they open, during render, which reaches parents before
// their children. An Escape that reaches the document (focus is on `body` after a backdrop press,
// for example) bypasses the floating elements' own `onKeyDown` handlers, and `stopPropagation()`
// can't stop the other document listeners. So each open floating element records its number for the
// event in the capture phase, and the newest one that doesn't let Escape bubble handles it, along
// with any newer ones that do.
let openCount = 0;
const escapeLayers = new WeakMap<Event, number>();
// The same numbering decides who owns a press: a press inside a floating element opened after this
// one (a modal Dialog that isn't nested in its React tree, for example) belongs to that layer, so it
// isn't an outside press here.
const pressLayers = new WeakMap<Event, number>();

const alwaysTrue = () => true;

export interface UseDismissProps {
  /**
   * Whether the Hook is enabled, including all internal Effects and event
   * handlers.
   * @default true
   */
  enabled?: boolean | undefined;
  /**
   * Whether to dismiss the floating element upon pressing the `esc` key.
   * @default true
   */
  escapeKey?: boolean | undefined;
  /**
   * Whether to dismiss the floating element upon pressing the reference
   * element. You likely want to ensure the `move` option in the `useHover()`
   * Hook has been disabled when this is in use.
   *
   * A lazy getter invoked when handling reference press events.
   * @default false
   */
  referencePress?: (() => boolean) | undefined;
  /**
   * Decides whether a press outside of the floating element dismisses it. Every outside press
   * does by default.
   * If you have another element, like a toast, that is rendered outside the
   * floating element's React tree and don't want the floating element to close
   * when pressing it, you can guard the check like so:
   * ```jsx
   * useDismiss(context, {
   *   outsidePress: (event) => !event.target.closest('.toast'),
   * });
   * ```
   */
  outsidePress?: ((event: MouseEvent | TouchEvent) => boolean) | undefined;
  /**
   * The type of event to use to determine an outside "press".
   * - `intentional` dismisses on an outside `click` whose press began while the floating element was open, ignoring the trailing click of a press that started before it opened. Touch requires minimal `touchmove`s, and press-less clicks (keyboard, assistive technology) are always accepted.
   * - `sloppy` fires on `pointerdown` for mouse, while for touch it fires on `touchend` (within 1 second) or while scrolling away after `touchstart`.
   */
  outsidePressEvent?:
    | PressType
    | {
        mouse: PressType;
        touch: PressType;
      }
    | (() =>
        | PressType
        | {
            mouse: PressType;
            touch: PressType;
          })
    | undefined;
  /**
   * Determines whether event listeners bubble upwards through a tree of
   * floating elements. A boolean applies to both the Escape key and outside presses. By default,
   * and with the object form, outside presses bubble and the Escape key bubbles only when
   * `escapeKey` is `true`.
   * `escapeKey` also determines whether an Escape that reaches the document, rather than a
   * floating element, propagates to floating elements opened earlier, even when they share no
   * `PopupTree`.
   */
  bubbles?: boolean | { escapeKey?: boolean | undefined } | undefined;
}

/**
 * Closes the floating element when a dismissal is requested — by default, when
 * the user presses the `escape` key or outside of the floating element.
 * @see https://floating-ui.com/docs/useDismiss
 *
 * Solid: `props` is read lazily. Returns a live props object.
 */
export function useDismiss(
  storeParam: PopupInteractionStore | Accessor<PopupInteractionStore>,
  props: UseDismissProps = {},
): ElementProps {
  // Solid: see the file header.
  const store =
    typeof storeParam === 'function' ? storeParam : (): PopupInteractionStore => storeParam;
  const enabled = () => props.enabled ?? true;
  const escapeKey = () => props.escapeKey ?? true;
  const referencePress = () => props.referencePress;
  const bubbles = () => props.bubbles;

  const open = () => store().select('open');
  const positionerElement = () => store().select('positionerElement');
  // Read by the handlers, which can run in an effect's cleanup (`clearInsideReactTree`).
  const storeContext = () => untrack(store).context;

  const tree = () => store().select('popupTree');
  const outsidePress = (event: MouseEvent | TouchEvent) =>
    (props.outsidePress ?? alwaysTrue)(event);
  const getOutsidePressEventProp = () => props.outsidePressEvent ?? 'sloppy';

  const escapeKeyBubbles = () => {
    const bubblesValue = bubbles();
    return typeof bubblesValue === 'boolean' ? bubblesValue : (bubblesValue?.escapeKey ?? false);
  };
  const outsidePressBubbles = () => bubbles() !== false;

  const pressStartedInsideRef = { current: false };
  const pressStartPreventedRef = { current: false };
  // Ignore only the very next outside click after dragging from inside to outside.
  const suppressNextOutsideClickRef = { current: false };
  // A click whose press began before the floating element opened is the tail of that
  // gesture (e.g. the drag-release that opened it), not a new outside press.
  const sawPressWhileOpenRef = { current: false };
  const compositionEndPendingRef = { current: false };
  const currentPointerTypeRef: { current: PointerEvent['pointerType'] } = { current: '' };

  const touchStateRef: {
    current: {
      startTime: number;
      startX: number;
      startY: number;
      dismissOnTouchEnd: boolean;
      dismissOnMouseDown: boolean;
    } | null;
  } = { current: null };

  const cancelDismissOnEndTimeout = useTimeout();
  const clearInsideReactTreeTimeout = useTimeout();
  // Outlives effect re-runs so a pending reset can't leave `compositionEndPendingRef` stuck.
  const compositionTimeout = useTimeout();

  const clearInsideReactTree = () => {
    clearInsideReactTreeTimeout.clear();
    storeContext().insideReactTree = false;
  };

  const isEventWithinOwnElements = (event: Event) => {
    return (
      isEventTargetWithin(event, store().select('positionerElement')) ||
      isEventTargetWithin(event, store().select('anchorElement'))
    );
  };

  const closeOnReferencePress = (event: MouseEvent | PointerEvent) => {
    if (!referencePress()?.()) {
      return;
    }

    store().setOpen(false, createChangeEventDetails(REASONS.triggerPress, event));
  };

  const closeOnEscapeKeyDown = (event: KeyboardEvent) => {
    if (!open() || !enabled() || !escapeKey() || event.key !== 'Escape') {
      return;
    }

    const native = isReactEvent(event) ? event.nativeEvent : event;
    // Key code 229 indicates that an IME is processing the key event.
    const isImeKey = (native as KeyboardEvent).keyCode === 229;

    // Wait until IME is settled. Pressing `Escape` while composing should
    // close the compose menu, but not the floating element. The ref covers Safari, which fires
    // `compositionend` before `keydown`; the native event identifies an active composition.
    if (compositionEndPendingRef.current || (native as KeyboardEvent).isComposing || isImeKey) {
      return;
    }

    const escapeKeyBubblesValue = escapeKeyBubbles();

    if (
      !escapeKeyBubblesValue &&
      tree()?.hasBlockingChild(store().select('popupNodeId'), 'escapeKeyBubbles')
    ) {
      return;
    }

    const eventDetails = createChangeEventDetails(REASONS.escapeKey, native as KeyboardEvent);

    store().setOpen(false, eventDetails);

    if (!eventDetails.isCanceled) {
      event.preventDefault();
    }

    if (!escapeKeyBubblesValue && !eventDetails.isPropagationAllowed) {
      event.stopPropagation();
    }
  };

  // This popup's open number orders Escape and outside-press ownership (see `openCount`).
  const layer = createMemo<number>((prev) => {
    if (!open()) {
      return 0;
    }
    // Solid: the memo re-runs whenever `open` notifies, also with an unchanged value (a store key
    // synced from an `open` prop getter re-notifies when the getter re-runs). Upstream's `[open]`
    // deps only re-number on a change, so keep the number while the popup stays open.
    if (prev) {
      return prev;
    }
    openCount += 1;
    return openCount;
  });

  const markInsideReactTree = () => {
    storeContext().insideReactTree = true;
    clearInsideReactTreeTimeout.start(0, clearInsideReactTree);
  };

  const markPressStartedInsideReactTree = (event: PointerEvent | MouseEvent) => {
    if (!open() || !enabled() || event.button !== 0) {
      return;
    }

    const target = getTarget(event) as Element | null;

    // Only treat presses that start within the floating DOM subtree as inside.
    // This avoids suppressing parent dismissal when interacting with nested portals.
    if (!contains(store().select('positionerElement'), target)) {
      return;
    }

    if (!pressStartedInsideRef.current) {
      pressStartedInsideRef.current = true;
      pressStartPreventedRef.current = false;
    }
  };

  const markInsidePressStartPrevented = (event: PointerEvent | MouseEvent) => {
    if (!open() || !enabled()) {
      return;
    }

    if (!event.defaultPrevented) {
      return;
    }

    if (pressStartedInsideRef.current) {
      pressStartPreventedRef.current = true;
    }
  };

  // A same-batch close+reopen never renders `open === false`, so only `openchange` can
  // observe that session boundary. The effect below covers controlled flips.
  createEffect(
    () => store().context.events,
    (currentEvents) => {
      function handleOpenChange(details: FloatingUIOpenChangeDetails) {
        // Only the closing half ends the session: `setOpen(true)` on an already-open
        // element (hovering an inactive trigger) must not drop a press mid-gesture.
        if (!details.open) {
          sawPressWhileOpenRef.current = false;
        }
      }

      currentEvents.on('openChange', handleOpenChange);
      return () => {
        currentEvents.off('openChange', handleOpenChange);
      };
    },
  );

  // Not cleared in the listener effect's cleanup, which can run mid-press when a dependency
  // changes. In a closed shadow root, the marker is the only inside-press signal.
  onSettled(() => clearInsideReactTree);

  createEffect(
    () =>
      [
        positionerElement(),
        escapeKey(),
        open(),
        enabled(),
        escapeKeyBubbles(),
        outsidePressBubbles(),
        layer(),
        tree(),
        store(),
      ] as const,
    ([
      positionerElementValue,
      escapeKeyValue,
      openValue,
      enabledValue,
      escapeKeyBubblesValue,
      outsidePressBubblesValue,
      layerValue,
      treeValue,
      currentStore,
    ]) => {
      const currentStoreContext = currentStore.context;
      if (!openValue || !enabledValue) {
        // Reset in the effect body, not the cleanup, which also runs when a dependency
        // changes mid-gesture.
        if (!openValue) {
          sawPressWhileOpenRef.current = false;
          compositionEndPendingRef.current = false;
          currentPointerTypeRef.current = '';
          touchStateRef.current = null;
        }
        return clearInsideReactTree;
      }

      currentStoreContext.escapeKeyBubbles = escapeKeyBubblesValue;
      currentStoreContext.outsidePressBubbles = outsidePressBubblesValue;

      const preventedPressSuppressionTimeout = new Timeout();
      const doc = ownerDocument(positionerElementValue);

      function handleCompositionEnd() {
        // Safari fires `compositionend` before `keydown`, so we need to wait
        // until the next tick before dismissing. Open this bounded window on compositionend
        // even when the composition began while the popup was closed.
        // https://bugs.webkit.org/show_bug.cgi?id=165004
        compositionEndPendingRef.current = true;
        compositionTimeout.start(
          // 0ms or 1ms don't work in Safari. 5ms appears to consistently work.
          // Only apply to WebKit for the test to remain 0ms.
          platform.engine.webkit ? 5 : 0,
          () => {
            compositionEndPendingRef.current = false;
          },
        );
      }

      function suppressImmediateOutsideClickAfterPreventedStart() {
        suppressNextOutsideClickRef.current = true;
        // Firefox can emit the synthetic outside click in a later task after
        // pointer lock exit, so microtask clearing is too early here.
        preventedPressSuppressionTimeout.start(0, () => {
          suppressNextOutsideClickRef.current = false;
        });
      }

      function resetPressStartState() {
        pressStartedInsideRef.current = false;
        pressStartPreventedRef.current = false;
      }

      function getOutsidePressEvent(): PressType {
        const type = currentPointerTypeRef.current as 'pen' | 'mouse' | 'touch' | '';
        const computedType = type === 'pen' || !type ? 'mouse' : type;

        const outsidePressEventValue = getOutsidePressEventProp();
        const resolved =
          typeof outsidePressEventValue === 'function'
            ? outsidePressEventValue()
            : outsidePressEventValue;

        if (typeof resolved === 'string') {
          return resolved;
        }

        return resolved[computedType];
      }

      function shouldIgnoreEvent(event: Event) {
        const computedOutsidePressEvent = getOutsidePressEvent();
        return (
          (computedOutsidePressEvent === 'intentional' && event.type !== 'click') ||
          (computedOutsidePressEvent === 'sloppy' && event.type === 'click')
        );
      }

      function isEventWithinFloatingTree(event: Event) {
        return (
          isEventWithinOwnElements(event) ||
          treeValue
            ?.descendants(currentStore.select('popupNodeId'))
            .some((node) => isEventTargetWithin(event, node.context?.elements.floating))
        );
      }

      function closeOnPressOutside(event: MouseEvent | PointerEvent | TouchEvent) {
        if (shouldIgnoreEvent(event)) {
          // A new press began outside the floating element and its trigger. Clear any
          // leftover drag-out suppression so this press's eventual click can dismiss.
          if (event.type !== 'click' && !isEventWithinOwnElements(event)) {
            preventedPressSuppressionTimeout.clear();
            suppressNextOutsideClickRef.current = false;
          }
          clearInsideReactTree();
          return;
        }

        if (currentStoreContext.insideReactTree) {
          clearInsideReactTree();
          return;
        }

        if ((pressLayers.get(event) ?? 0) > layerValue) {
          return;
        }

        const target = getTarget(event);
        const inertSelector = `[${createAttribute('inert')}]`;
        const targetRoot = isElement(target) ? target.getRootNode() : null;
        const markers = Array.from(
          (isShadowRoot(targetRoot)
            ? targetRoot
            : ownerDocument(currentStore.select('positionerElement'))
          ).querySelectorAll(inertSelector),
        );

        const triggers = currentStoreContext.triggerElements;

        // If another trigger is clicked, don't close the floating element.
        if (
          triggers.hasMatchingElement((trigger) => contains(trigger, target as Element | null))
        ) {
          return;
        }

        let targetRootAncestor = isElement(target) ? target : null;
        while (targetRootAncestor && !isLastTraversableNode(targetRootAncestor)) {
          const nextParent = getParentNode(targetRootAncestor);
          if (isLastTraversableNode(nextParent) || !isElement(nextParent)) {
            break;
          }

          targetRootAncestor = nextParent;
        }

        // Check if the click occurred on a third-party element injected after the
        // floating element rendered.
        if (
          markers.length &&
          isElement(target) &&
          !isRootElement(target) &&
          // Clicked on a direct ancestor (e.g. FloatingOverlay).
          !contains(target, currentStore.select('positionerElement')) &&
          // If the target root element contains none of the markers, then the
          // element was injected after the floating element rendered.
          markers.every((marker) => !contains(targetRootAncestor, marker))
        ) {
          return;
        }

        // Check if the click occurred on the scrollbar
        // Skip for touch events: scrollbars don't receive touch events on most platforms
        if (isHTMLElement(target) && !('touches' in event)) {
          const lastTraversableNode = isLastTraversableNode(target);
          const style = getComputedStyle(target);
          const scrollRe = /auto|scroll/;
          const isScrollableX = lastTraversableNode || scrollRe.test(style.overflowX);
          const isScrollableY = lastTraversableNode || scrollRe.test(style.overflowY);

          const canScrollX =
            isScrollableX && target.clientWidth > 0 && target.scrollWidth > target.clientWidth;
          const canScrollY =
            isScrollableY && target.clientHeight > 0 && target.scrollHeight > target.clientHeight;

          const isRTL = style.direction === 'rtl';

          // Check click position relative to scrollbar.
          // In some browsers it is possible to change the <body> (or window)
          // scrollbar to the left side, but is very rare and is difficult to
          // check for. Plus, for modal dialogs with backdrops, it is more
          // important that the backdrop is checked but not so much the window.
          const pressedVerticalScrollbar =
            canScrollY &&
            (isRTL
              ? event.offsetX <= target.offsetWidth - target.clientWidth
              : event.offsetX > target.clientWidth);

          const pressedHorizontalScrollbar = canScrollX && event.offsetY > target.clientHeight;

          if (pressedVerticalScrollbar || pressedHorizontalScrollbar) {
            return;
          }
        }

        if (isEventWithinFloatingTree(event)) {
          return;
        }

        // Only `click` events reach this point in intentional mode.
        if (getOutsidePressEvent() === 'intentional') {
          // Press-less clicks (keyboard, assistive technology, `element.click()`) report no
          // click count; `isVirtualClick` also catches the ones that do.
          if (
            (event as MouseEvent).detail !== 0 &&
            !isVirtualClick(event as MouseEvent) &&
            !sawPressWhileOpenRef.current
          ) {
            return;
          }

          // A press that starts inside and ends outside gets one suppressed
          // outside click. Run this after inside-target checks so inside clicks
          // don't consume the one-shot suppression.
          if (suppressNextOutsideClickRef.current) {
            preventedPressSuppressionTimeout.clear();
            suppressNextOutsideClickRef.current = false;
            return;
          }
        }

        if (!outsidePress(event)) {
          return;
        }

        if (
          treeValue?.hasBlockingChild(currentStore.select('popupNodeId'), 'outsidePressBubbles')
        ) {
          return;
        }

        currentStore.setOpen(false, createChangeEventDetails(REASONS.outsidePress, event));
        clearInsideReactTree();
      }

      function handlePointerDown(event: PointerEvent) {
        if (
          getOutsidePressEvent() !== 'sloppy' ||
          event.pointerType === 'touch' ||
          !currentStore.select('open') ||
          isEventWithinOwnElements(event)
        ) {
          return;
        }

        closeOnPressOutside(event);
      }

      function handleTouchStart(event: TouchEvent) {
        if (
          getOutsidePressEvent() !== 'sloppy' ||
          !currentStore.select('open') ||
          isEventWithinOwnElements(event)
        ) {
          return;
        }

        const touch = event.touches[0];
        if (touch) {
          touchStateRef.current = {
            startTime: Date.now(),
            startX: touch.clientX,
            startY: touch.clientY,
            dismissOnTouchEnd: false,
            dismissOnMouseDown: true,
          };

          cancelDismissOnEndTimeout.start(1000, () => {
            if (touchStateRef.current) {
              touchStateRef.current.dismissOnTouchEnd = false;
              touchStateRef.current.dismissOnMouseDown = false;
            }
          });
        }
      }

      function addTargetEventListenerOnce<EventType extends Event>(
        event: EventType,
        listener: (event: EventType) => void,
      ) {
        const target = getTarget(event);

        if (!target) {
          return;
        }

        // If propagation stops before the target, this runs on the next event of the type to reach
        // it instead, which must not be handled as the stopped one.
        const unsubscribe = addEventListener(target, event.type, (currentEvent) => {
          unsubscribe();
          if (currentEvent === event) {
            listener(event);
          }
        });
      }

      function handleTouchStartCapture(event: TouchEvent) {
        currentPointerTypeRef.current = 'touch';
        addTargetEventListenerOnce(event, handleTouchStart);
      }

      function closeOnPressOutsideCapture(event: PointerEvent | MouseEvent) {
        cancelDismissOnEndTimeout.clear();

        // Only `pointerdown` marks a press; `mousedown` is its compatibility event, and
        // counting it would misattribute a gesture that started before open.
        if (event.type === 'pointerdown') {
          // Only a primary press can produce a `click`.
          if (event.button === 0) {
            sawPressWhileOpenRef.current = true;
          }
          currentPointerTypeRef.current = (event as PointerEvent).pointerType;
        }

        if (
          event.type === 'mousedown' &&
          touchStateRef.current &&
          !touchStateRef.current.dismissOnMouseDown
        ) {
          return;
        }

        addTargetEventListenerOnce(event, (targetEvent) => {
          if (targetEvent.type === 'pointerdown') {
            handlePointerDown(targetEvent as PointerEvent);
          } else {
            closeOnPressOutside(targetEvent as MouseEvent);
          }
        });
      }

      function handlePressEndCapture(event: PointerEvent | MouseEvent) {
        // A cancelled gesture produces no click. Not cleared on `pointerup`: the click
        // fires after it and must still find the press.
        if (event.type === 'pointercancel') {
          sawPressWhileOpenRef.current = false;
        }

        if (!pressStartedInsideRef.current) {
          return;
        }

        const pressStartedInsideDefaultPrevented = pressStartPreventedRef.current;
        resetPressStartState();

        if (getOutsidePressEvent() !== 'intentional') {
          return;
        }

        if (event.type === 'pointercancel') {
          if (pressStartedInsideDefaultPrevented) {
            suppressImmediateOutsideClickAfterPreventedStart();
          }
          return;
        }

        if (isEventWithinFloatingTree(event)) {
          return;
        }

        // If pointerdown was prevented, no click may be generated for that
        // interaction. However, Firefox may still emit an immediate click after
        // pointerup (e.g. NumberField scrub with pointer lock), so suppress for
        // one tick to absorb that synthetic click only.
        if (pressStartedInsideDefaultPrevented) {
          suppressImmediateOutsideClickAfterPreventedStart();
          return;
        }

        // Avoid suppressing when outsidePress explicitly ignores this target.
        if (!outsidePress(event as MouseEvent)) {
          return;
        }

        preventedPressSuppressionTimeout.clear();
        suppressNextOutsideClickRef.current = true;
        clearInsideReactTree();
      }

      function handleTouchMove(event: TouchEvent) {
        if (
          getOutsidePressEvent() !== 'sloppy' ||
          !touchStateRef.current ||
          isEventWithinOwnElements(event)
        ) {
          return;
        }

        const touch = event.touches[0];
        if (!touch) {
          return;
        }

        const deltaX = Math.abs(touch.clientX - touchStateRef.current.startX);
        const deltaY = Math.abs(touch.clientY - touchStateRef.current.startY);
        const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

        if (distance > 5) {
          touchStateRef.current.dismissOnTouchEnd = true;
        }

        if (distance > 10) {
          closeOnPressOutside(event);
          cancelDismissOnEndTimeout.clear();
          touchStateRef.current = null;
        }
      }

      function handleTouchMoveCapture(event: TouchEvent) {
        addTargetEventListenerOnce(event, handleTouchMove);
      }

      function handleTouchEnd(event: TouchEvent) {
        if (
          getOutsidePressEvent() !== 'sloppy' ||
          !touchStateRef.current ||
          isEventWithinOwnElements(event)
        ) {
          return;
        }

        if (touchStateRef.current.dismissOnTouchEnd) {
          closeOnPressOutside(event);
        }

        cancelDismissOnEndTimeout.clear();
        touchStateRef.current = null;
      }

      function handleTouchEndCapture(event: TouchEvent) {
        addTargetEventListenerOnce(event, handleTouchEnd);
      }

      // Recorded in the capture phase, so every open floating element has claimed the press before
      // the target-phase `closeOnPressOutside` checks run.
      function recordPressLayer(event: Event) {
        if (isEventTargetWithin(event, currentStore.select('positionerElement'))) {
          pressLayers.set(event, Math.max(pressLayers.get(event) ?? 0, layerValue));
        }
      }

      const unsubscribe = mergeCleanups(
        addEventListener(doc, 'pointerdown', recordPressLayer, true),
        addEventListener(doc, 'mousedown', recordPressLayer, true),
        addEventListener(doc, 'click', recordPressLayer, true),
        addEventListener(doc, 'touchmove', recordPressLayer, { capture: true, passive: true }),
        addEventListener(doc, 'touchend', recordPressLayer, { capture: true, passive: true }),
        escapeKeyValue &&
          mergeCleanups(
            addEventListener(
              doc,
              'keydown',
              (event) => {
                if (!escapeKeyBubblesValue) {
                  escapeLayers.set(event, Math.max(escapeLayers.get(event) ?? 0, layerValue));
                }
              },
              true,
            ),
            addEventListener(doc, 'keydown', (event) => {
              if (layerValue >= (escapeLayers.get(event) ?? 0)) {
                closeOnEscapeKeyDown(event);
              }
            }),
            addEventListener(doc, 'compositionend', handleCompositionEnd),
          ),
        addEventListener(doc, 'click', closeOnPressOutsideCapture, true),
        addEventListener(doc, 'pointerdown', closeOnPressOutsideCapture, true),
        addEventListener(doc, 'pointerup', handlePressEndCapture, true),
        addEventListener(doc, 'pointercancel', handlePressEndCapture, true),
        addEventListener(doc, 'mousedown', closeOnPressOutsideCapture, true),
        addEventListener(doc, 'mouseup', handlePressEndCapture, true),
        addEventListener(doc, 'touchstart', handleTouchStartCapture, {
          capture: true,
          passive: true,
        }),
        addEventListener(doc, 'touchmove', handleTouchMoveCapture, {
          capture: true,
          passive: true,
        }),
        addEventListener(doc, 'touchend', handleTouchEndCapture, {
          capture: true,
          passive: true,
        }),
      );

      return () => {
        unsubscribe();
        preventedPressSuppressionTimeout.clear();
        resetPressStartState();
        suppressNextOutsideClickRef.current = false;
      };
    },
  );

  // Solid: the floating props' capture handlers (see the file header).
  createEffect(
    () => [enabled(), positionerElement()] as const,
    ([enabledValue, positionerElementValue]) => {
      if (!enabledValue || !positionerElementValue) {
        return undefined;
      }

      // React also runs these for events from portaled descendants of the floating element's React
      // tree, such as a nested popup. Its popup tree descendants, and portals rendered inside its
      // own portal (a nested Dialog, for example), stand in for them: their presses reach the
      // document's capture phase without passing through this positioner.
      const doc = ownerDocument(positionerElementValue);
      const forDescendants =
        <E extends Event>(handler: (event: E) => void) =>
        (event: E) => {
          const target = getTarget(event) as Element | null;
          if (
            !contains(positionerElementValue, target) &&
            (tree()?.descendantContains(store().select('popupNodeId'), target, true) ||
              isTargetInNestedPortal(getPortalNode(positionerElementValue), target) ||
              isInSolidPortalTree(positionerElementValue, target))
          ) {
            handler(event);
          }
        };

      return mergeCleanups(
        addEventListener(doc, 'click', forDescendants(markInsideReactTree), true),
        addEventListener(doc, 'mousedown', forDescendants(markInsideReactTree), true),
        addEventListener(doc, 'pointerdown', forDescendants(markInsideReactTree), true),
        addEventListener(doc, 'mouseup', forDescendants(markInsideReactTree), true),
        addEventListener(positionerElementValue, 'click', markInsideReactTree, true),
        addEventListener(
          positionerElementValue,
          'mousedown',
          (event) => {
            markInsideReactTree();
            markPressStartedInsideReactTree(event);
          },
          true,
        ),
        addEventListener(
          positionerElementValue,
          'pointerdown',
          (event) => {
            markInsideReactTree();
            markPressStartedInsideReactTree(event);
          },
          true,
        ),
        addEventListener(positionerElementValue, 'mouseup', markInsideReactTree, true),
        addEventListener(positionerElementValue, 'touchend', markInsideReactTree, {
          capture: true,
          passive: true,
        }),
        addEventListener(positionerElementValue, 'touchmove', markInsideReactTree, {
          capture: true,
          passive: true,
        }),
      );
    },
  );

  const reference: ElementProps['reference'] = {
    onKeyDown: closeOnEscapeKeyDown,
    onPointerDown: closeOnReferencePress,
    onClick: closeOnReferencePress,
  } as ElementProps['reference'];

  const floating: ElementProps['floating'] = {
    onKeyDown: closeOnEscapeKeyDown,
    // `onMouseDown` may be blocked if `event.preventDefault()` is called in
    // `onPointerDown`, such as with <NumberField.ScrubArea>.
    // See https://github.com/mui/base-ui/pull/3379
    onPointerDown: markInsidePressStartPrevented,
    onMouseDown: markInsidePressStartPrevented,
    // Solid: `onClickCapture`, `onMouseDownCapture`, `onPointerDownCapture`, `onMouseUpCapture`,
    // `onTouchEndCapture` and `onTouchMoveCapture` are listeners on the positioner element (see the
    // file header).
  } as ElementProps['floating'];

  return createLiveProps(() => (enabled() ? { reference, floating, trigger: reference } : {}));
}

/**
 * Solid-only: whether `target` is content that a Solid `<Portal>` rendered from inside `container`.
 * Solid tags a portal's top-level nodes with `_$host` (the DOM parent the `<Portal>` sits in), which
 * its delegated events follow; walking it stands in for React's synthetic event propagation through
 * `createPortal`, which upstream relies on.
 */
function isInSolidPortalTree(container: Element, target: Element | null) {
  let node: Node | null = target;
  let crossedPortal = false;
  while (node) {
    if (node === container) {
      return crossedPortal;
    }
    const host = (node as { _$host?: Node | null })._$host;
    if (host) {
      crossedPortal = true;
      node = host;
    } else {
      node = node.parentNode;
    }
  }
  return false;
}
