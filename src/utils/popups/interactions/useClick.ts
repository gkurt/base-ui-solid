// Port of packages/react/src/utils/popups/interactions/useClick.ts
//
// Solid: runs once. `props` is read lazily (pass getters for values that change), and the handlers
// read it when they run. The reference props are built once; the returned props object follows
// `enabled` (`createLiveProps`). Events are native, so `event.nativeEvent` is the event itself.
// The store may be an accessor (see below).
import type { Accessor } from 'solid-js';
import { useAnimationFrame } from '../../../base-utils/useAnimationFrame';
import { useTimeout } from '../../../base-utils/useTimeout';
import { EMPTY_OBJECT } from '../../../base-utils/empty';
import { getTarget } from '../../../base-utils/shadowDom';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import type { ElementProps, PopupInteractionStore } from '../types';
import { isTypeableElement } from '../element';
import { isMouseLikePointerType, isVirtualPointerEvent } from '../event';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';

export interface UseClickProps {
  /**
   * Whether the Hook is enabled, including all internal Effects and event
   * handlers.
   * @default true
   */
  enabled?: boolean | undefined;
  /**
   * The type of event to use to determine a “click” with mouse input.
   * Keyboard clicks work as normal.
   * @default 'click'
   */
  event?: 'click' | 'mousedown' | 'mousedown-only' | undefined;
  /**
   * Whether to toggle the open state with repeated clicks.
   * @default true
   */
  toggle?: boolean | undefined;
  /**
   * Whether to ignore the logic for mouse input (for example, if `useHover()`
   * is also being used).
   * @default false
   */
  ignoreMouse?: boolean | undefined;
  /**
   * If already open from another event such as the `useHover()` Hook,
   * determines whether to keep the floating element open when clicking the
   * reference element for the first time. A getter is read when the press is handled.
   * @default true
   */
  stickIfOpen?: boolean | (() => boolean) | undefined;
  /**
   * Touch-only delay (ms) before opening. Useful to allow mobile viewport/keyboard to settle.
   * @default 0
   */
  touchOpenDelay?: number | undefined;
  /**
   * The reason for the click.
   * @default REASONS.triggerPress
   */
  reason?: typeof REASONS.triggerPress | typeof REASONS.inputPress | undefined;
}

/**
 * Opens or closes the floating element when clicking the reference element.
 * @see https://floating-ui.com/docs/useClick
 *
 * Solid: `props` is read lazily. Returns a live props object.
 */
