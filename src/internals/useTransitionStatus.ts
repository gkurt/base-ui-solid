// Port of packages/react/src/internals/useTransitionStatus.ts
//
// Solid: `open` is an accessor and the results are accessors. Upstream adjusts `mounted` and
// `transitionStatus` during render (setState in the render body). Here both live in one writable
// derived signal: its compute applies the same adjustments whenever `open` changes, and the
// setters apply them after each write, as React's re-render would. The layout effects become
// two-phase `createEffect`s.
import { createEffect, createMemo, createSignal, untrack, type Accessor } from 'solid-js';
import { AnimationFrame } from '../base-utils/useAnimationFrame';

/**
 * Solid-only: requests `fn` on the next animation frame, as upstream does, and returns a
 * canceller. Upstream calls `setState` from the frame callback; React renders that update in a
 * later scheduler task, after the browser has styled the frame, so an element that mounted with
 * `data-starting-style` is styled with it once and its CSS transition runs. A Solid write lands in
 * the frame callback's own microtask, before the browser styles the frame, so the starting style
 * would never be computed. Reading layout first makes the browser style the mounted element.
 */
function requestAfterFrame(fn: () => void) {
  const frame = AnimationFrame.request(() => {
    if (typeof document !== 'undefined') {
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      document.documentElement.offsetWidth;
    }
    fn();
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
 */
export function useTransitionStatus(
  open: Accessor<boolean>,
  enableIdleState: boolean = false,
  deferEndingState: boolean = false,
  animateInitialOpen?: boolean,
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

    return mounted === prev.mounted && transitionStatus === prev.transitionStatus
      ? prev
      : { mounted, transitionStatus };
  }

  const [state, setState] = createSignal<TransitionState>(
    (prev) =>
      adjust(
        open(),
        prev ?? {
          transitionStatus: initiallyOpen && enableIdleState ? 'idle' : undefined,
          // Starting at `false` while open lets the `open && !mounted` branch below run on the first
          // render, which is what produces the `'starting'` phase. React re-renders before committing, so
          // the element is still mounted in the same pass.
          mounted: initiallyOpen && !animateInitialOpen,
        },
      ),
    { ownedWrite: true },
  );

  // Latest written state (Solid 2.0: writes are visible after a flush), so updaters chain.
  let pending: TransitionState | undefined;
  const update = (fn: (prev: TransitionState) => TransitionState) => {
    const next = adjust(untrack(open), fn(pending ?? untrack(state)));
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

  createEffect(
    () => [open(), mounted(), transitionStatus()] as const,
    ([isOpen, isMounted, status]) => {
      if (!isOpen && isMounted && status !== 'ending' && deferEndingState) {
        const frame = AnimationFrame.request(() => {
          setTransitionStatus('ending');
        });

        return () => {
          AnimationFrame.cancel(frame);
        };
      }

      return undefined;
    },
  );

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

  createEffect(
    () => [open(), mounted(), transitionStatus()] as const,
    ([isOpen, isMounted, status]) => {
      if (!isOpen || !enableIdleState) {
        return undefined;
      }

      if (isMounted && status !== 'idle') {
        setTransitionStatus('starting');
      }

      return requestAfterFrame(() => {
        setTransitionStatus('idle');
      });
    },
  );

  return {
    mounted,
    setMounted,
    transitionStatus,
  };
}
