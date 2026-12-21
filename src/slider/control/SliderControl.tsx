// Port of packages/react/src/slider/control/SliderControl.tsx
// Solid:
// - Context values and state are read when handlers fire; `useStableCallback` callbacks are plain
//   functions. Handlers read reactive values untracked (they can run inside effect phases).
// - `useValueAsRef(values)` becomes a `{ current }` object reset from an effect after each flush
//   that follows an applied change, as upstream's layout effect does on each commit (the drag
//   handlers also write it).
// - The press in progress is a plain mutable `SliderGesture` held in a local variable; upstream
//   replaces an immutable gesture object in a ref on each change.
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
import { signal } from '../../base-utils/signal';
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

function getMidpoint(element: HTMLElement, vertical: boolean): number {
  const rect = element.getBoundingClientRect();
  return vertical ? (rect.top + rect.bottom) / 2 : (rect.left + rect.right) / 2;
}

function getFingerCoords(event: TouchEvent | PointerEvent, touchId: number | null): Coords | null {
  // The event is TouchEvent
  if (touchId != null && (event as TouchEvent).changedTouches) {
    const touchEvent = event as TouchEvent;
    for (let i = 0; i < touchEvent.changedTouches.length; i += 1) {
      const touch = touchEvent.changedTouches[i];
      if (touch.identifier === touchId) {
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
    onValueCommitted,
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

  // The press in progress. Control is the only writer: a press starts it, and every way a
  // press can finish (release, cancel, disable, unmount) goes through `finishGesture`.
  let gesture: SliderGesture | null = null;
  // The values after the latest applied change. Every commit resets it to the rendered `values`,
  // so a controlled parent that adjusts or rejects the change is respected.
  // Solid: `useValueAsRef(values)` resets the ref on every React commit. Here an effect resets it
  // after the flush that follows an applied change (`appliedCount`), or when the values change,
  // since a rejected change in a controlled parent re-renders nothing in Solid.
  const latestValuesRef = { current: untrack(() => state.values) };
  const [appliedCount, setAppliedCount] = signal(0);
  createEffect(
    () => [state.values, appliedCount()] as const,
    ([values]) => {
      latestValuesRef.current = values;
    },
  );

  function getThumbInput(el: Element | null | undefined) {
    return el?.querySelector<HTMLInputElement>('input[type="range"]');
  }

  function isTargetDisabledThumb(target: EventTarget | null) {
    return (
      isElement(target) &&
      thumbRefs.current.some(
        (thumbEl) => contains(thumbEl, target) && getThumbInput(thumbEl)?.disabled === true,
      )
    );
  }

  function getFingerState(
    current: SliderGesture,
    fingerCoords: Coords,
  ): ResolveThumbCollisionResult | null {
    return untrack(() => {
      const { max, min, minStepsBetweenValues, orientation, step, values } = state;
      const vertical = orientation === 'vertical';
      const range = values.length > 1;
      const control = controlRef.current;
      const thumbIndex = current.thumbIndex;

      if (!control || thumbIndex < 0 || thumbIndex >= values.length) {
        return null;
      }

      const { width, height, bottom, left, right } = control.getBoundingClientRect();

      const styles = stylesRef.current;
      const offsetStart = getControlOffset(styles, vertical ? 'Top' : 'InlineStart');
      const offsetEnd = getControlOffset(styles, vertical ? 'Bottom' : 'InlineEnd');
      const insetThumbOffset = current.insetThumbOffset;
      const controlSize =
        (vertical ? height : width) - offsetStart - offsetEnd - insetThumbOffset * 2;
      const fingerPosition =
        fingerCoords[vertical ? 'y' : 'x'] - (current.thumbCenterOffset ?? 0);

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
        current.pressedValues,
        thumbIndex,
        newValue,
        min,
        max,
        step,
        minStepsBetweenValues,
      );
    });
  }

  // Creates the gesture for a press. `pressedThumbIndex` is the thumb under the pointer, or -1
  // when the track was pressed, in which case the closest enabled thumb is used.
  function createGesture(
    fingerCoords: Coords,
    pressedThumbIndex: number,
    thumbCenterOffset: number | null,
    startedByTouchLikePointer: boolean,
  ): SliderGesture {
    return untrack(() => {
      const { max, orientation, values } = state;
      const vertical = orientation === 'vertical';
      let closestThumbIndex = pressedThumbIndex;

      if (pressedThumbIndex > -1 && pressedThumbIndex < values.length) {
        // `values` is sorted and clamped, so a previous thumb at `max` means this one is too.
        while (closestThumbIndex > 0 && values[closestThumbIndex - 1] === max) {
          closestThumbIndex -= 1;
        }
      } else {
        // pressed on control
        const axis = !vertical ? 'x' : 'y';
        const thumbMap = rootContext.thumbMap;
        let minDistance: number | undefined;

        closestThumbIndex = -1;

        for (let i = 0; i < thumbRefs.current.length; i += 1) {
          const thumbEl = thumbRefs.current[i];
          if (isElement(thumbEl) && !thumbMap.get(thumbEl)?.disabled) {
            const distance = Math.abs(fingerCoords[axis] - getMidpoint(thumbEl, vertical));

            if (minDistance === undefined || distance <= minDistance) {
              closestThumbIndex = i;
              minDistance = distance;
            }
          }
        }
      }

      latestValuesRef.current = values;

      const thumbEl = thumbRefs.current[closestThumbIndex];
      const insetThumbOffset =
        rootContext.inset && isElement(thumbEl)
          ? thumbEl.getBoundingClientRect()[vertical ? 'height' : 'width'] / 2
          : 0;

      return {
        thumbIndex: closestThumbIndex,
        // The offset belongs to the pressed thumb, so it no longer applies if that thumb is gone.
        thumbCenterOffset: thumbEl ? thumbCenterOffset : null,
        insetThumbOffset,
        pressedValues: values.length > 1 ? values.slice() : null,
        appliedValue: null,
        appliedReason: REASONS.none,
        touchId: null,
        startedByTouchLikePointer,
        moveCount: 0,
        cleanups: [],
      };
    });
  }

  function focusThumb(thumbIndex: number) {
    getThumbInput(thumbRefs.current[thumbIndex])?.focus({
      preventScroll: true,
      // Prevent pointer-driven focus rings in browsers that support this option.
      // Supported in Chrome from 144+.
      focusVisible: false,
    } as FocusOptions);
  }

  // Records the change on the gesture when it is applied; a rejected change leaves it as it was.
  function setValueFromPointer(
    current: SliderGesture,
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
      // Only track and focus the swapped thumb once the change is actually applied so a
      // canceled swap doesn't leak the new index into subsequent moves.
      if (finger.didSwap) {
        focusThumb(finger.thumbIndex);
      }

      latestValuesRef.current = Array.isArray(finger.value) ? finger.value : [finger.value];
      setAppliedCount((count) => count + 1);

      if (finger.didSwap) {
        current.thumbIndex = finger.thumbIndex;
      }
      if (!thumbRefs.current[current.thumbIndex]) {
        current.thumbCenterOffset = null;
      }
      current.appliedValue = finger.value;
      current.appliedReason = reason;
    }
  }

  // Ends the gesture and removes its listeners. A release commits the applied value; a gesture
  // that is abandoned (the slider is disabled or unmounted) does not.
  function finishGesture(nativeEvent: TouchEvent | PointerEvent | null) {
    const finished = gesture;
    if (!finished) {
      return;
    }

    gesture = null;
    finished.cleanups.forEach((cleanup) => cleanup());

    if (!nativeEvent) {
      return;
    }

    setActive(-1);
    setDragging(false);

    // If the value array shrank or grew mid-drag, the cached interaction value no longer
    // matches the current thumbs (the pressed index can still be in range), so skipping it
    // keeps a stale or malformed array from being committed on release.
    const interactionValue = finished.appliedValue;
    if (
      interactionValue != null &&
      (!Array.isArray(interactionValue) ||
        interactionValue.length === untrack(() => state.values).length)
    ) {
      onValueCommitted(
        interactionValue,
        createGenericEventDetails(finished.appliedReason, nativeEvent),
      );
    }

    if (
      'pointerType' in nativeEvent &&
      controlRef.current?.hasPointerCapture(nativeEvent.pointerId)
    ) {
      controlRef.current?.releasePointerCapture(nativeEvent.pointerId);
    }
  }

  // Every press starts here. The press being tracked finishes before the new one adds its
  // listeners: the handlers are stable, so the browser would merge a duplicate listener and the
  // old press's cleanup would then remove the new press's listener.
  function startGesture(next: SliderGesture, addListeners: () => Array<() => void>) {
    finishGesture(null);
    next.cleanups = addListeners();
    gesture = next;
  }

  const handleTouchMove = (nativeEvent: TouchEvent | PointerEvent) => {
    const current = gesture;
    const fingerCoords = current && getFingerCoords(nativeEvent, current.touchId);

    if (!current || fingerCoords == null) {
      return;
    }

    current.moveCount += 1;

    // Cancel move in case some other element consumed a pointerup event and it was not fired.
    if (nativeEvent.type === 'pointermove' && (nativeEvent as PointerEvent).buttons === 0) {
      finishGesture(nativeEvent);
      return;
    }

    const finger = getFingerState(current, fingerCoords);

    if (finger == null) {
      return;
    }

    const { step, minStepsBetweenValues, dragging } = untrack(() => ({
      step: state.step,
      minStepsBetweenValues: state.minStepsBetweenValues,
      dragging: state.dragging,
    }));

    if (validateMinimumDistance(finger.value, step, minStepsBetweenValues)) {
      if (!dragging && current.moveCount > INTENTIONAL_DRAG_COUNT_THRESHOLD) {
        setDragging(true);
      }

      setValueFromPointer(current, finger, REASONS.drag, nativeEvent);
    }
  };

  const handleTouchEnd = (nativeEvent: TouchEvent | PointerEvent) => {
    const current = gesture;
    if (!current || getFingerCoords(nativeEvent, current.touchId) == null) {
      return;
    }

    finishGesture(nativeEvent);
  };

  const handlePointerCancel = (nativeEvent: PointerEvent) => {
    // The browser cancels a touch pointer once it starts panning, but the touch listeners keep
    // tracking the finger until `touchend` or `touchcancel`.
    if (gesture?.touchId != null) {
      return;
    }

    finishGesture(nativeEvent);
  };

  // Adds the touch listeners that track a finger until the gesture finishes.
  function listenForTouch() {
    const doc = ownerDocument(controlRef.current);
    return [
      addEventListener(doc, 'touchmove', handleTouchMove, { passive: true }),
      addEventListener(doc, 'touchend', handleTouchEnd, { passive: true }),
      addEventListener(doc, 'touchcancel', handleTouchEnd, { passive: true }),
    ];
  }

  const handleTouchStart = (nativeEvent: TouchEvent) => {
    if (untrack(() => state.disabled)) {
      return;
    }

    if (isTargetDisabledThumb(getTarget(nativeEvent))) {
      return;
    }

    const touch = nativeEvent.changedTouches[0];
    if (touch == null) {
      return;
    }

    const activeGesture = gesture;
    if (activeGesture?.startedByTouchLikePointer === true && activeGesture.touchId == null) {
      // A touch or pen `pointerdown` already started this gesture. Only add the touch listeners,
      // which keep tracking the finger if the browser cancels the pointer.
      activeGesture.touchId = touch.identifier;
      activeGesture.cleanups = [...activeGesture.cleanups, ...listenForTouch()];
      return;
    }

    const fingerCoords = { x: touch.clientX, y: touch.clientY };
    const pressedGesture = createGesture(fingerCoords, -1, null, false);
    const finger = getFingerState(pressedGesture, fingerCoords);

    if (finger == null) {
      return;
    }

    pressedGesture.touchId = touch.identifier;
    startGesture(pressedGesture, listenForTouch);
    focusThumb(finger.thumbIndex);
    setValueFromPointer(pressedGesture, finger, REASONS.trackPress, nativeEvent);
  };

  const focusFrame = useAnimationFrame();

  onSettled(() => {
    const control = controlRef.current;
    const unsubscribeTouchStart =
      control && addEventListener(control, 'touchstart', handleTouchStart, { passive: true });

    return () => {
      unsubscribeTouchStart?.();
      finishGesture(null);
    };
  });

  // `disabled` is a prop the app changes without an event, so an effect abandons the press.
  createEffect(
    () => state.disabled,
    (disabled) => {
      if (disabled) {
        finishGesture(null);
      }
    },
  );

  function handlePointerDown(event: PointerEvent) {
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

    const vertical = untrack(() => state.orientation) === 'vertical';
    const pressedThumbPosition = thumbRefs.current.findIndex((thumbEl) =>
      contains(thumbEl, target),
    );
    const pressedThumb = thumbRefs.current[pressedThumbPosition];
    const pressedThumbMetadata = pressedThumb && untrack(() => rootContext.thumbMap).get(pressedThumb);

    if (pressedThumbMetadata?.disabled) {
      return;
    }

    const fingerCoords = { x: event.clientX, y: event.clientY };
    const thumbCenterOffset = pressedThumb
      ? fingerCoords[vertical ? 'y' : 'x'] - getMidpoint(pressedThumb, vertical)
      : null;
    // Touch and pen presses can be followed by a compatibility `touchstart` (Apple Pencil).
    const pressedGesture = createGesture(
      fingerCoords,
      // An explicit `index` names the value, which can differ from the DOM position.
      pressedThumbMetadata?.valueIndex ?? pressedThumbPosition,
      thumbCenterOffset,
      isTouchLikePointerType(event.pointerType),
    );
    const finger = getFingerState(pressedGesture, fingerCoords);

    if (finger == null) {
      return;
    }

    const doc = ownerDocument(control);
    startGesture(pressedGesture, () => [
      addEventListener(doc, 'pointermove', handleTouchMove, { passive: true }),
      addEventListener(doc, 'pointerup', handleTouchEnd),
      addEventListener(doc, 'pointercancel', handlePointerCancel),
    ]);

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
    if (pressedGesture.thumbCenterOffset == null) {
      setValueFromPointer(pressedGesture, finger, REASONS.trackPress, event);
    }

    if (event.pointerId) {
      control.setPointerCapture(event.pointerId);
    }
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

interface SliderGesture {
  // The thumb the gesture moves. It changes when thumbs swap.
  thumbIndex: number;
  // The px distance between the pointer and the center of a pressed thumb, or `null` when the
  // track was pressed.
  thumbCenterOffset: number | null;
  // Half the thumb size for inset sliders, so values map to the thumb's travel distance.
  readonly insetThumbOffset: number;
  // The values when the gesture started.
  readonly pressedValues: readonly number[] | null;
  // The latest value applied by this gesture, committed when it ends.
  appliedValue: number | number[] | null;
  appliedReason: typeof REASONS.trackPress | typeof REASONS.drag | typeof REASONS.none;
  // The finger tracked by touch listeners, or `null` while only pointer listeners track it.
  touchId: number | null;
  // Whether a touch or pen `pointerdown` started the gesture, so the `touchstart` that follows
  // it joins this gesture instead of starting another.
  readonly startedByTouchLikePointer: boolean;
  // The number of touch/pointermove events that have fired.
  moveCount: number;
  // Removes the document listeners added for this gesture.
  cleanups: ReadonlyArray<() => void>;
}

export interface SliderControlState extends SliderRootState {}

export interface SliderControlProps extends BaseUIComponentProps<'div', SliderControlState> {}

export namespace SliderControl {
  export type State = SliderControlState;
  export type Props = SliderControlProps;
}
