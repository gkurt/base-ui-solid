// Port of packages/react/src/internals/useTransitionStatus.ts
//
// Solid: `open` is an accessor and the results are accessors. Upstream adjusts `mounted` and
// `transitionStatus` during render (setState in the render body). Here both live in one writable
// derived signal: its compute applies the same adjustments whenever `open` changes, and the
// setters apply them after each write, as React's re-render would. The layout effects become
// two-phase `createEffect`s. With `enableIdleState`, the restart of the phase that upstream writes
// from its idle-state layout effect is part of the derived state.
import { createEffect, createMemo, createSignal, untrack, type Accessor } from 'solid-js';
import { AnimationFrame } from '../base-utils/useAnimationFrame';

/**
 * Solid-only: requests `fn` on the next animation frame, as upstream does, and returns a
 * canceller. Upstream calls `setState` from the frame callback, and React renders that update in a
 * later scheduler task. A Solid write would land in the frame callback's own task (its flush is a
 * microtask), before the browser styles the frame, so an element that mounted with
 * `data-starting-style` would never be styled with it and its CSS transition wouldn't run; and
 * effects that read the status would re-run a task earlier than upstream's (Firefox runs React's
 * render task after timers queued before the frame). So the write moves to a task after the frame.
 * As with React's queued `setState`, cancelling only cancels the frame: once the frame has run,
 * the write is already queued and still lands.
 */
function requestAfterFrame(fn: () => void) {
  const frame = AnimationFrame.request(() => {
    setTimeout(fn);
  });
  return () => {
    AnimationFrame.cancel(frame);
  };
}

export type TransitionStatus = 'starting' | 'ending' | 'idle' | undefined;

type SetStateAction<T> = T | ((prev: T) => T);

interface TransitionState {
  mounted: boolean;
  transitionStatus: TransitionStatus;
}

/**
 * Provides a status string for CSS animations.
 * @param open - a boolean that determines if the element is open.
 * @param enableIdleState - a boolean that enables the `'idle'` state between `'starting'` and `'ending'`
 * @param deferEndingState - a boolean that delays the `'ending'` state by a frame
 * @param animateInitialOpen - a boolean that makes an element which mounts already open still go
 *   through `'starting'`. Off by default so content that was open on the first render (a
 *   `defaultOpen` popup on page load, SSR'd markup) doesn't animate in.
 * @param forceUnmounted - Solid-only: while it returns `true`, `mounted` is reset to `false`. It
 *   ports a caller's own render-phase `if (mounted && x) setMounted(false)`, which React applies in
 *   the same render as this hook's adjustments; a Solid effect would apply it a flush later.
 */
export function useTransitionStatus(
  open: Accessor<boolean>,
  enableIdleState: boolean = false,
  deferEndingState: boolean = false,
  animateInitialOpen?: boolean,
  forceUnmounted?: Accessor<boolean>,
) {
  const initiallyOpen = untrack(open);

  // Upstream's render-phase updates.
  function adjust(isOpen: boolean, prev: TransitionState): TransitionState {
    let { mounted, transitionStatus } = prev;

    if (isOpen && !mounted) {
      mounted = true;
      transitionStatus = 'starting';
    }

    if (!isOpen && mounted && transitionStatus !== 'ending' && !deferEndingState) {
      transitionStatus = 'ending';
    }

    if (!isOpen && !mounted && transitionStatus === 'ending') {
      transitionStatus = undefined;
    }

    // Solid: upstream's idle-state layout effect restarts the phase when the element is (still)
    // mounted as it opens (`if (mounted && transitionStatus !== 'idle') setTransitionStatus('starting')`),
    // e.g. a reopen during the exit. React applies that in the same commit as the open; an effect
    // here would show the stale phase for a flush, so it is part of the derived state.
    if (enableIdleState && isOpen && mounted && transitionStatus !== 'idle') {
      transitionStatus = 'starting';
    }

    return mounted === prev.mounted && transitionStatus === prev.transitionStatus
      ? prev
      : { mounted, transitionStatus };
  }

  // Solid: the caller's render-phase reset (see `forceUnmounted`), then this hook's adjustments
  // again, as React's re-render after the caller's `setMounted(false)` would apply them.
  function adjustAll(isOpen: boolean, prev: TransitionState, unmount: boolean): TransitionState {
    const next = adjust(isOpen, prev);
    return unmount && next.mounted ? adjust(isOpen, { ...next, mounted: false }) : next;
  }

  const [state, setState] = createSignal<TransitionState>(
    (prev) =>
      adjustAll(
        open(),
        prev ?? {
          transitionStatus: initiallyOpen && enableIdleState ? 'idle' : undefined,
          // Starting at `false` while open lets the `open && !mounted` branch below run on the first
          // render, which is what produces the `'starting'` phase. React re-renders before committing, so
          // the element is still mounted in the same pass.
          mounted: initiallyOpen && !animateInitialOpen,
        },
        forceUnmounted?.() ?? false,
      ),
    { ownedWrite: true },
  );

  // Latest written state (Solid 2.0: writes are visible after a flush), so updaters chain.
  let pending: TransitionState | undefined;
  const update = (fn: (prev: TransitionState) => TransitionState) => {
    const next = adjustAll(
      untrack(open),
      fn(pending ?? untrack(state)),
      untrack(() => forceUnmounted?.() ?? false),
    );
    pending = next;
    queueMicrotask(() => {
      pending = undefined;
    });
    setState(() => next);
  };

  const mounted = createMemo(() => state().mounted);
  const transitionStatus = createMemo(() => state().transitionStatus);

  const setMounted = (value: SetStateAction<boolean>) => {
    update((prev) => ({
      ...prev,
      mounted: typeof value === 'function' ? value(prev.mounted) : value,
    }));
  };

  const setTransitionStatus = (value: TransitionStatus) => {
    update((prev) => ({ ...prev, transitionStatus: value }));
  };

  // Solid: `enableIdleState` and `deferEndingState` are fixed at setup, so an effect that does
  // nothing without its flag is not created.
  if (deferEndingState) {
    createEffect(
      () => [open(), mounted(), transitionStatus()] as const,
      ([isOpen, isMounted, status]) => {
        if (!isOpen && isMounted && status !== 'ending') {
          return requestAfterFrame(() => {
            setTransitionStatus('ending');
          });
        }

        return undefined;
      },
    );
  }

  createEffect(
    () => [open(), transitionStatus()] as const,
    ([isOpen, status]) => {
      // Nothing to clear when the element mounted open or reopened after its exit settled.
      if (!isOpen || enableIdleState || status === undefined) {
        return undefined;
      }

      return requestAfterFrame(() => {
        // Avoid `flushSync` here due to Firefox.
        // See https://github.com/mui/base-ui/pull/3424
        setTransitionStatus(undefined);
      });
    },
  );

  if (enableIdleState) {
    createEffect(
      // Upstream's dependencies: each change of the phase requests a new frame.
      () => [open(), mounted(), transitionStatus()] as const,
      ([isOpen]) => {
        // Solid: upstream's `if (mounted && transitionStatus !== 'idle') setTransitionStatus('starting')`
        // is applied by `adjust`, with the open.
        if (!isOpen) {
          return undefined;
        }

        return requestAfterFrame(() => {
          setTransitionStatus('idle');
        });
      },
    );
  }

  return {
    mounted,
    setMounted,
    transitionStatus,
  };
}
