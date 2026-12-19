// Port of packages/react/src/utils/popups/interactions/useFocus.ts
//
// Solid: runs once. `props` is read lazily (pass getters for values that change). The effects key
// on `enabled`; the reference props are built once and the returned props object follows `enabled`
// (`createLiveProps`). Events are native, so `event.nativeEvent` is the event itself.
// React's `onFocus`/`onBlur` bubble, so they become `onFocusIn`/`onFocusOut` (see PORTING.md).
import { createEffect, type Accessor } from 'solid-js';
import { addEventListener } from '../../../base-utils/addEventListener';
import { platform } from '../../../base-utils/platform';
import { mergeCleanups } from '../../../base-utils/mergeCleanups';
import { ownerDocument } from '../../../base-utils/owner';
import { useTimeout } from '../../../base-utils/useTimeout';
import { activeElement, contains, getTarget } from '../../../base-utils/shadowDom';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import { getWindow, isElement, isHTMLElement } from '@floating-ui/utils/dom';
import type { ElementProps, PopupInteractionStore } from '../types';
import { createAttribute } from '../createAttribute';
import { isTargetInsideEnabledTrigger, isTypeableElement, matchesFocusVisible } from '../element';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import type { FloatingUIOpenChangeDetails } from '../../../internals/types';

const isMacSafari = platform.os.mac && platform.engine.webkit;

export interface UseFocusProps {
  /**
   * Whether the Hook is enabled, including all internal Effects and event
   * handlers.
   * @default true
   */
  enabled?: boolean | undefined;
  /**
   * Waits for the specified time before opening.
   * @default undefined
   */
  delay?: number | undefined;
}

/**
 * Opens the floating element while the reference element has focus, like CSS
 * `:focus`.
 * @see https://floating-ui.com/docs/useFocus
 *
 * Solid: `props` is read lazily. Returns a live props object.
 */
