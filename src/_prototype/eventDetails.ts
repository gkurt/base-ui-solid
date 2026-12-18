export interface BaseUIChangeEventDetails<Reason extends string = string> {
  /** Why the change happened, e.g. `'trigger-press'`, `'escape-key'`, `'outside-press'`. */
  reason: Reason;
  /** The native event that caused the change, if any. */
  event: Event | undefined;
  /** Cancels the internal state update (useful for uncontrolled components). */
  cancel(): void;
  /** Allows the event to propagate further (e.g. Escape reaching a parent popup). */
  allowPropagation(): void;
  readonly isCanceled: boolean;
  readonly isPropagationAllowed: boolean;
  /** The element that triggered the change, when relevant. */
  trigger?: Element;
}

export function createChangeEventDetails<Reason extends string>(
  reason: Reason,
  event?: Event,
  trigger?: Element,
): BaseUIChangeEventDetails<Reason> {
  let canceled = false;
  let propagationAllowed = false;
  return {
    reason,
    event,
    trigger,
    cancel() {
      canceled = true;
    },
    allowPropagation() {
      propagationAllowed = true;
    },
    get isCanceled() {
      return canceled;
    },
    get isPropagationAllowed() {
      return propagationAllowed;
    },
  };
}

export const REASONS = {
  none: 'none',
  triggerPress: 'trigger-press',
  triggerHover: 'trigger-hover',
  triggerFocus: 'trigger-focus',
  outsidePress: 'outside-press',
  escapeKey: 'escape-key',
  closePress: 'close-press',
  itemPress: 'item-press',
  focusOut: 'focus-out',
  listNavigation: 'list-navigation',
  keyboard: 'keyboard',
  inputChange: 'input-change',
  increment: 'increment-press',
  decrement: 'decrement-press',
  drag: 'drag',
  trackPress: 'track-press',
  imperative: 'imperative-action',
} as const;
