// Port of packages/react/src/toast/root/ToastRoot.tsx
// Solid: runs once.
// - `toast` is read through `componentProps.toast` (render lists with
//   `<For each={toasts()} keyed={(toast) => toast.id}>` so a root keeps its instance across
//   updates, as upstream's `key={toast.id}`).
// - React state becomes signals; handlers read them untracked. The index/offset selectors take
//   the current toast id, so they are read with `store.select` in getters.
// - `ReactDOM.flushSync(update)` becomes `update(); flush()`.
// - The layout effect that initializes the toast is an effect on `[toast.id, transitionStatus]`.
// - Upstream's `swipeEnabled ? handler : undefined` pointer props are handlers that check
//   `swipeEnabled()` when they fire.
// - The context value is a static object with getters, and the element is rendered inside the
//   provider so its children resolve the context. The component's `ref` stays in its element
//   props.
import { createEffect, createMemo, flush, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { ownerDocument } from '../../base-utils/owner';
import { inertValue } from '../../base-utils/inertValue';
import { signal } from '../../base-utils/signal';
import { activeElement, closest, contains, getTarget } from '../../base-utils/shadowDom';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import type { ToastObject as ToastObjectType } from '../useToastManager';
import { ToastRootContext } from './ToastRootContext';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useToastProviderContext } from '../provider/ToastProviderContext';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { useRenderElement } from '../../internals/useRenderElement';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import {
  BASE_UI_SWIPE_IGNORE_SELECTOR,
  LEGACY_SWIPE_IGNORE_SELECTOR,
} from '../../internals/constants';
import {
  applyDirectionalDamping,
  getDismissDirection,
  getDisplacement,
  shouldCancelReverseSwipe,
  updateSwipeCancelBaseline,
} from '../../utils/useSwipeDismiss';
import { getElementTransform } from '../../utils/getElementTransform';
import * as ToastRootCssVars from './ToastRootCssVars';
import * as ToastRootDataAttributes from './ToastRootDataAttributes';
import { useSelection } from '../../base-utils/store/useStore';
import { abortQuietly } from '../../internals/abortQuietly';

export const toastRootStateAttributesMapping: StateAttributesMapping<ToastRootState> = {
  ...transitionStatusMapping,
  swipeDirection(value) {
    return value ? { [ToastRootDataAttributes.swipeDirection]: value } : null;
  },
};

const SWIPE_THRESHOLD = 40;
const MIN_DRAG_THRESHOLD = 1;
const TOAST_SWIPE_IGNORE_SELECTOR = `${BASE_UI_SWIPE_IGNORE_SELECTOR},${LEGACY_SWIPE_IGNORE_SELECTOR}`;

type SwipeDirection = 'up' | 'down' | 'left' | 'right';

/**
 * Groups all parts of an individual toast.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Toast](https://base-ui.com/react/components/toast)
 */
