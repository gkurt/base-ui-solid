import { createEffect, createSignal, on, onCleanup, type Accessor } from 'solid-js';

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
 */
export function createTransitionStatus(open: Accessor<boolean>, element: Accessor<HTMLElement | undefined>) {
  const [mounted, setMounted] = createSignal(open());
  const [status, setStatus] = createSignal<TransitionStatus>(open() ? 'idle' : undefined);
  let cancel: (() => void) | undefined;

  createEffect(
    on(open, (isOpen) => {
      cancel?.();
      if (isOpen) {
        setMounted(true);
        setStatus('starting');
        cancel = nextFrame(() => {
          cancel = nextFrame(() => setStatus('idle'));
        });
      } else if (mounted()) {
        setStatus('ending');
        cancel = onAnimationsFinished(element(), () => {
          setMounted(false);
          setStatus(undefined);
        });
      }
    }, { defer: true }),
  );
  onCleanup(() => cancel?.());

  return { mounted, status };
}

export function transitionAttributes(status: TransitionStatus): Record<string, string> {
  if (status === 'starting') return { 'data-starting-style': '' };
  if (status === 'ending') return { 'data-ending-style': '' };
  return {};
}
