// Port of packages/react/src/slider/control/SliderControl.tsx
// Solid:
// - Context values and state are read when handlers fire; `useStableCallback` callbacks are plain
//   functions. Handlers read reactive values untracked (they can run inside effect phases).
// - `useValueAsRef(values)` becomes a `{ current }` object synced from an effect, as upstream's
//   layout effect does (the drag handlers also write it).
// - The mount effect that attaches the native `touchstart` listener runs in `onSettled`.
// - Solid-only: without a `render` prop the element binds its attributes directly in JSX and
//   spreads only the user's other props (`utils/directProps.ts`).
import { createEffect, isStatic, omit, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { makeEventPreventable } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { isElement } from '@floating-ui/utils/dom';
import type { Coords } from '@floating-ui/dom';
import { addEventListener } from '../../base-utils/addEventListener';
import { ownerDocument, ownerWindow } from '../../base-utils/owner';
import { useAnimationFrame } from '../../base-utils/useAnimationFrame';
import { clamp } from '../../base-utils/clamp';
import { activeElement, contains, getTarget } from '../../base-utils/shadowDom';
import type { BaseUIComponentProps, BaseUIEvent } from '../../internals/types';
import {
  createChangeEventDetails,
  createGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { useRenderElement } from '../../internals/useRenderElement';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { useSliderRootContext } from '../root/SliderRootContext';
import { sliderStateAttributesMapping } from '../root/stateAttributesMapping';
import type { SliderRootState } from '../root/SliderRoot';
import { isTouchLikePointerType } from '../../internals/usePressAndHold';
import { getMidpoint } from '../utils/getMidpoint';
import { roundValueToStep } from '../utils/roundValueToStep';
import { validateMinimumDistance } from '../utils/validateMinimumDistance';
import { resolveThumbCollision } from '../utils/resolveThumbCollision';
import type { ResolveThumbCollisionResult } from '../utils/resolveThumbCollision';

const INTENTIONAL_DRAG_COUNT_THRESHOLD = 2;

// The border plus padding on one side of the control, or 0 where it can't be read.
function getControlOffset(
  styles: CSSStyleDeclaration | null,
  side: 'InlineStart' | 'InlineEnd' | 'Top' | 'Bottom',
) {
  return styles
    ? (parseFloat(styles[`border${side}Width`]) || 0) + (parseFloat(styles[`padding${side}`]) || 0)
    : 0;
}

function getFingerCoords(
  event: TouchEvent | PointerEvent,
  touchIdRef: { current: number | null },
): Coords | null {
  // The event is TouchEvent
  if (touchIdRef.current != null && (event as TouchEvent).changedTouches) {
    const touchEvent = event as TouchEvent;
    for (let i = 0; i < touchEvent.changedTouches.length; i += 1) {
      const touch = touchEvent.changedTouches[i];
      if (touch.identifier === touchIdRef.current) {
        return { x: touch.clientX, y: touch.clientY };
      }
    }

    return null;
  }

  // The event is PointerEvent
  return { x: (event as PointerEvent).clientX, y: (event as PointerEvent).clientY };
}

/**
 * The clickable, interactive part of the slider.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Slider](https://base-ui.com/react/components/slider)
 */
export function SliderControl(componentProps: SliderControl.Props): JSX.Element {
  const rootContext = useSliderRootContext();
  const {
    lastChangeReasonRef,
    onValueCommitted,
    pressedThumbCenterOffsetRef,
    pressedThumbIndexRef,
    registerFieldControlRef,
    setActive,
    setDragging,
    setValue,
    state,
    thumbRefs,
  } = rootContext;

  const direction = useDirection();

  const controlRef = { current: null as HTMLElement | null };
  const stylesRef = { current: null as CSSStyleDeclaration | null };
  const setStylesRef = (element: HTMLElement | null) => {
    if (element && stylesRef.current == null) {
      stylesRef.current = ownerWindow(element).getComputedStyle(element);
    }
  };

  // A number that uniquely identifies the current finger in the touch session.
  const touchIdRef = { current: null as number | null };
  // The number of touch/pointermove events that have fired.
  const moveCountRef = { current: 0 };
  // The offset amount to each side of the control for inset sliders.
  // This value should be equal to the radius or half the width/height of the thumb.
  const insetThumbOffsetRef = { current: 0 };
  const currentInteractionValueRef = { current: null as number | number[] | null };
  // The values when the current drag interaction started.
  const pressedValuesRef = { current: null as readonly number[] | null };
  // Whether `pointerdown` started the current gesture, so the `touchstart` that follows it
  // doesn't restart it.
  const pointerGestureRef = { current: false };
  // Solid: `useValueAsRef(values)` -> a ref synced when the values change (handlers also write it).
  const latestValuesRef = { current: untrack(() => state.values) };
  createEffect(
    () => state.values,
    (values) => {
      latestValuesRef.current = values;
    },
  );

  function getThumbInput(el: Element | null | undefined) {
    return el?.querySelector<HTMLInputElement>('input[type="range"]');
  }

  function updatePressedThumb(nextIndex: number) {
    pressedThumbIndexRef.current = nextIndex;
    if (!thumbRefs.current[nextIndex]) {
      pressedThumbCenterOffsetRef.current = null;
    }
  }

  function resetPressedThumb() {
    pressedThumbIndexRef.current = -1;
    pressedThumbCenterOffsetRef.current = null;
  }

  function isTargetDisabledThumb(target: EventTarget | null) {
    return (
      isElement(target) &&
      thumbRefs.current.some(
        (thumbEl) => contains(thumbEl, target) && getThumbInput(thumbEl)?.disabled === true,
      )
    );
  }

  function getFingerState(fingerCoords: Coords): ResolveThumbCollisionResult | null {
    return untrack(() => {
      const { max, min, minStepsBetweenValues, orientation, step, values } = state;
      const vertical = orientation === 'vertical';
      const range = values.length > 1;
      const control = controlRef.current;
      const thumbIndex = pressedThumbIndexRef.current;

      if (!control || thumbIndex < 0 || thumbIndex >= values.length) {
        if (thumbIndex >= values.length) {
          currentInteractionValueRef.current = null;
        }
        return null;
      }

      const { width, height, bottom, left, right } = control.getBoundingClientRect();

      const styles = stylesRef.current;
      const offsetStart = getControlOffset(styles, vertical ? 'Top' : 'InlineStart');
      const offsetEnd = getControlOffset(styles, vertical ? 'Bottom' : 'InlineEnd');
      const insetThumbOffset = insetThumbOffsetRef.current;
      const controlSize =
        (vertical ? height : width) - offsetStart - offsetEnd - insetThumbOffset * 2;
      const fingerPosition =
        fingerCoords[vertical ? 'y' : 'x'] - (pressedThumbCenterOffsetRef.current ?? 0);

      const valueSize = vertical
        ? bottom - fingerPosition - offsetEnd
        : (direction() === 'rtl' ? right - fingerPosition : fingerPosition - left) - offsetStart;
      // the value at the finger origin scaled down to fit the range [0, 1]
      const valueRescaled = clamp((valueSize - insetThumbOffset) / controlSize, 0, 1);

      const roundedValue = roundValueToStep((max - min) * valueRescaled + min, step, min);
      const newValue = clamp(roundedValue, min, max);

      if (!range) {
        return {
          value: rootContext.isArrayValue ? [newValue] : newValue,
          thumbIndex,
          didSwap: false,
        };
      }

      return resolveThumbCollision(
        rootContext.thumbCollisionBehavior,
        values,
        latestValuesRef.current,
        pressedValuesRef.current,
        thumbIndex,
        newValue,
        min,
        max,
        step,
        minStepsBetweenValues,
      );
    });
  }

  // Resolves the thumb the press targets, then returns the finger state for it.
  function startPressing(fingerCoords: Coords) {
    const { max, orientation, values } = untrack(() => ({
      max: state.max,
      orientation: state.orientation,
      values: state.values,
    }));
    const vertical = orientation === 'vertical';
    const range = values.length > 1;

    pressedValuesRef.current = range ? values.slice() : null;
    currentInteractionValueRef.current = null;
    latestValuesRef.current = values;

    const pressedThumbIndex = pressedThumbIndexRef.current;
    let closestThumbIndex = pressedThumbIndex;

    if (pressedThumbIndex > -1 && pressedThumbIndex < values.length) {
      // `values` is sorted and clamped, so a previous thumb at `max` means this one is too.
      while (closestThumbIndex > 0 && values[closestThumbIndex - 1] === max) {
        closestThumbIndex -= 1;
      }
    } else {
      // pressed on control
      const axis = !vertical ? 'x' : 'y';
      let minDistance: number | undefined;

      closestThumbIndex = -1;

      for (let i = 0; i < thumbRefs.current.length; i += 1) {
        const thumbEl = thumbRefs.current[i];
        if (isElement(thumbEl) && !getThumbInput(thumbEl)?.disabled) {
          const distance = Math.abs(fingerCoords[axis] - getMidpoint(thumbEl, vertical));

          if (minDistance === undefined || distance <= minDistance) {
            closestThumbIndex = i;
            minDistance = distance;
          }
        }
      }
    }

    if (closestThumbIndex > -1 && closestThumbIndex !== pressedThumbIndex) {
      updatePressedThumb(closestThumbIndex);
    }

    if (untrack(() => rootContext.inset)) {
      const thumbEl = thumbRefs.current[closestThumbIndex];
      if (isElement(thumbEl)) {
        insetThumbOffsetRef.current =
          thumbEl.getBoundingClientRect()[vertical ? 'height' : 'width'] / 2;
      }
    }

    return getFingerState(fingerCoords);
  }

  function focusThumb(thumbIndex: number) {
    getThumbInput(thumbRefs.current[thumbIndex])?.focus({
      preventScroll: true,
      // Prevent pointer-driven focus rings in browsers that support this option.
      // Supported in Chrome from 144+.
      focusVisible: false,
    } as FocusOptions);
  }

  function setValueFromPointer(
    finger: ResolveThumbCollisionResult,
    reason: typeof REASONS.trackPress | typeof REASONS.drag,
    nativeEvent: TouchEvent | PointerEvent,
  ) {
    const applied = setValue(
      finger.value,
      createChangeEventDetails(reason, nativeEvent, undefined, {
        activeThumbIndex: finger.thumbIndex,
      }),
    );

    if (applied) {
      currentInteractionValueRef.current = finger.value;
      latestValuesRef.current = Array.isArray(finger.value) ? finger.value : [finger.value];

      // Only track and focus the swapped thumb once the change is actually applied so a
      // canceled swap doesn't leak the new index into subsequent moves.
      if (finger.didSwap) {
        updatePressedThumb(finger.thumbIndex);
        focusThumb(finger.thumbIndex);
      }
    }
  }

  const handleTouchMove = (nativeEvent: TouchEvent | PointerEvent) => {
    const fingerCoords = getFingerCoords(nativeEvent, touchIdRef);

    if (fingerCoords == null) {
      return;
    }

    moveCountRef.current += 1;

    // Cancel move in case some other element consumed a pointerup event and it was not fired.
    if (nativeEvent.type === 'pointermove' && (nativeEvent as PointerEvent).buttons === 0) {
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      handleTouchEnd(nativeEvent);
      return;
    }

    const finger = getFingerState(fingerCoords);

    if (finger == null) {
      return;
    }

    const { step, minStepsBetweenValues, dragging } = untrack(() => ({
      step: state.step,
      minStepsBetweenValues: state.minStepsBetweenValues,
      dragging: state.dragging,
    }));

    if (validateMinimumDistance(finger.value, step, minStepsBetweenValues)) {
      if (!dragging && moveCountRef.current > INTENTIONAL_DRAG_COUNT_THRESHOLD) {
        setDragging(true);
      }

      setValueFromPointer(finger, REASONS.drag, nativeEvent);
    }
  };

  const handleTouchEnd = (nativeEvent: TouchEvent | PointerEvent) => {
    if (getFingerCoords(nativeEvent, touchIdRef) == null) {
      return;
    }

    setActive(-1);
    setDragging(false);

    pressedThumbCenterOffsetRef.current = null;

    // If the value array shrank or grew mid-drag, the cached interaction value no longer
    // matches the current thumbs (the pressed index can still be in range), so skipping it
    // keeps a stale or malformed array from being committed on release.
    const interactionValue = currentInteractionValueRef.current;
    if (
      interactionValue != null &&
      (!Array.isArray(interactionValue) ||
        interactionValue.length === untrack(() => state.values).length)
    ) {
      onValueCommitted(
        interactionValue,
        createGenericEventDetails(lastChangeReasonRef.current, nativeEvent),
      );
    }

    if (
      'pointerType' in nativeEvent &&
      controlRef.current?.hasPointerCapture(nativeEvent.pointerId)
    ) {
      controlRef.current?.releasePointerCapture(nativeEvent.pointerId);
    }

    pressedThumbIndexRef.current = -1;
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    stopListening();
  };

  const handlePointerCancel = (nativeEvent: PointerEvent) => {
    // The browser cancels a touch pointer once it starts panning, but the touch listeners keep
    // tracking the finger until `touchend` or `touchcancel`.
    if (touchIdRef.current != null) {
      return;
    }

    handleTouchEnd(nativeEvent);
  };

  const handleTouchStart = (nativeEvent: TouchEvent) => {
    // Only the `touchstart` right after `pointerdown` belongs to the pointer gesture, so consume
    // the flag here where it can't outlive a cancelled gesture.
    const startedByPointer = pointerGestureRef.current;
    pointerGestureRef.current = false;

    if (untrack(() => state.disabled)) {
      return;
    }

    if (isTargetDisabledThumb(getTarget(nativeEvent))) {
      resetPressedThumb();
      return;
    }

    const touch = nativeEvent.changedTouches[0];
    if (touch == null) {
      return;
    }

    touchIdRef.current = touch.identifier;

    // The pointer handlers already started this gesture. Keep its state and only add the touch
    // listeners, which continue tracking the finger if the browser cancels the pointer.
    if (!startedByPointer) {
      const finger = startPressing({ x: touch.clientX, y: touch.clientY });

      if (finger == null) {
        return;
      }

      focusThumb(finger.thumbIndex);
      setValueFromPointer(finger, REASONS.trackPress, nativeEvent);

      moveCountRef.current = 0;
    }

    const doc = ownerDocument(controlRef.current);
    doc.addEventListener('touchmove', handleTouchMove, { passive: true });
    doc.addEventListener('touchend', handleTouchEnd, { passive: true });
    doc.addEventListener('touchcancel', handleTouchEnd, { passive: true });
  };

  const stopListening = () => {
    const doc = ownerDocument(controlRef.current);
    doc.removeEventListener('pointermove', handleTouchMove);
    doc.removeEventListener('pointerup', handleTouchEnd);
    doc.removeEventListener('pointercancel', handlePointerCancel);
    doc.removeEventListener('touchmove', handleTouchMove);
    doc.removeEventListener('touchend', handleTouchEnd);
    doc.removeEventListener('touchcancel', handleTouchEnd);
    touchIdRef.current = null;
    pressedValuesRef.current = null;
    currentInteractionValueRef.current = null;
    pointerGestureRef.current = false;
  };

  const focusFrame = useAnimationFrame();

  onSettled(() => {
    const control = controlRef.current;
    const unsubscribeTouchStart =
      control && addEventListener(control, 'touchstart', handleTouchStart, { passive: true });

    return () => {
      unsubscribeTouchStart?.();
      stopListening();
    };
  });

  createEffect(
    () => state.disabled,
    (disabled) => {
      if (disabled) {
        stopListening();
      }
    },
  );

  function handlePointerDown(event: PointerEvent) {
    // Replace a flag left by a cancelled gesture that had no `touchstart` to consume it.
    pointerGestureRef.current = false;
    const control = controlRef.current;
    const target = getTarget(event);

    if (
      !control ||
      untrack(() => state.disabled) ||
      event.defaultPrevented ||
      !isElement(target) ||
      // Only handle left clicks
      event.button !== 0
    ) {
      return;
    }

    if (isTargetDisabledThumb(target)) {
      resetPressedThumb();
      return;
    }

    const finger = startPressing({ x: event.clientX, y: event.clientY });

    if (finger == null) {
      return;
    }

    const pressedOnFocusedThumb = contains(
      thumbRefs.current[finger.thumbIndex],
      activeElement(ownerDocument(control)),
    );

    if (pressedOnFocusedThumb) {
      event.preventDefault();
    } else {
      focusFrame.request(() => {
        focusThumb(finger.thumbIndex);
      });
    }

    setDragging(true);

    // Pressing on a thumb keeps its value until the pointer moves.
    if (pressedThumbCenterOffsetRef.current == null) {
      setValueFromPointer(finger, REASONS.trackPress, event);
    }

    if (event.pointerId) {
      control.setPointerCapture(event.pointerId);
    }

    moveCountRef.current = 0;
    // Touch and pen presses can be followed by a compatibility `touchstart` (Apple Pencil).
    pointerGestureRef.current = isTouchLikePointerType(event.pointerType);
    const doc = ownerDocument(control);
    doc.addEventListener('pointermove', handleTouchMove, { passive: true });
    doc.addEventListener('pointerup', handleTouchEnd, { once: true });
    doc.addEventListener('pointercancel', handlePointerCancel, { once: true });
  }

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, CONTROL_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLElement>(
      untrack(() => componentProps.ref) as any,
      registerFieldControlRef,
      controlRef,
      setStylesRef,
    );
    // The user's handler runs first and can skip the control's with `preventBaseUIHandler()`,
    // as `mergeProps` chains them.
    const onPointerDown = (nativeEvent: PointerEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<PointerEvent>);
      (componentProps as Record<string, any>).onPointerDown?.(event);
      if (!event.baseUIHandlerPrevented) {
        handlePointerDown(event);
      }
    };
    const valid = () => state.valid;
    const element = (
      <div
        data-base-ui-slider-control={rootContext.renderBeforeHydration ? '' : undefined}
        data-disabled={state.disabled ? '' : undefined}
        data-touched={state.touched ? '' : undefined}
        data-dirty={state.dirty ? '' : undefined}
        data-valid={valid() === true ? '' : undefined}
        data-invalid={valid() === false ? '' : undefined}
        data-filled={state.filled ? '' : undefined}
        data-focused={state.focused ? '' : undefined}
        data-dragging={state.dragging ? '' : undefined}
        data-orientation={state.orientation}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={ref ?? undefined}
        onPointerDown={onPointerDown}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, CONTROL_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style');

  return useRenderElement('div', componentProps, {
    state,
    ref: [registerFieldControlRef, controlRef, setStylesRef],
    props: [
      {
        get 'data-base-ui-slider-control'() {
          return rootContext.renderBeforeHydration ? '' : undefined;
        },
        onPointerDown: handlePointerDown,
      },
      elementProps,
    ],
    stateAttributesMapping: sliderStateAttributesMapping,
  });
}

const CONTROL_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children', 'onPointerDown'],
  [
    'data-base-ui-slider-control',
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
    'data-dragging',
    'data-orientation',
  ],
);

export interface SliderControlState extends SliderRootState {}

export interface SliderControlProps extends BaseUIComponentProps<'div', SliderControlState> {}

export namespace SliderControl {
  export type State = SliderControlState;
  export type Props = SliderControlProps;
}
