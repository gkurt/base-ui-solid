// Port of packages/react/src/utils/popups/usePopupHandleStore.ts
//
// Solid: `useSyncExternalStore` becomes a version signal bumped by the handle's store listeners.
// `handle` is an accessor and the result is an accessor. There is no hydration pass, so the
// handle's `serverStore` is not read.
import { createEffect, isStatic, untrack, type Accessor } from 'solid-js';
import { signal } from '../../base-utils/signal';
import type { PopupHandleStoreProvider } from './popupHandle';

/**
 * Reads the store currently exposed by a popup handle and subscribes to store-pointer changes.
 * Detached triggers use this to follow a handle as a root attaches or detaches: while no root is
 * attached, the handle exposes its fallback store; once a root attaches, subscribers re-render and
 * read from the live root store.
 *
 * Returns `undefined` when no handle is provided so callers can fall back to their root context.
 *
 * @param handle The popup handle to read from, or `undefined` when the trigger is not handle-bound.
 *   Solid: the trigger's props, read as `props.handle`.
 */
export function usePopupHandleStore<HandleStore>(
  props: { handle?: PopupHandleStoreProvider<HandleStore> | undefined },
): Accessor<HandleStore | undefined> {
  // Solid-only: a trigger without a `handle` prop that can't gain one has nothing to follow.
  if (isStatic(props, 'handle') && untrack(() => props.handle) === undefined) {
    return NO_HANDLE_STORE;
  }
  const handle = () => props.handle;
  const [version, setVersion] = signal(0);
  const bump = () => setVersion((value) => value + 1);
  // The store the accessor last returned, so a change between the first read and the subscription
  // below is not missed (`useSyncExternalStore` checks the snapshot again after subscribing).
  let lastSnapshot: HandleStore | undefined;

  createEffect(handle, (currentHandle) => {
    if (currentHandle === undefined) {
      return undefined;
    }

    const unsubscribe = currentHandle.subscribeStore(bump);
    if (currentHandle.store !== lastSnapshot) {
      bump();
    }
    return unsubscribe;
  });

  return () => {
    version();
    const currentHandle = handle();
    lastSnapshot = currentHandle === undefined ? undefined : currentHandle.store;
    return lastSnapshot;
  };
}

const NO_HANDLE_STORE = (): undefined => undefined;
