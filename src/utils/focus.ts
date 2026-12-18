import { createEffect, type Accessor } from 'solid-js';
import { getTabbables } from './misc';

export type FocusTarget = boolean | HTMLElement | null | undefined | (() => HTMLElement | null | undefined | boolean);

function resolveTarget(target: FocusTarget, fallback: () => HTMLElement | null | undefined) {
  const t = typeof target === 'function' ? target() : target;
  if (t === false) return null;
  if (t === true || t == null) return fallback();
  return t as HTMLElement;
}

/**
 * Focus management for popups (port of Base UI's FloatingFocusManager essentials):
 * moves focus in on open, optionally traps Tab, and restores focus on close.
 */
export function createFocusManager(options: {
  open: Accessor<boolean>;
  popup: Accessor<HTMLElement | undefined>;
  trap: Accessor<boolean>;
  initialFocus?: Accessor<FocusTarget>;
  finalFocus?: Accessor<FocusTarget>;
  returnTo: Accessor<HTMLElement | undefined | null>;
  /** When false, focus is not moved in on open (e.g. hover-opened popovers). */
  moveFocus?: Accessor<boolean>;
}) {
  createEffect(
    // Everything the apply phase and its cleanup need is read here, in the tracked compute.
    () => ({
      open: options.open(),
      popup: options.popup(),
      moveFocus: options.moveFocus?.() !== false,
      initialFocus: options.initialFocus?.(),
      finalFocus: options.finalFocus?.(),
      returnTo: options.returnTo(),
    }),
    ({ open, popup, moveFocus, initialFocus, finalFocus, returnTo }) => {
    if (!open || !popup) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    if (moveFocus) {
      queueMicrotask(() => {
        const target = resolveTarget(initialFocus, () => getTabbables(popup)[0] ?? popup);
        target?.focus({ preventScroll: true });
      });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !options.trap()) return;
      const tabbables = getTabbables(popup);
      if (tabbables.length === 0) {
        event.preventDefault();
        popup.focus();
        return;
      }
      const first = tabbables[0];
      const last = tabbables[tabbables.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === popup)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!options.trap()) return;
      const t = event.target as Node;
      if (popup.contains(t)) return;
      // Allow focus inside nested portaled layers (e.g. a popover inside a dialog).
      if ((t as Element).closest?.('[data-base-ui-layer]')) return;
      (getTabbables(popup)[0] ?? popup).focus();
    };
    popup.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);

    return () => {
      popup.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      const active = document.activeElement;
      const focusWasInside = !active || active === document.body || popup.contains(active);
      if (!focusWasInside) return;
      const target = resolveTarget(finalFocus, () => returnTo ?? previouslyFocused);
      queueMicrotask(() => target?.focus({ preventScroll: true }));
    };
  });
}
