import { createEffect, createMemo, onCleanup, untrack, type Accessor } from 'solid-js';
import { signal } from './signal';

export type TransitionStatus = 'starting' | 'ending' | 'idle' | undefined;

/**
 * Next animation frame, with a timeout fallback: rAF is paused in background tabs/hidden
 * webviews, which would otherwise leave popups stuck in their starting/ending state.
 */
export function nextFrame(cb: () => void): () => void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    cb();
  };
  const frame = requestAnimationFrame(run);
  const timer = setTimeout(run, 50);
  return () => {
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}

/** Waits for all CSS animations/transitions on `el` to finish (immediately when unsupported). */
export function onAnimationsFinished(el: HTMLElement | undefined | null, cb: () => void) {
  let cancelled = false;
  const cancelFrame = nextFrame(() => {
    if (cancelled) return;
    const animations = el && typeof el.getAnimations === 'function' ? el.getAnimations() : [];
    if (animations.length === 0) return cb();
    Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      if (!cancelled) cb();
    });
  });
  return () => {
    cancelled = true;
    cancelFrame();
  };
}

/**
 * Port of Base UI's transition status + unmount-after-exit-animation logic.
 * - `mounted` stays true while the exit animation runs.
 * - `status` drives `data-starting-style` / `data-ending-style`.
 *
 * Everything that must change in the same flush as `open` is derived (Solid 2.0 flags effect
 * relays as EFFECT_RELAY_TEAR, and a relayed `mounted` would drop to false for one frame on
 * close). Only timer-driven facts are signals: `entered` (the frame after opening) and
 * `exitsFinished` (how many exit animations have completed).
 */
export function createTransitionStatus(open: Accessor<boolean>, element: Accessor<HTMLElement | undefined>) {
  const initiallyOpen = untrack(open);
  // Counts open -> closed transitions, in the same flush as the close.
  const closes = createMemo<{ open: boolean; count: number }>(
    (prev) => {
      const o = open();
      const p = prev ?? { open: initiallyOpen, count: 0 };
      return { open: o, count: p.count + (p.open && !o ? 1 : 0) };
    },
  );
  const [exitsFinished, setExitsFinished] = signal(0);
  const [entered, setEntered] = signal(initiallyOpen);
  let isEntered = initiallyOpen;
  let cancel: (() => void) | undefined;

  const exiting = () => !open() && closes().count > exitsFinished();

  createEffect(
    () => ({ isOpen: open(), count: closes().count }),
    ({ isOpen, count }) => {
      cancel?.();
      if (isOpen) {
        // `entered` was reset on close, so a normal open starts in 'starting' with no write here.
        if (isEntered) {
          isEntered = false;
          setEntered(false);
        }
        cancel = nextFrame(() => {
          cancel = nextFrame(() => {
            isEntered = true;
            setEntered(true);
          });
        });
      } else if (count > 0) {
        // Not read while closed, so resetting it now causes no tear.
        isEntered = false;
        setEntered(false);
        cancel = onAnimationsFinished(untrack(element), () => setExitsFinished(count));
      }
    },
    { defer: true },
  );
  onCleanup(() => cancel?.());

  const mounted = () => open() || exiting();
  const status = (): TransitionStatus => {
    if (open()) return entered() ? 'idle' : 'starting';
    return exiting() ? 'ending' : undefined;
  };
  return { mounted, status };
}

export function transitionAttributes(status: TransitionStatus): Record<string, string> {
  if (status === 'starting') return { 'data-starting-style': '' };
  if (status === 'ending') return { 'data-ending-style': '' };
  return {};
}
