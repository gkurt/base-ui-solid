import { createEffect, createSignal, on, onCleanup, type Accessor } from 'solid-js';

export type TransitionStatus = 'starting' | 'ending' | 'idle' | undefined;

/** Waits for all CSS animations/transitions on `el` to finish (immediately when unsupported). */
export function onAnimationsFinished(el: HTMLElement | undefined | null, cb: () => void) {
  let cancelled = false;
  const frame = requestAnimationFrame(() => {
    if (cancelled) return;
    const animations = el && typeof el.getAnimations === 'function' ? el.getAnimations() : [];
    if (animations.length === 0) return cb();
    Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      if (!cancelled) cb();
    });
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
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
        const f1 = requestAnimationFrame(() => {
          const f2 = requestAnimationFrame(() => setStatus('idle'));
          cancel = () => cancelAnimationFrame(f2);
        });
        cancel = () => cancelAnimationFrame(f1);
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