export function useFocus(
  storeParam: PopupInteractionStore | Accessor<PopupInteractionStore>,
  props: UseFocusProps = {},
): ElementProps {
  const enabled = () => props.enabled ?? true;
  const delay = () => props.delay;

  // Solid: the store may be an accessor, for a detached trigger whose store changes when a Root
  // attaches to its handle (upstream re-runs the hook with the new store). The effects re-subscribe
  // when it changes; handlers read the current store when they run.
  const store =
    typeof storeParam === 'function' ? storeParam : (): PopupInteractionStore => storeParam;

  const blockFocusRef = { current: false };
  // Track which reference should be blocked from re-opening after Escape/press dismissal.
  const blockedReferenceRef: { current: Element | null } = { current: null };
  const keyboardModalityRef = { current: true };

  const timeout = useTimeout();

  createEffect(
    () => [enabled(), store()] as const,
    ([isEnabled, currentStore]) => {
      const domReference = currentStore.select('anchorElement');

      if (!isEnabled) {
        return undefined;
      }

      const win = getWindow(domReference);

      // If the reference was focused and the user left the tab/window, and the
      // floating element was not open, the focus should be blocked when they
      // return to the tab/window.
      function onBlur() {
        const currentDomReference = store().select('anchorElement');
        if (
          !store().select('open') &&
          isHTMLElement(currentDomReference) &&
          currentDomReference === activeElement(ownerDocument(currentDomReference))
        ) {
          blockFocusRef.current = true;
          blockedReferenceRef.current = currentDomReference;
        }
      }

      function onKeyDown() {
        keyboardModalityRef.current = true;
      }

      function onPointerDown() {
        keyboardModalityRef.current = false;
      }

      return mergeCleanups(
        addEventListener(win, 'blur', onBlur),
        isMacSafari && addEventListener(win, 'keydown', onKeyDown, true),
        isMacSafari && addEventListener(win, 'pointerdown', onPointerDown, true),
      );
    },
  );

  createEffect(
    () => [enabled(), store()] as const,
    ([isEnabled, currentStore]) => {
      if (!isEnabled) {
        return undefined;
      }
      const { events } = currentStore.context;

      function onOpenChangeLocal(details: FloatingUIOpenChangeDetails) {
        if (details.reason === REASONS.triggerPress || details.reason === REASONS.escapeKey) {
          const referenceElement = store().select('anchorElement');
          if (isElement(referenceElement)) {
            blockedReferenceRef.current = referenceElement;
            blockFocusRef.current = true;
          }
        }
      }

      events.on('openChange', onOpenChangeLocal);
      return () => {
        events.off('openChange', onOpenChangeLocal);
      };
    },
  );

  const reference: ElementProps['reference'] = (() => {
    function resetBlockedFocus() {
      blockFocusRef.current = false;
      blockedReferenceRef.current = null;
    }

    return {
      onMouseLeave() {
        resetBlockedFocus();
      },
      // Solid: `onFocus` upstream (React's focus events bubble).
      onFocusIn(event: FocusEvent) {
        const focusTarget = event.currentTarget as Element;

        if (blockFocusRef.current) {
          if (blockedReferenceRef.current === focusTarget) {
            return;
          }

          resetBlockedFocus();
        }

        const target = getTarget(event);

        if (isElement(target)) {
          // Safari fails to match `:focus-visible` if focus was initially
          // outside the document.
          if (isMacSafari && !event.relatedTarget) {
            if (!keyboardModalityRef.current && !isTypeableElement(target)) {
              return;
            }
          } else if (!matchesFocusVisible(target)) {
            return;
          }
        }

        const movedFromOtherEnabledTrigger = isTargetInsideEnabledTrigger(
          event.relatedTarget,
          store().context.triggerElements,
        );

        const nativeEvent = event;
        const currentTarget = event.currentTarget;
        const delayValue = delay();

        if ((store().select('open') && movedFromOtherEnabledTrigger) || !delayValue) {
          store().setOpen(
            true,
            createChangeEventDetails(
              REASONS.triggerFocus,
              nativeEvent,
              currentTarget as HTMLElement,
            ),
          );
          return;
        }

        timeout.start(delayValue, () => {
          if (blockFocusRef.current) {
            return;
          }

          store().setOpen(
            true,
            createChangeEventDetails(
              REASONS.triggerFocus,
              nativeEvent,
              currentTarget as HTMLElement,
            ),
          );
        });
      },
      // Solid: `onBlur` upstream (React's focus events bubble).
      onFocusOut(event: FocusEvent) {
        resetBlockedFocus();

        const relatedTarget = event.relatedTarget;
        const nativeEvent = event;

        // Hit the non-modal focus management portal guard. Focus will be
        // moved into the floating element immediately after.
        const movedToFocusGuard =
          isElement(relatedTarget) &&
          relatedTarget.hasAttribute(createAttribute('focus-guard')) &&
          relatedTarget.getAttribute('data-type') === 'outside';

        // Wait for the window blur listener to fire.
        timeout.start(0, () => {
          const domReference = store().select('anchorElement');
          const activeEl = activeElement(ownerDocument(domReference));

          // Focus left the page, keep it open.
          if (!relatedTarget && activeEl === domReference) {
            return;
          }

          // When focusing the reference element (e.g. regular click), then
          // clicking into the floating element, prevent it from hiding.
          // Note: it must be focusable, e.g. `tabindex="-1"`.
          // We can not rely on relatedTarget to point to the correct element
          // as it will only point to the shadow host of the newly focused element
          // and not the element that actually has received focus if it is located
          // inside a shadow root.
          if (
            contains(store().context.positioning?.refs.floating.current, activeEl) ||
            contains(domReference, activeEl) ||
            movedToFocusGuard
          ) {
            return;
          }

          // If the next focused element is one of the triggers, do not close
          // the floating element. The focus handler of that trigger will
          // handle the open state.
          const nextFocusedElement = relatedTarget ?? activeEl;
          if (isTargetInsideEnabledTrigger(nextFocusedElement, store().context.triggerElements)) {
            return;
          }

          store().setOpen(false, createChangeEventDetails(REASONS.triggerFocus, nativeEvent));
        });
      },
    } as ElementProps['reference'];
  })();

  return createLiveProps(() => (enabled() ? { reference } : {}));
}
