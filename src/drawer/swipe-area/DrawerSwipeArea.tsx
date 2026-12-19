// Port of packages/react/src/drawer/swipe-area/DrawerSwipeArea.tsx
//
// Solid: a plain function component; the component's `ref` stays in the element props. Context
// and store reads are accessors, and `useSwipeDismiss` takes getters and returns live props.
// Handlers receive native events. Upstream re-applies the swipe movement from a layout effect with
// no deps (after every commit); here an effect re-applies it when the popup state it depends on
// changes (open, mounted, popup element, transition status), because Solid re-renders nothing else.
import { createEffect, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { ownerDocument } from '../../base-utils/owner';
import { clamp } from '../../base-utils/clamp';
import { signal } from '../../base-utils/signal';
import { useDialogRootContext } from '../../dialog/root/DialogRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { NOOP } from '../../internals/noop';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { getDisplacement, useSwipeDismiss } from '../../utils/useSwipeDismiss';
import type { SwipeDirection } from '../../utils/useSwipeDismiss';
import { getElementTransform } from '../../utils/getElementTransform';
import * as DrawerPopupCssVars from '../popup/DrawerPopupCssVars';
import * as DrawerPopupDataAttributes from '../popup/DrawerPopupDataAttributes';
import * as DrawerBackdropCssVars from '../backdrop/DrawerBackdropCssVars';
import { useDrawerRootContext } from '../root/DrawerRootContext';
import type { DrawerSwipeDirection } from '../root/DrawerRootContext';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useTriggerRegistration } from '../../utils/popups/popupStoreUtils';
import { useDrawerProviderContext } from '../provider/DrawerProviderContext';
import { isVirtualClick } from '../../utils/popups/event';
import * as DrawerSwipeAreaDataAttributes from './DrawerSwipeAreaDataAttributes';

const DEFAULT_SWIPE_OPEN_RATIO = 0.5;
const MIN_SWIPE_START_DISTANCE = 1;
const VELOCITY_THRESHOLD = 0.1;
const FALLBACK_SWIPE_OPEN_THRESHOLD = 40;

const SWIPE_AREA_OPEN_HOOK: Record<string, string> = {
  [DrawerSwipeAreaDataAttributes.open]: '',
};

const SWIPE_AREA_CLOSED_HOOK: Record<string, string> = {
  [DrawerSwipeAreaDataAttributes.closed]: '',
};

const SWIPE_AREA_SWIPING_HOOK: Record<string, string> = {
  [DrawerSwipeAreaDataAttributes.swiping]: '',
};

const SWIPE_AREA_DISABLED_HOOK: Record<string, string> = {
  [DrawerSwipeAreaDataAttributes.disabled]: '',
};

const stateAttributesMapping: StateAttributesMapping<DrawerSwipeAreaState> = {
  open(value) {
    return value ? SWIPE_AREA_OPEN_HOOK : SWIPE_AREA_CLOSED_HOOK;
  },
  swiping(value) {
    return value ? SWIPE_AREA_SWIPING_HOOK : null;
  },
  swipeDirection(value) {
    return { [DrawerSwipeAreaDataAttributes.swipeDirection]: value };
  },
  disabled(value) {
    return value ? SWIPE_AREA_DISABLED_HOOK : null;
  },
};

const oppositeSwipeDirection: Record<DrawerSwipeDirection, DrawerSwipeDirection> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

// Touch input is handled through touch events instead.
function ignoreTouchPointer(handler: () => ((event: PointerEvent) => void) | undefined) {
  return (event: PointerEvent) => {
    if (event.pointerType !== 'touch') {
      handler()?.(event);
    }
  };
}

/**
 * An invisible area that listens for swipe gestures to open the drawer.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Drawer](https://base-ui.com/react/components/drawer)
 */
