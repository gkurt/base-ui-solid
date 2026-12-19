// Port of packages/react/src/utils/popups/useTriggerFocusGuards.ts
//
// Solid: handlers receive native `FocusEvent`s, `React.RefObject<T>` becomes `{ current: T }`, and
// `ReactDOM.flushSync(fn)` becomes `fn(); flush()`. The store may be an accessor.
import { flush, type Accessor } from 'solid-js';
import { getTabbableNearElement, isOutsideEvent } from './focus/tabbable';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

/**
 * Minimal store interface required by the focus guard hook.
 * Both PopoverStore and MenuStore satisfy this interface.
 */
interface TriggerFocusGuardStore {
  setOpen(open: boolean, eventDetails: BaseUIChangeEventDetails<typeof REASONS.focusOut>): void;
  select(key: 'positionerElement'): HTMLElement | null;
  context: {
    /**
     * Shared with the focus manager through `getInsideElements` so that blurring the trigger
     * onto this guard does not close the popup before the guard's own focus handler runs.
     */
    readonly beforeTriggerFocusGuardRef: { current: HTMLElement | null };
    readonly beforeContentFocusGuardRef: { current: HTMLElement | null };
    readonly triggerFocusTargetRef: { current: HTMLElement | null };
  };
}

/**
 * Provides focus guard handlers for popup triggers (Popover, Menu).
 *
 * When the popup is open, invisible focus guard elements are placed before and after
 * the trigger. These handlers close the popup and move focus to the appropriate
 * tabbable element when the guards receive focus (i.e. when the user tabs out).
 */
export function useTriggerFocusGuards(
  storeParam: TriggerFocusGuardStore | Accessor<TriggerFocusGuardStore>,
  triggerElementRef: { current: HTMLElement | null },
) {
  // Solid: the store may be an accessor, for a detached trigger whose store changes when a Root
  // attaches to its handle (upstream re-runs the hook with the new store).
  const store =
    typeof storeParam === 'function' ? storeParam : (): TriggerFocusGuardStore => storeParam;

  function closeAndFocus(
    event: FocusEvent,
    direction: 1 | -1,
    positionerElement: HTMLElement | null,
  ) {
    const guard = event.currentTarget as HTMLElement;

    store().setOpen(false, createChangeEventDetails(REASONS.focusOut, event, guard));
    flush();

    // The close callback may change the tab order. Resolve it after the flush, using
    // the trigger as the anchor if the guard unmounted, even when its tabIndex is -1.
    getTabbableNearElement(
      guard.isConnected ? guard : triggerElementRef.current,
      direction,
      positionerElement,
    )?.focus();
  }

  function handlePreFocusGuardFocus(event: FocusEvent) {
    closeAndFocus(event, -1, store().select('positionerElement'));
  }

  function handleFocusTargetFocus(event: FocusEvent) {
    const positionerElement = store().select('positionerElement');
    if (positionerElement && isOutsideEvent(event, positionerElement)) {
      store().context.beforeContentFocusGuardRef.current?.focus();
    } else {
      closeAndFocus(event, 1, positionerElement);
    }
  }

  return { handlePreFocusGuardFocus, handleFocusTargetFocus };
}
