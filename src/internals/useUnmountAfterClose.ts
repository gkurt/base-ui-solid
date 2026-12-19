// Port of packages/react/src/internals/useUnmountAfterClose.ts
//
// Solid: `parameters` fields are read lazily (pass getters) and the results are accessors.
// React's per-commit layout effect (no deps) becomes an effect over everything it reads; Solid
// effects run after the writes of the whole batch have landed, which is the "decide once the
// batch commits" point upstream waits for.
import { createEffect, untrack } from 'solid-js';
import { signal } from '../base-utils/signal';
import { useTransitionStatus } from './useTransitionStatus';
import { useOpenChangeComplete } from './useOpenChangeComplete';

export interface UseUnmountAfterCloseParameters {
  /**
   * Whether the popup is open.
   */
  open: boolean;
  /**
   * Ref to the element whose closing animations are awaited before unmounting.
   */
  ref: { current: HTMLElement | null | undefined };
  /**
   * Whether the current close cycle asked to keep the popup mounted until the `unmount` action
   * is called. Ignored while `open`.
   */
  preventUnmountOnClose: boolean;
  /**
   * Writes `preventUnmountOnClose`. Opening starts a new close cycle, so the hook clears it
   * whenever `open` becomes `true`.
   */
  setPreventUnmountOnClose: (preventUnmountOnClose: boolean) => void;
  /**
   * Subscribes to updates that can attach the element behind `ref`, and returns the unsubscribe
   * function. A popup that closes before its element attaches waits for it, then for its closing
   * animations.
   */
  subscribeToAttach?: ((listener: () => void) => () => void) | undefined;
  /**
   * Runs once per unmount, whether it completed automatically or through `forceUnmount`.
   */
  onUnmount: () => void;
  /**
   * Whether a popup that mounts already open should still play its enter transition.
   * See `useTransitionStatus`.
   */
  animateInitialOpen?: boolean | undefined;
}

/**
 * Keeps a popup mounted through its closing animation and unmounts it once the animation
 * finishes, unless the close cycle opted out through `preventUnmountOnClose`.
 * Store-agnostic: hosts sync `mounted` and `transitionStatus` wherever they need them.
 *
 * @returns `forceUnmount` unmounts the popup immediately. It is a no-op once the popup is already
 *   unmounted, so calling it after the automatic unmount doesn't repeat the completion callback,
 *   and a call while the popup is open only takes effect if a close commits in the same batch.
 */