export function DrawerSwipeArea(componentProps: DrawerSwipeArea.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'disabled',
    'swipeDirection',
  );
  const disabled = () => componentProps.disabled ?? false;

  const store = useDialogRootContext();
  const drawerRootContext = useDrawerRootContext();
  const { swipeAreaActiveRef } = drawerRootContext;
  const swipeDirection = () => drawerRootContext.swipeDirection;
  const frontmostHeight = () => drawerRootContext.frontmostHeight;
  const providerContext = useDrawerProviderContext();

  const [swipeActive, setSwipeActive] = signal(false);

  const swipeAreaRef: { current: HTMLDivElement | null } = { current: null };
  const swipeStartEventRef: { current: PointerEvent | TouchEvent | null } = { current: null };
  const openedBySwipeRef = { current: false };
  const dragDeltaRef = { current: { x: 0, y: 0 } };
  const closedOffsetRef: { current: number | null } = { current: null };
  // Non-null while the swipe movement styles are applied.
  const swipePopupElementRef: { current: HTMLElement | null } = { current: null };
  const swipeBackdropElementRef: { current: HTMLElement | null } = { current: null };
  const popupTransitionRef: { current: string | null } = { current: null };
  const releaseGuardCleanupRef: { current: () => void } = { current: NOOP };

  const swipeAreaId = useBaseUiId(() => componentProps.id as string | undefined);
  const registerTrigger = useTriggerRegistration(swipeAreaId, () => store);

  // `registerTrigger` is stable, so the ref does not re-fire when the id changes: re-register the
  // rendered element here instead.
  createEffect(swipeAreaId, () => {
    registerTrigger(swipeAreaRef.current);
    return () => registerTrigger(null);
  });

  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const popupElementState = store.useState('popupElement');
  const transitionStatus = store.useState('transitionStatus');

  const resetDragDelta = () => {
    dragDeltaRef.current.x = 0;
    dragDeltaRef.current.y = 0;
  };

  const resolvedSwipeDirection = (): DrawerSwipeDirection =>
    componentProps.swipeDirection ?? oppositeSwipeDirection[swipeDirection()];
  const dismissDirection = () => oppositeSwipeDirection[resolvedSwipeDirection()];
  // The open and dismiss directions share an axis.
  const isHorizontal = () => dismissDirection() === 'left' || dismissDirection() === 'right';
  const enabled = () => !disabled() && (!open() || swipeActive());

  const enableDismissAfterRelease = () => {
    releaseGuardCleanupRef.current();

    const doc = ownerDocument(swipeAreaRef.current);

    function restore(event?: MouseEvent) {
      // The gesture's trailing release click is the one physical click with no `pointerdown` of
      // its own. Ignore it and keep waiting, so it cannot dismiss the drawer it just opened,
      // while a click-only activation (keyboard or assistive tech) still re-enables in time.
      if (event?.type === 'click' && event.detail !== 0 && !isVirtualClick(event)) {
        return;
      }

      releaseGuardCleanupRef.current = NOOP;
      doc.removeEventListener('pointerdown', restore, true);
      doc.removeEventListener('click', restore, true);
      store.context.outsidePressEnabledRef.current = true;
    }

    // The pointerup that ends a swipe-open gesture synthesizes a `click`. When the drag released
    // outside the popup (e.g. it was dragged past the popup's size), that click would be treated as
    // an outside press and immediately dismiss the drawer that was just opened. Keep outside-press
    // dismissal disabled until the next interaction that isn't that release click: a deliberate
    // outside press starts with a `pointerdown`, and a click-only activation (keyboard or
    // assistive tech) is distinguishable from a physical release. This is deterministic, unlike
    // re-enabling on a timer that can race the synthesized click and dismiss at random.
    //
    // `restore` runs in document capture, ahead of floating-ui's own outside-press check (which
    // happens on the event target, after capture), so the triggering press still dismisses.
    releaseGuardCleanupRef.current = restore;
    doc.addEventListener('pointerdown', restore, true);
    doc.addEventListener('click', restore, true);
  };

  function getPopupSize(popupElement: HTMLElement | null) {
    if (!popupElement) {
      return null;
    }

    const size = untrack(isHorizontal) ? popupElement.offsetWidth : popupElement.offsetHeight;
    return size > 0 ? size : null;
  }

  function resolveClosedOffset(popupElement: HTMLElement) {
    const offset = getPopupSize(popupElement);
    if (offset == null) {
      return null;
    }

    const transform = getElementTransform(popupElement);
    const transformOffset = untrack(isHorizontal) ? transform.x : transform.y;
    if (Number.isFinite(transformOffset) && Math.abs(transformOffset) > 0.5) {
      return Math.min(offset, Math.abs(transformOffset));
    }

    return offset;
  }

  // Solid: also runs from effects, so the rendered values are read untracked.
  function applySwipeMovement() {
    untrack(() => {
      const popupElement = store.context.popupRef.current;
      if (!popupElement) {
        return;
      }

      if (!store.select('open') || !store.select('mounted')) {
        return;
      }

      if (closedOffsetRef.current == null) {
        closedOffsetRef.current = resolveClosedOffset(popupElement);
      }

      const closedOffset = closedOffsetRef.current;
      if (closedOffset === null) {
        return;
      }

      const horizontal = isHorizontal();
      const { x, y } = dragDeltaRef.current;
      const displacement = getDisplacement(resolvedSwipeDirection(), x, y);
      const clampedDisplacement = Math.max(0, displacement);
      const dampedDisplacement =
        clampedDisplacement > closedOffset
          ? closedOffset + Math.sqrt(clampedDisplacement - closedOffset)
          : clampedDisplacement;
      const remaining = closedOffset - dampedDisplacement;
      const directionSign =
        dismissDirection() === 'left' || dismissDirection() === 'up' ? -1 : 1;
      const movement = remaining * directionSign;
      const movementX = horizontal ? movement : 0;
      const movementY = horizontal ? 0 : movement;
      const openProgress = clamp(clampedDisplacement / closedOffset, 0, 1);

      popupElement.style.setProperty(DrawerPopupCssVars.swipeMovementX, `${movementX}px`);
      popupElement.style.setProperty(DrawerPopupCssVars.swipeMovementY, `${movementY}px`);
      popupElement.setAttribute(DrawerPopupDataAttributes.swiping, '');
      swipePopupElementRef.current = popupElement;
      if (popupTransitionRef.current === null) {
        popupTransitionRef.current = popupElement.style.transition;
      }
      popupElement.style.transition = 'none';

      const height = frontmostHeight();
      const backdropElement = store.context.backdropRef.current;
      if (backdropElement) {
        backdropElement.setAttribute(DrawerPopupDataAttributes.swiping, '');
        swipeBackdropElementRef.current = backdropElement;
        // `openProgress` is within [0, 1], so its complement is too.
        backdropElement.style.setProperty(
          DrawerBackdropCssVars.swipeProgress,
          `${1 - openProgress}`,
        );
        if (openProgress > 0 && height > 0) {
          backdropElement.style.setProperty(DrawerPopupCssVars.height, `${height}px`);
        } else {
          backdropElement.style.removeProperty(DrawerPopupCssVars.height);
        }
      }

      providerContext?.visualStateStore.set({
        swipeProgress: openProgress,
        frontmostHeight: openProgress > 0 ? height : 0,
      });
      swipeAreaActiveRef.current = true;
    });
  }

  const clearSwipeStyles = () => {
    const popupElement = swipePopupElementRef.current;
    if (popupElement) {
      popupElement.style.removeProperty(DrawerPopupCssVars.swipeMovementX);
      popupElement.style.removeProperty(DrawerPopupCssVars.swipeMovementY);
      popupElement.removeAttribute(DrawerPopupDataAttributes.swiping);
    }

    if (popupElement && popupTransitionRef.current !== null) {
      popupElement.style.transition = popupTransitionRef.current;
      popupTransitionRef.current = null;
    }

    const backdropElement = swipeBackdropElementRef.current;
    if (backdropElement) {
      backdropElement.removeAttribute(DrawerPopupDataAttributes.swiping);
      backdropElement.style.setProperty(DrawerBackdropCssVars.swipeProgress, '0');
      backdropElement.style.removeProperty(DrawerPopupCssVars.height);
    }

    providerContext?.visualStateStore.set({ swipeProgress: 0, frontmostHeight: 0 });
    swipePopupElementRef.current = null;
    swipeBackdropElementRef.current = null;
    swipeAreaActiveRef.current = false;
  };

  function setDrawerOpen(nextOpen: boolean, event: PointerEvent | TouchEvent) {
    if (nextOpen) {
      openedBySwipeRef.current = true;
    }
    store.setOpen(
      nextOpen,
      createChangeEventDetails(REASONS.swipe, event, swipeAreaRef.current!) as Parameters<
        typeof store.setOpen
      >[1],
    );
  }

  function resetSwipeInteractionState() {
    swipeStartEventRef.current = null;
    openedBySwipeRef.current = false;
    closedOffsetRef.current = null;
    setSwipeActive(false);
  }

  function finishSwipeInteraction() {
    resetSwipeInteractionState();
    enableDismissAfterRelease();
    resetDragDelta();
    clearSwipeStyles();
  }

  const swipe = useSwipeDismiss({
    get enabled() {
      return enabled();
    },
    get directions() {
      return [resolvedSwipeDirection()];
    },
    elementRef: swipeAreaRef,
    trackDrag: false,
    movementCssVars: {
      x: DrawerPopupCssVars.swipeMovementX,
      y: DrawerPopupCssVars.swipeMovementY,
    },
    onSwipeStart(event) {
      releaseGuardCleanupRef.current();
      store.context.outsidePressEnabledRef.current = false;
      swipeStartEventRef.current = event;
      openedBySwipeRef.current = false;
      setSwipeActive(true);
      resetDragDelta();
    },
    onProgress(_progress, details) {
      const swipeStartEvent = swipeStartEventRef.current;
      if (!details || !swipeStartEvent) {
        return;
      }

      dragDeltaRef.current.x = details.deltaX;
      dragDeltaRef.current.y = details.deltaY;

      const direction = untrack(resolvedSwipeDirection);
      if (details.direction !== direction) {
        return;
      }

      const displacement = getDisplacement(direction, details.deltaX, details.deltaY);
      if (!openedBySwipeRef.current) {
        if (displacement < MIN_SWIPE_START_DISTANCE) {
          return;
        }

        if (!store.select('open')) {
          setDrawerOpen(true, swipeStartEvent);
        }
      }

      applySwipeMovement();
    },
    onRelease({ event, direction, deltaX, deltaY, releaseVelocityX, releaseVelocityY }) {
      const swipeAreaDirection = untrack(resolvedSwipeDirection);
      const displacement = getDisplacement(swipeAreaDirection, deltaX, deltaY);
      const releaseVelocity = getDisplacement(
        swipeAreaDirection,
        releaseVelocityX,
        releaseVelocityY,
      );
      const popupSize = getPopupSize(store.context.popupRef.current);
      const threshold =
        popupSize == null ? FALLBACK_SWIPE_OPEN_THRESHOLD : popupSize * DEFAULT_SWIPE_OPEN_RATIO;
      const shouldOpen =
        direction === swipeAreaDirection &&
        (displacement >= threshold || releaseVelocity >= VELOCITY_THRESHOLD) &&
        !untrack(disabled);

      // Opens a drawer that is still closed, or closes one this swipe opened.
      if (shouldOpen ? !store.select('open') : openedBySwipeRef.current && store.select('open')) {
        setDrawerOpen(shouldOpen, event);
      }

      finishSwipeInteraction();

      return false;
    },
    onCancel: finishSwipeInteraction,
  });

  const resetSwipe = swipe.reset;

  // The commit that opens the drawer re-renders the popup, resetting `--swipe-movement-*` to `0px`
  // (the viewport isn't swiping). Re-assert after the DOM mutation but before paint.
  createEffect(
    () => [swipeActive(), open(), mounted(), popupElementState(), transitionStatus()] as const,
    ([active]) => {
      if (active && swipePopupElementRef.current) {
        applySwipeMovement();
      }
    },
  );

  createEffect(enabled, (isEnabled) => {
    if (!isEnabled) {
      if (untrack(swipeActive)) {
        enableDismissAfterRelease();
      }
      resetSwipe();
      resetDragDelta();
      clearSwipeStyles();
      resetSwipeInteractionState();
    }
  });

  onCleanup(() => {
    releaseGuardCleanupRef.current();
    store.context.outsidePressEnabledRef.current = true;
  });

  const state: DrawerSwipeAreaState = {
    get open() {
      return open();
    },
    get swiping() {
      return swipe.swiping;
    },
    get swipeDirection() {
      return resolvedSwipeDirection();
    },
    get disabled() {
      return disabled();
    },
  };

  return useRenderElement('div', componentProps, {
    state,
    ref: [
      (node: HTMLDivElement) => {
        swipeAreaRef.current = node;
      },
      registerTrigger,
    ],
    stateAttributesMapping,
    props: [
      {
        role: 'presentation',
        'aria-hidden': 'true',
        get style() {
          return {
            'pointer-events': !enabled() ? 'none' : undefined,
            'touch-action': isHorizontal() ? 'pan-y' : 'pan-x',
          } as JSX.CSSProperties;
        },
        onPointerDown(event: PointerEvent) {
          if (event.pointerType === 'touch') {
            return;
          }
          swipe.pointerProps.onPointerDown?.(event);

          // Prevent native text selection/drag gestures from competing with swipe-open dragging.
          if (event.cancelable) {
            event.preventDefault();
          }
        },
        onPointerMove: ignoreTouchPointer(() => swipe.pointerProps.onPointerMove),
        onPointerUp: ignoreTouchPointer(() => swipe.pointerProps.onPointerUp),
        onPointerCancel: ignoreTouchPointer(() => swipe.pointerProps.onPointerCancel),
      },
      swipe.touchProps,
      {
        get id() {
          return swipeAreaId();
        },
      },
      elementProps,
    ],
  });
}

export interface DrawerSwipeAreaProps extends BaseUIComponentProps<'div', DrawerSwipeAreaState> {
  /**
   * Whether the swipe area is disabled.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * The swipe direction that opens the drawer.
   * Defaults to the opposite of `Drawer.Root` `swipeDirection`.
   */
  swipeDirection?: DrawerSwipeDirection | undefined;
}

export interface DrawerSwipeAreaState {
  /**
   * Whether the drawer is currently open.
   */
  open: boolean;
  /**
   * Whether the swipe area is currently being swiped.
   */
  swiping: boolean;
  /**
   * The swipe direction that opens the drawer.
   */
  swipeDirection: SwipeDirection;
  /**
   * Whether the swipe area is disabled.
   */
  disabled: boolean;
}

export namespace DrawerSwipeArea {
  export type Props = DrawerSwipeAreaProps;
  export type State = DrawerSwipeAreaState;
}