export function useClick(
  storeParam: PopupInteractionStore | Accessor<PopupInteractionStore>,
  props: UseClickProps = {},
): ElementProps {
  // Solid: the store may be an accessor, for a detached trigger whose store changes when a Root
  // attaches to its handle (upstream re-runs the hook with the new store). Handlers read the current
  // store when they run.
  const store =
    typeof storeParam === 'function' ? storeParam : (): PopupInteractionStore => storeParam;
  const enabled = () => props.enabled ?? true;
  // Solid: the handlers read the options when they run.
  const eventOption = () => props.event ?? 'click';
  const toggle = () => props.toggle ?? true;
  const ignoreMouse = () => props.ignoreMouse ?? false;
  const stickIfOpen = () => props.stickIfOpen ?? true;
  const touchOpenDelay = () => props.touchOpenDelay ?? 0;
  const reason = () => props.reason ?? REASONS.triggerPress;


  const pointerTypeRef: { current: 'mouse' | 'pen' | 'touch' | 'virtual' | undefined } = {
    current: undefined,
  };
  const frame = useAnimationFrame();
  const touchOpenTimeout = useTimeout();

  const reference: ElementProps['reference'] = (() => {
    function setOpenWithTouchDelay(
      nextOpen: boolean,
      nativeEvent: MouseEvent,
      target: HTMLElement,
      pointerType: 'mouse' | 'pen' | 'touch' | 'virtual' | undefined,
    ) {
      const details = createChangeEventDetails(reason(), nativeEvent, target);
      const delay = touchOpenDelay();

      if (nextOpen && pointerType === 'touch' && delay > 0) {
        touchOpenTimeout.start(delay, () => {
          store().setOpen(true, details);
        });
      } else {
        store().setOpen(nextOpen, details);
      }
    }

    function getNextOpen(
      open: boolean,
      currentTarget: EventTarget | null,
      isClickLikeOpenEvent: (eventType: string | undefined) => boolean,
    ) {
      const openEvent = store().context.openEvent;
      const hasClickedOnInactiveTrigger = store().select('anchorElement') !== currentTarget;

      if (open && hasClickedOnInactiveTrigger) {
        // Moving between triggers should always open the newly active one.
        return true;
      }

      if (!open) {
        // A closed popup should open on the next press.
        return true;
      }

      if (!toggle()) {
        // Non-toggle mode never closes on a repeated trigger press.
        return true;
      }

      const stickIfOpenValue = stickIfOpen();
      if (
        openEvent &&
        (typeof stickIfOpenValue === 'function' ? stickIfOpenValue() : stickIfOpenValue)
      ) {
        // Preserve hover/focus-opened popups until the matching click-like event closes them.
        return !isClickLikeOpenEvent(openEvent.type);
      }

      // Otherwise, a repeated click toggles the popup closed.
      return false;
    }

    return {
      onPointerDown(event: PointerEvent) {
        // Screen reader activations (Android TalkBack, desktop screen readers) report a
        // mouse-like `pointerType`, but `ignoreMouse` must not drop them: hover logic cannot
        // open for a virtual press since there is no real pointer movement to wait for.
        // Virtual `touch` presses (iOS VoiceOver) keep their type so `touchOpenDelay` applies.
        pointerTypeRef.current =
          isMouseLikePointerType(event.pointerType, true) && isVirtualPointerEvent(event)
            ? 'virtual'
            : (event.pointerType as 'mouse' | 'pen' | 'touch');
      },
      onMouseDown(event: MouseEvent) {
        const pointerType = pointerTypeRef.current;
        const nativeEvent = event;
        const open = store().select('open');

        // Ignore all buttons except for the "main" button.
        // https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/button
        if (
          event.button !== 0 ||
          eventOption() === 'click' ||
          (isMouseLikePointerType(pointerType, true) && ignoreMouse())
        ) {
          return;
        }

        const nextOpen = getNextOpen(
          open,
          event.currentTarget,
          (openEventType) => openEventType === 'click' || openEventType === 'mousedown',
        );

        // Animations sometimes won't run on a typeable element if using a rAF.
        // Focus is always set on these elements. For touch, we may delay opening.
        // A screen reader press opens synchronously, so the popup's focus lands before the reader
        // re-syncs focus to its cursor, which would otherwise read as a stray move.
        const target = getTarget(nativeEvent);
        const isTypeable = isTypeableElement(target);

        if (isTypeable || pointerType === 'virtual') {
          // A virtual press may target a descendant of the trigger; the trigger is what opened.
          const pressedElement = (isTypeable ? target : event.currentTarget) as HTMLElement;

          // The reader only moves focus to its cursor after the press, so focus the trigger first.
          // Otherwise the popup records the previously focused element as where focus returns.
          // Like the browser's own mousedown focus, skip it when the default was prevented.
          if (!open && !isTypeable && !event.defaultPrevented) {
            pressedElement.focus({ preventScroll: true });
          }

          setOpenWithTouchDelay(nextOpen, nativeEvent, pressedElement, pointerType);
          return;
        }

        // Capture the currentTarget before the rAF.
        // as React sets it to null after the event handler completes.
        const eventCurrentTarget = event.currentTarget as HTMLElement;

        // Wait until focus is set on the element. This is an alternative to
        // `event.preventDefault()` to avoid :focus-visible from appearing when using a pointer.
        frame.request(() => {
          setOpenWithTouchDelay(nextOpen, nativeEvent, eventCurrentTarget, pointerType);
        });
      },
      onClick(event: MouseEvent) {
        const eventOptionValue = eventOption();
        if (eventOptionValue === 'mousedown-only') {
          return;
        }

        const pointerType = pointerTypeRef.current;

        if (eventOptionValue === 'mousedown' && pointerType) {
          pointerTypeRef.current = undefined;
          return;
        }

        if (isMouseLikePointerType(pointerType, true) && ignoreMouse()) {
          return;
        }

        const open = store().select('open');
        const nextOpen = getNextOpen(
          open,
          event.currentTarget,
          (openEventType) =>
            openEventType === 'click' ||
            openEventType === 'mousedown' ||
            openEventType === 'keydown' ||
            openEventType === 'keyup',
        );
        setOpenWithTouchDelay(nextOpen, event, event.currentTarget as HTMLElement, pointerType);
      },
      onKeyDown() {
        pointerTypeRef.current = undefined;
      },
    } as ElementProps['reference'];
  })();

  return createLiveProps(() => (enabled() ? { reference } : EMPTY_OBJECT));
}
