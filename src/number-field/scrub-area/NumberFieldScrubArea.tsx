// Port of packages/react/src/number-field/scrub-area/NumberFieldScrubArea.tsx
// Solid:
// - Props and context values are read lazily; the context value is a static object with getters,
//   and the element renders inside the provider.
// - `ReactDOM.flushSync(fn)` becomes `fn(); flush()`.
// - `onClickCapture` becomes a native capture listener attached from the element ref (React-tree
//   portal propagation is lost).
// - Handlers receive native events (upstream's `event.nativeEvent` is the event itself).
// - The component's `ref` stays in its element props (no `forwardRef`).
import { createEffect, flush, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { mergeCleanups } from '../../base-utils/mergeCleanups';
import { ownerWindow, ownerDocument } from '../../base-utils/owner';
import { platform } from '../../base-utils/platform';
import { signal } from '../../base-utils/signal';
import { useTimeout } from '../../base-utils/useTimeout';
import { getTarget } from '../../base-utils/shadowDom';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useNumberFieldRootContext } from '../root/NumberFieldRootContext';
import type { NumberFieldRootState } from '../root/NumberFieldRoot';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';
import { NumberFieldScrubAreaContext } from './NumberFieldScrubAreaContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { getViewportRect } from '../utils/getViewportRect';
import { createGenericEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

const SCRUB_AREA_STYLE: JSX.CSSProperties = {
  'touch-action': 'none',
  '-webkit-user-select': 'none',
  'user-select': 'none',
};

function exitPointerLock(element: Element | null) {
  try {
    ownerDocument(element).exitPointerLock();
  } catch {
    // Ignore errors.
  }
}

/**
 * An interactive area where the user can click and drag to change the field value.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Number Field](https://base-ui.com/react/components/number-field)
 */
export function NumberFieldScrubArea(componentProps: NumberFieldScrubArea.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'direction',
    'pixelSensitivity',
    'teleportDistance',
    'style',
  );
  const direction = () => componentProps.direction ?? 'horizontal';
  const pixelSensitivity = () => componentProps.pixelSensitivity ?? 2;

  const {
    state,
    setIsScrubbing: setRootScrubbing,
    inputRef,
    focusInput,
    incrementValue,
    getStepAmount,
    onValueCommitted,
    valueRef,
  } = useNumberFieldRootContext();
  const disabled = () => state.disabled;
  const readOnly = () => state.readOnly;

  const scrubAreaRef = { current: null as HTMLSpanElement | null };

  const isScrubbingRef = { current: false };
  const didMoveRef = { current: false };
  const pointerDownTargetRef = { current: null as EventTarget | null };
  const nativeClickReceivedRef = { current: false };
  const scrubAreaCursorRef = { current: null as HTMLSpanElement | null };
  const virtualCursorCoords = { current: { x: 0, y: 0 } };
  // The value this scrub has reached, committed on release. Only this scrub's handlers write it:
  // pointerdown empties it and each step that wasn't canceled stores its result. A scrub that
  // stored nothing commits the current value. Steps never result in `null`.
  const scrubbedValueRef = { current: null as number | null };

  const exitPointerLockTimeout = useTimeout();
  const syntheticClickTimeout = useTimeout();

  const [isTouchInput, setIsTouchInput] = signal(false);
  const [isPointerLockDenied, setIsPointerLockDenied] = signal(false);
  const [isScrubbing, setIsScrubbing] = signal(false);

  function moveCursor(virtualCursor: HTMLSpanElement, x: number, y: number) {
    virtualCursorCoords.current = { x, y };
    // Invert the visual viewport scale so the cursor matches the OS cursor, which doesn't
    // scale with the content on pinch-zoom.
    const scale = ownerWindow(virtualCursor).visualViewport?.scale ?? 1;
    virtualCursor.style.transform = `translate3d(${x}px,${y}px,0) scale(${1 / scale})`;
  }

  const onScrub = ({ movementX, movementY }: PointerEvent) => {
    const virtualCursor = scrubAreaCursorRef.current;
    const scrubAreaEl = scrubAreaRef.current;

    if (!virtualCursor || !scrubAreaEl) {
      return;
    }

    const rect = getViewportRect(componentProps.teleportDistance, scrubAreaEl);

    const coords = virtualCursorCoords.current;

    // Wrap the cursor to the opposite edge when its center crosses a viewport bound.
    const wrap = (coord: number, halfSize: number, low: number, high: number) => {
      if (coord + halfSize < low) {
        return high - halfSize;
      }
      if (coord + halfSize > high) {
        return low - halfSize;
      }
      return coord;
    };

    moveCursor(
      virtualCursor,
      wrap(Math.round(coords.x + movementX), virtualCursor.offsetWidth / 2, rect.left, rect.right),
      wrap(Math.round(coords.y + movementY), virtualCursor.offsetHeight / 2, rect.top, rect.bottom),
    );
  };

  const onScrubbingChange = (scrubbingValue: boolean, { clientX, clientY }: PointerEvent) => {
    // Solid: `ReactDOM.flushSync` -> write, then `flush()`.
    setIsScrubbing(scrubbingValue);
    setRootScrubbing(scrubbingValue);
    flush();

    const virtualCursor = scrubAreaCursorRef.current;
    if (!virtualCursor || !scrubbingValue) {
      return;
    }

    moveCursor(
      virtualCursor,
      clientX - virtualCursor.offsetWidth / 2,
      clientY - virtualCursor.offsetHeight / 2,
    );
  };

  createEffect(
    () => [disabled(), readOnly(), isScrubbing()] as const,
    function registerGlobalScrubbingEventListeners([isDisabled, isReadOnly, scrubbing]) {
      // Only listen while actively scrubbing; avoids unrelated pointerup events committing.
      if (!inputRef.current || isDisabled || isReadOnly || !scrubbing) {
        return undefined;
      }

      let cumulativeDelta = 0;

      function handleScrubPointerUp(event: PointerEvent) {
        function handler() {
          exitPointerLock(scrubAreaRef.current);
          isScrubbingRef.current = false;
          onScrubbingChange(false, event);
          onValueCommitted(
            scrubbedValueRef.current ?? valueRef.current,
            createGenericEventDetails(REASONS.scrub, event),
          );

          // Dispatch a click if no movement happened. While the pointer is locked, the
          // browser targets its click at the lock element instead of the scrub area.
          // Without a lock (WebKit, or a denied request) the native click still arrives,
          // and it is dispatched after pointerup in the same task, so wait one task and
          // only synthesize the click if the native one didn't reach the scrub area.
          const pointerDownTarget = pointerDownTargetRef.current;
          const input = inputRef.current;
          if (!didMoveRef.current && pointerDownTarget != null && input) {
            const MouseEventConstructor = ownerWindow(input).MouseEvent;
            syntheticClickTimeout.start(0, () => {
              if (nativeClickReceivedRef.current) {
                return;
              }
              pointerDownTarget.dispatchEvent(
                new MouseEventConstructor('click', {
                  bubbles: true,
                  cancelable: true,
                }),
              );
            });
          }

          didMoveRef.current = false;
          pointerDownTargetRef.current = null;
        }

        if (platform.engine.gecko) {
          // Firefox needs a small delay here when soft-clicking as the pointer
          // lock will not release otherwise.
          exitPointerLockTimeout.start(20, handler);
        } else {
          handler();
        }
      }

      function handleScrubPointerMove(event: PointerEvent) {
        // The ref is the source of truth for whether a pointer is actually down.
        if (!isScrubbingRef.current) {
          return;
        }

        // Prevent text selection.
        event.preventDefault();

        onScrub(event);

        const { movementX, movementY } = event;
        const currentDirection = direction();

        cumulativeDelta += currentDirection === 'vertical' ? movementY : movementX;

        if (Math.abs(cumulativeDelta) >= pixelSensitivity()) {
          cumulativeDelta = 0;
          didMoveRef.current = true;
          const dValue = currentDirection === 'vertical' ? -movementY : movementX;
          const rawAmount = dValue * getStepAmount(event);

          if (rawAmount !== 0) {
            const stepDirection = rawAmount >= 0 ? 1 : -1;
            const result = incrementValue({
              steps: dValue * stepDirection,
              direction: stepDirection,
              event,
              reason: REASONS.scrub,
            });
            if (!result.canceled) {
              scrubbedValueRef.current = result.value;
            }
          }
        }
      }

      const win = ownerWindow(inputRef.current);
      return mergeCleanups(
        exitPointerLockTimeout.clear,
        addEventListener(win, 'pointerup', handleScrubPointerUp, true),
        addEventListener(win, 'pointermove', handleScrubPointerMove, true),
      );
    },
  );

  // If the scrub area unmounts mid-scrub, release pointer lock and clear the root's scrubbing
  // state so it doesn't stay locked or stuck. (No commit: there's no pointer release here.)
  onCleanup(() => {
    if (isScrubbingRef.current) {
      isScrubbingRef.current = false;
      setRootScrubbing(false);
      exitPointerLock(scrubAreaRef.current);
    }
  });

  // Prevent scrolling using touch input when scrubbing.
  createEffect(
    () => [disabled(), readOnly()] as const,
    function registerScrubberTouchPreventListener([isDisabled, isReadOnly]) {
      const element = scrubAreaRef.current;
      if (!element || isDisabled || isReadOnly) {
        return undefined;
      }

      function handleTouchStart(event: TouchEvent) {
        if (event.touches.length === 1) {
          event.preventDefault();
        }
      }

      return addEventListener(element, 'touchstart', handleTouchStart);
    },
  );

  // Solid: `onClickCapture` -> a native capture listener on the element.
  const onClickCapture = () => {
    nativeClickReceivedRef.current = true;
  };
  const setScrubAreaElement = (element: HTMLSpanElement | null) => {
    scrubAreaRef.current?.removeEventListener('click', onClickCapture, true);
    scrubAreaRef.current = element;
    element?.addEventListener('click', onClickCapture, true);
  };
  // Solid: refs are never called with `null`, so the element is released on cleanup.
  onCleanup(() => setScrubAreaElement(null));

  const defaultProps: HTMLProps = {
    role: 'presentation',
    style: SCRUB_AREA_STYLE,
    async onPointerDown(event: PointerEvent) {
      if (event.defaultPrevented || untrack(readOnly) || event.button || untrack(disabled)) {
        return;
      }

      const isTouch = event.pointerType === 'touch';
      setIsTouchInput(isTouch);

      if (event.pointerType === 'mouse') {
        event.preventDefault();
        focusInput();
      }

      isScrubbingRef.current = true;
      scrubbedValueRef.current = null;
      didMoveRef.current = false;
      nativeClickReceivedRef.current = false;
      syntheticClickTimeout.clear();
      pointerDownTargetRef.current = getTarget(event);
      onScrubbingChange(true, event);

      // WebKit causes significant layout shift with the native message, so we can't use it.
      if (!isTouch && !platform.engine.webkit) {
        try {
          // Avoid non-deterministic errors in testing environments. This error sometimes
          // appears:
          // "The root document of this element is not valid for pointer lock."
          await ownerDocument(scrubAreaRef.current).body.requestPointerLock();
          setIsPointerLockDenied(false);
        } catch {
          setIsPointerLockDenied(true);
        } finally {
          // Re-emit the scrubbing state to reflect the resolved pointer-lock result on the
          // cursor.
          if (isScrubbingRef.current) {
            onScrubbingChange(true, event);
          }
        }
      }
    },
  } as HTMLProps;

  const contextValue: NumberFieldScrubAreaContext = {
    get isScrubbing() {
      return isScrubbing();
    },
    get isTouchInput() {
      return isTouchInput();
    },
    get isPointerLockDenied() {
      return isPointerLockDenied();
    },
    scrubAreaCursorRef,
  };

  const renderElement = () =>
    useRenderElement<NumberFieldScrubAreaState, HTMLSpanElement, 'span'>('span', componentProps, {
      ref: [setScrubAreaElement],
      state,
      props: [defaultProps, elementProps],
      stateAttributesMapping,
    });

  return (
    <NumberFieldScrubAreaContext value={contextValue}>{renderElement()}</NumberFieldScrubAreaContext>
  );
}

export interface NumberFieldScrubAreaState extends NumberFieldRootState {}

export interface NumberFieldScrubAreaProps extends BaseUIComponentProps<
  'span',
  NumberFieldScrubAreaState
> {
  /**
   * Cursor movement direction in the scrub area.
   * @default 'horizontal'
   */
  direction?: 'horizontal' | 'vertical' | undefined;
  /**
   * Determines how many pixels the cursor must move before the value changes.
   * A higher value will make scrubbing less sensitive.
   * @default 2
   */
  pixelSensitivity?: number | undefined;
  /**
   * If specified, determines the distance that the cursor may move from the center
   * of the scrub area before it will loop back around.
   */
  teleportDistance?: number | undefined;
}

export namespace NumberFieldScrubArea {
  export type State = NumberFieldScrubAreaState;
  export type Props = NumberFieldScrubAreaProps;
}