export function ToastRoot(componentProps: ToastRoot.Props): JSX.Element {
  const elementProps = omit(componentProps, 'toast', 'render', 'class', 'style', 'swipeDirection');

  const toast = () => componentProps.toast;

  const isAnchored = () => toast().positionerProps?.anchor !== undefined;

  const swipeDirections = createMemo<SwipeDirection[]>(() => {
    if (isAnchored()) {
      return [];
    }
    const swipeDirection = componentProps.swipeDirection ?? ['down', 'right'];
    return Array.isArray(swipeDirection) ? swipeDirection : [swipeDirection];
  });

  const swipeEnabled = () => swipeDirections().length > 0;

  const store = useToastProviderContext();

  const [currentSwipeDirection, setCurrentSwipeDirection] = signal<SwipeDirection | undefined>(
    undefined,
  );
  const [isSwiping, setIsSwiping] = signal(false);
  const [isRealSwipe, setIsRealSwipe] = signal(false);
  const [dragOffset, setDragOffset] = signal({ x: 0, y: 0 });
  const [initialTransform, setInitialTransform] = signal({ x: 0, y: 0, scale: 1 });
  const [titleId, setTitleId] = signal<string | undefined>();
  const [descriptionId, setDescriptionId] = signal<string | undefined>();
  const [lockedDirection, setLockedDirection] = signal<'horizontal' | 'vertical' | null>(null);

  const rootRef = { current: null as HTMLDivElement | null };
  const lastToastIdRef = { current: undefined as string | undefined };
  const dragStartPosRef = { current: { x: 0, y: 0 } };
  const initialTransformRef = { current: { x: 0, y: 0, scale: 1 } };
  const intendedSwipeDirectionRef = { current: undefined as SwipeDirection | undefined };
  const maxSwipeDisplacementRef = { current: 0 };
  const cancelledSwipeRef = { current: false };
  const swipeCancelBaselineRef = { current: { x: 0, y: 0 } };
  const isFirstPointerMoveRef = { current: false };
  const dragOffsetRef = { current: { x: 0, y: 0 } };
  const activePointerIdRef = { current: null as number | null };
  const dragAbortControllerRef = { current: null as AbortController | null };

  const domIndex = useSelection(() => store.select('toastIndex', toast().id));
  const visibleIndex = useSelection(() => store.select('toastVisibleIndex', toast().id));
  const offsetY = useSelection(() => store.select('toastOffsetY', toast().id));
  const focused = store.useState('focused');
  const expanded = store.useState('expanded');

  useOpenChangeComplete({
    get open() {
      return toast().transitionStatus !== 'ending';
    },
    ref: rootRef,
    onComplete() {
      const currentToast = untrack(toast);
      if (currentToast.transitionStatus === 'ending') {
        store.removeToast(currentToast.id);
      }
    },
  });

  // Recalculates the natural height of the toast and updates it in the toast manager.
  // `flushSync` avoids visual flickers when called from observer callbacks.
  // The store ignores this write while the toast is transitioning out.
  function recalculateHeight(flushSync: boolean = false) {
    const element = rootRef.current;
    if (!element) {
      return;
    }

    const previousHeight = element.style.height;
    element.style.height = 'auto';

    const height = element.offsetHeight;

    element.style.height = previousHeight;

    store.updateToastInternal(untrack(toast).id, {
      ref: rootRef,
      height,
      transitionStatus: undefined,
    });

    if (flushSync) {
      flush();
    }
  }

  // Initialize the toast on mount, and reinitialize when it begins a new lifecycle:
  // re-adding an ending toast retains the same root instance (keyed by `toast.id`), and
  // index-keyed lists can hand an existing instance a different toast.
  createEffect(
    () => [toast().id, toast().transitionStatus] as const,
    ([toastId, transitionStatus]) => {
      const previousToastId = lastToastIdRef.current;
      // `recalculateHeight` clears the `starting` status itself, so bail out on the
      // resulting re-run and on the later `ending` one, which the store discards anyway.
      if (transitionStatus !== 'starting' && previousToastId === toastId) {
        return;
      }

      if (previousToastId !== undefined) {
        // A retained root keeps component-local swipe state from its previous lifecycle;
        // clear it so the toast doesn't stay offset or exit in the swiped direction.
        setCurrentSwipeDirection(undefined);
        setInitialTransform({ x: 0, y: 0, scale: 1 });
        setResolvedDragOffset({ x: 0, y: 0 });
      }

      lastToastIdRef.current = toastId;
      recalculateHeight();
    },
  );

  function setResolvedDragOffset(nextDragOffset: { x: number; y: number }) {
    dragOffsetRef.current = nextDragOffset;
    setDragOffset(nextDragOffset);
  }

  onCleanup(() => {
    abortQuietly(dragAbortControllerRef.current);
    // Solid: React nulls `rootRef` (held by the toast object in the store) on unmount.
    rootRef.current = null;
  });

  function handleSwipeEnd(event: PointerEvent) {
    if (event.pointerId !== activePointerIdRef.current) {
      return;
    }

    activePointerIdRef.current = null;
    abortQuietly(dragAbortControllerRef.current);
    dragAbortControllerRef.current = null;
    setIsSwiping(false);
    setIsRealSwipe(false);
    setLockedDirection(null);

    const resolvedInitialTransform = initialTransformRef.current;
    const resolvedDragOffset = dragOffsetRef.current;
    const deltaX = resolvedDragOffset.x - resolvedInitialTransform.x;
    const deltaY = resolvedDragOffset.y - resolvedInitialTransform.y;
    const dismissDirection =
      event.type === 'pointercancel' || cancelledSwipeRef.current
        ? undefined
        : getDismissDirection(untrack(swipeDirections), deltaX, deltaY, SWIPE_THRESHOLD);

    if (dismissDirection) {
      setCurrentSwipeDirection(dismissDirection);
      store.closeToast(untrack(toast).id);
    } else {
      setResolvedDragOffset({ x: resolvedInitialTransform.x, y: resolvedInitialTransform.y });
      setCurrentSwipeDirection(undefined);
    }
  }

  function handlePointerDown(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (event.button !== 0) {
      return;
    }

    if (event.pointerType === 'touch') {
      store.pauseTimers();
    }

    const target = getTarget(event) as HTMLElement | null;

    const isInteractiveElement = closest(
      target,
      `button,a,input,textarea,[role="button"],${TOAST_SWIPE_IGNORE_SELECTOR}`,
    );

    if (isInteractiveElement) {
      return;
    }

    cancelledSwipeRef.current = false;
    intendedSwipeDirectionRef.current = undefined;
    maxSwipeDisplacementRef.current = 0;
    activePointerIdRef.current = event.pointerId;
    dragStartPosRef.current = { x: event.clientX, y: event.clientY };
    swipeCancelBaselineRef.current = dragStartPosRef.current;

    const element = event.currentTarget;

    const transform = getElementTransform(element);
    initialTransformRef.current = transform;
    setInitialTransform(transform);
    setResolvedDragOffset({
      x: transform.x,
      y: transform.y,
    });

    store.set('hovering', true);
    setIsSwiping(true);
    setIsRealSwipe(false);
    setLockedDirection(null);
    isFirstPointerMoveRef.current = true;

    abortQuietly(dragAbortControllerRef.current);
    const dragAbortController = new AbortController();
    dragAbortControllerRef.current = dragAbortController;

    const doc = ownerDocument(element);
    doc.addEventListener('pointerup', handleSwipeEnd, { signal: dragAbortController.signal });
    doc.addEventListener('pointercancel', handleSwipeEnd, { signal: dragAbortController.signal });

    element.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent) {
    if (event.pointerId !== activePointerIdRef.current) {
      return;
    }

    // Prevent text selection on Safari
    event.preventDefault();

    if (isFirstPointerMoveRef.current) {
      // Adjust the starting position to the current position on the first move
      // to account for the delay between pointerdown and the first pointermove on iOS.
      dragStartPosRef.current = { x: event.clientX, y: event.clientY };
      isFirstPointerMoveRef.current = false;
    }

    const { clientY, clientX, movementX, movementY } = event;
    const directions = untrack(swipeDirections);

    swipeCancelBaselineRef.current = updateSwipeCancelBaseline(
      swipeCancelBaselineRef.current,
      { x: clientX, y: clientY },
      { x: movementX, y: movementY },
    );

    const deltaX = clientX - dragStartPosRef.current.x;
    const deltaY = clientY - dragStartPosRef.current.y;
    const cancelDeltaY = clientY - swipeCancelBaselineRef.current.y;
    const cancelDeltaX = clientX - swipeCancelBaselineRef.current.x;

    const hasHorizontal = directions.includes('left') || directions.includes('right');
    const hasVertical = directions.includes('up') || directions.includes('down');
    let resolvedLockedDirection = untrack(lockedDirection);

    if (!untrack(isRealSwipe) && Math.hypot(deltaX, deltaY) >= MIN_DRAG_THRESHOLD) {
      setIsRealSwipe(true);
      // `lockedDirection` is always reset alongside `isRealSwipe`, so it is
      // still `null` here. Locking is only meaningful when both axes are
      // swipeable; otherwise the single axis already constrains the gesture.
      if (hasHorizontal && hasVertical) {
        resolvedLockedDirection = Math.abs(deltaX) > Math.abs(deltaY) ? 'horizontal' : 'vertical';
        setLockedDirection(resolvedLockedDirection);
      }
    }

    if (!intendedSwipeDirectionRef.current) {
      let candidate: SwipeDirection | undefined;
      if (resolvedLockedDirection === 'vertical') {
        if (deltaY !== 0) {
          candidate = deltaY > 0 ? 'down' : 'up';
        }
      } else if (resolvedLockedDirection === 'horizontal') {
        if (deltaX !== 0) {
          candidate = deltaX > 0 ? 'right' : 'left';
        }
      } else if (Math.abs(deltaX) >= Math.abs(deltaY)) {
        candidate = deltaX > 0 ? 'right' : 'left';
      } else {
        candidate = deltaY > 0 ? 'down' : 'up';
      }

      if (candidate && directions.includes(candidate)) {
        intendedSwipeDirectionRef.current = candidate;
        maxSwipeDisplacementRef.current = getDisplacement(candidate, deltaX, deltaY);
        setCurrentSwipeDirection(candidate);
      }
    } else {
      const direction = intendedSwipeDirectionRef.current;
      const currentDisplacement = getDisplacement(direction, cancelDeltaX, cancelDeltaY);

      if (currentDisplacement > SWIPE_THRESHOLD) {
        cancelledSwipeRef.current = false;
        setCurrentSwipeDirection(direction);
      } else if (
        shouldCancelReverseSwipe(directions, maxSwipeDisplacementRef.current, currentDisplacement)
      ) {
        // Mark that a change-of-mind has occurred
        cancelledSwipeRef.current = true;
      }
    }

    const dampedDelta = applyDirectionalDamping(deltaX, deltaY, directions);
    let newOffsetX = initialTransformRef.current.x;
    let newOffsetY = initialTransformRef.current.y;

    if (resolvedLockedDirection !== 'vertical' && hasHorizontal) {
      newOffsetX += dampedDelta.x;
    }

    if (resolvedLockedDirection !== 'horizontal' && hasVertical) {
      newOffsetY += dampedDelta.y;
    }

    setResolvedDragOffset({ x: newOffsetX, y: newOffsetY });
  }

  function handleKeyDown(event: KeyboardEvent) {
    // `contains` is `false` while the root is detached.
    if (
      event.key === 'Escape' &&
      contains(rootRef.current, activeElement(ownerDocument(rootRef.current)))
    ) {
      store.closeToast(untrack(toast).id);
    }
  }

  createEffect(swipeEnabled, (enabled) => {
    const element = rootRef.current;
    if (!enabled || !element) {
      return undefined;
    }

    function preventDefaultTouchStart(event: TouchEvent) {
      if (
        activePointerIdRef.current === null ||
        !contains(element, getTarget(event) as HTMLElement | null)
      ) {
        return;
      }

      // The pointermove preventDefault is not enough on iOS; this
      // non-passive touchmove listener blocks native scrolling while dragging.
      event.preventDefault();
    }

    return addEventListener(element, 'touchmove', preventDefaultTouchStart, { passive: false });
  });

  const isHighPriority = () => toast().priority === 'high';

  const defaultProps: HTMLProps = {
    get role() {
      return isHighPriority() ? 'alertdialog' : 'dialog';
    },
    tabindex: 0,
    'aria-modal': 'false',
    get 'aria-labelledby'() {
      return titleId();
    },
    get 'aria-describedby'() {
      return descriptionId();
    },
    get 'aria-hidden'() {
      return isHighPriority() && !focused() ? 'true' : undefined;
    },
    onPointerDown(event: PointerEvent & { currentTarget: HTMLDivElement }) {
      if (untrack(swipeEnabled)) {
        handlePointerDown(event);
      }
    },
    onPointerMove(event: PointerEvent) {
      if (untrack(swipeEnabled)) {
        handlePointerMove(event);
      }
    },
    onPointerUp(event: PointerEvent) {
      if (untrack(swipeEnabled)) {
        handleSwipeEnd(event);
      }
    },
    onPointerCancel(event: PointerEvent) {
      if (untrack(swipeEnabled)) {
        handleSwipeEnd(event);
      }
    },
    onKeyDown: handleKeyDown,
    get inert() {
      return inertValue(toast().limited);
    },
    get style() {
      const swiping = isSwiping();
      const offset = dragOffset();
      const initial = initialTransform();
      const height = toast().height;
      return {
        transition: swiping ? 'none' : undefined,
        // While swiping, freeze the element at its current visual transform so it doesn't snap to the
        // end position.
        transform: swiping
          ? `translateX(${offset.x}px) translateY(${offset.y}px) scale(${initial.scale})`
          : undefined,
        [ToastRootCssVars.swipeMovementX as string]: `${offset.x - initial.x}px`,
        [ToastRootCssVars.swipeMovementY as string]: `${offset.y - initial.y}px`,
        [ToastRootCssVars.index as string]: String(
          toast().transitionStatus === 'ending' ? domIndex() : visibleIndex(),
        ),
        [ToastRootCssVars.offsetY as string]: `${offsetY()}px`,
        [ToastRootCssVars.height as string]: height ? `${height}px` : undefined,
      } as JSX.CSSProperties;
    },
  };

  const toastRoot: ToastRootContext = {
    get toast() {
      return toast();
    },
    setTitleId,
    setDescriptionId,
    recalculateHeight,
    get visibleIndex() {
      return visibleIndex();
    },
    get expanded() {
      return expanded();
    },
  };

  const state: ToastRootState = {
    get transitionStatus() {
      return toast().transitionStatus;
    },
    get expanded() {
      return expanded();
    },
    get limited() {
      return toast().limited || false;
    },
    get type() {
      return toast().type;
    },
    get swiping() {
      return isSwiping();
    },
    get swipeDirection() {
      return currentSwipeDirection();
    },
  };

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    useRenderElement('div', componentProps, {
      ref: [
        (node: HTMLDivElement) => {
          rootRef.current = node;
        },
      ],
      state,
      stateAttributesMapping: toastRootStateAttributesMapping,
      props: [defaultProps, elementProps],
    });

  return <ToastRootContext value={toastRoot}>{renderElement()}</ToastRootContext>;
}

export type ToastRootToastObject<Data extends object = any> = ToastObjectType<Data>;

export interface ToastRootState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * Whether the toasts in the viewport are expanded.
   */
  expanded: boolean;
  /**
   * Whether the toast was limited because the toast limit was exceeded.
   */
  limited: boolean;
  /**
   * The type of the toast.
   */
  type: string | undefined;
  /**
   * Whether the toast is being swiped.
   */
  swiping: boolean;
  /**
   * The direction the toast is being swiped.
   */
  swipeDirection: 'up' | 'down' | 'left' | 'right' | undefined;
}

export interface ToastRootProps extends BaseUIComponentProps<'div', ToastRootState> {
  /**
   * The toast to render.
   */
  toast: ToastRootToastObject<any>;
  /**
   * Direction(s) in which the toast can be swiped to dismiss.
   * @default ['down', 'right']
   */
  swipeDirection?:
    | 'up'
    | 'down'
    | 'left'
    | 'right'
    | ('up' | 'down' | 'left' | 'right')[]
    | undefined;
}

export namespace ToastRoot {
  export type ToastObject<Data extends object = any> = ToastRootToastObject<Data>;
  export type State = ToastRootState;
  export type Props = ToastRootProps;
}