export function useUnmountAfterClose(parameters: UseUnmountAfterCloseParameters) {
  const open = () => parameters.open;
  const ref = parameters.ref;
  const setPreventUnmountOnClose = (value: boolean) => parameters.setPreventUnmountOnClose(value);
  const onUnmount = () => parameters.onUnmount();

  // `animateInitialOpen` only decides the initial state.
  const { mounted, setMounted, transitionStatus } = useTransitionStatus(
    open,
    false,
    false,
    untrack(() => parameters.animateInitialOpen),
  );

  // Opening starts a new close cycle. Derive during render so the close-completion hook below
  // reads the value on the same pass, and clear the stored value so it doesn't leak into the next
  // close. The effect only runs when `open` changes, so an opt-out recorded while a controlled
  // close is still pending (for example in a transition) is not cleared by the render that still
  // sees `open`.
  const preventUnmountingOnClose = () => (open() ? false : parameters.preventUnmountOnClose);
  createEffect(open, (isOpen) => {
    if (isOpen) {
      setPreventUnmountOnClose(false);
    }
  });

  // Mirrors `mounted` synchronously so repeated `forceUnmount()` calls in one batch complete
  // closing once. Resynced on every commit unless `unmount` already ran in it (see below):
  // `setMounted(false)` while open re-mounts on the next render without changing the committed
  // `mounted`, so a `[mounted]` dependency would leave the mirror stale and block every later
  // unmount.
  const mountedRef = { current: untrack(mounted) };
  // A `forceUnmount()` call while open is decided in the commit that renders its request. Other
  // renders in the same batch can commit first, such as a store update React 18 flushes
  // synchronously, before the batch's own state (a controlled `open` prop) has landed.
  const [unmountRequest, setUnmountRequest] = signal(0);
  const unmountRequestRef = { current: 0 };
  const pendingUnmountRef = { current: null as number | null };

  // Set when `unmount` runs during this render's commit before the effect below, for example from
  // a descendant's layout effect. The committed `mounted` is stale then, and resyncing the mirror
  // to it would let the close completion unmount a second time.
  // Solid: there is no render pass to scope a flag to, so `unmount` bumps a version instead. The
  // effect below resyncs only when the `mounted` it read was computed after the latest unmount.
  let unmountCount = 0;
  const [unmountVersion, setUnmountVersion] = signal(0);

  const unmount = () => {
    unmountCount += 1;
    setUnmountVersion(unmountCount);
    mountedRef.current = false;
    setMounted(false);
    onUnmount();
  };

  createEffect(
    () => ({
      mounted: mounted(),
      open: open(),
      unmountRequest: unmountRequest(),
      unmountVersion: unmountVersion(),
    }),
    (committed) => {
      if (committed.unmountVersion === unmountCount) {
        mountedRef.current = committed.mounted;
      }
      if (
        pendingUnmountRef.current !== null &&
        pendingUnmountRef.current <= committed.unmountRequest
      ) {
        pendingUnmountRef.current = null;
        if (!committed.open && mountedRef.current) {
          unmount();
        }
      }
    },
  );

  const forceUnmount = () => {
    if (!mountedRef.current) {
      return;
    }
    // Read like an event handler: callers include effect callbacks.
    if (untrack(open)) {
      // The rendered `open` can't tell a stale exit-animation callback after a quick reopen from a
      // close batched with this call (`close(); unmount()`). Decide once the batch commits: unmount
      // if the popup closed, otherwise drop the call rather than run the host's unmount cleanup and
      // the close completion against a live popup.
      unmountRequestRef.current += 1;
      pendingUnmountRef.current = unmountRequestRef.current;
      setUnmountRequest(unmountRequestRef.current);
      return;
    }
    unmount();
  };

  const waitsForClose = () => mounted() && !open() && !preventUnmountingOnClose();

  // The portal renders the popup a few commits after it mounts. A close within that window starts
  // waiting before the element exists, so the wait restarts once it attaches.
  const [attachCount, setAttachCount] = signal(0);
  createEffect(
    () => [waitsForClose(), parameters.subscribeToAttach] as const,
    ([waits, subscribeToAttach]) => {
      if (!waits || ref.current != null || !subscribeToAttach) {
        return undefined;
      }
      const unsubscribe = subscribeToAttach(() => {
        if (ref.current != null) {
          unsubscribe();
          setAttachCount((count) => count + 1);
        }
      });
      return unsubscribe;
    },
  );

  // Solid-only (upstream needs no counterpart): the element attaches from its ref, mid-render,
  // and a close can land in the same flush (the portal renders the popup while a layout effect
  // closes it). Upstream's completion is a passive effect that runs after the attaching commit,
  // once the popup's refs and layout effects have run: the positioner has published its element
  // and `FloatingFocusManager` has armed its return focus. Solid runs the Root's effect before the
  // popup's, and the positioner publishes in `onSettled`, so a completion in the flush in which
  // the element attached waits a microtask (see PORTING: passive effects that rely on children's
  // layout effects). An attach is a notification in which the ref goes from `null` to an element;
  // notifications are synchronous, so it is recorded as it happens, and the effect after
  // `useOpenChangeComplete` below clears it once that flush's effects have run.
  let attachingElement: HTMLElement | null = null;
  let lastAttachedElement: HTMLElement | null = null;
  const [attachVersion, setAttachVersion] = signal(0);
  // Subscribed from an effect: hosts can pass a `ref` that is only readable once they are set up.
  createEffect(
    () => parameters.subscribeToAttach,
    (subscribeToAttach) => {
      lastAttachedElement = ref.current ?? null;
      return subscribeToAttach?.(() => {
        const element = ref.current ?? null;
        if (element === lastAttachedElement) {
          return;
        }
        const attached = lastAttachedElement === null && element != null;
        lastAttachedElement = element;
        if (attached) {
          attachingElement = element;
          setAttachVersion((version) => version + 1);
        }
      });
    },
  );

  const completeClose = () => {
    // Read when the completion fires, which can be synchronously inside the effect.
    if (!untrack(open)) {
      forceUnmount();
    }
  };

  useOpenChangeComplete({
    get enabled() {
      return waitsForClose();
    },
    get open() {
      return open();
    },
    ref,
    get restartKey() {
      return attachCount();
    },
    onComplete() {
      if (ref.current != null && ref.current === attachingElement) {
        queueMicrotask(completeClose);
        return;
      }
      completeClose();
    },
  });

  // Created after `useOpenChangeComplete` so that it runs after the completion's effect in the same
  // flush (see above).
  createEffect(attachVersion, () => {
    attachingElement = null;
  });

  return { mounted, transitionStatus, preventUnmountingOnClose, forceUnmount };
}
