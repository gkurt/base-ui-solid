// Port of packages/utils/src/useMergedRefs.ts (Solid: refs are callbacks or { current } objects)
import { getOwner, onCleanup } from 'solid-js';

type RefObject<I> = { current: I | null };
type RefCallback<I> = (instance: I) => void | (() => void);

type Empty = null | undefined;
type InputRef<I> = RefCallback<I> | RefObject<I> | Empty;
type Result<I> = RefCallback<I> | null;
type Cleanup = () => void;

type ForkRef<I> = {
  callback: RefCallback<I> | null;
  cleanup: Cleanup | null;
  refs: InputRef<I>[];
  /** Solid-only: the element the refs are attached to, cleared on disposal. */
  instance: I | null;
};

/**
 * Merges refs into a single memoized callback ref or `null`.
 * This makes sure multiple refs are updated together and have the same value.
 *
 * This function accepts up to four refs. If you need to merge more, or have an unspecified number of refs to merge,
 * use `useMergedRefsN` instead.
 */
export function useMergedRefs<I>(a: InputRef<I>, b: InputRef<I>): Result<I>;
export function useMergedRefs<I>(a: InputRef<I>, b: InputRef<I>, c: InputRef<I>): Result<I>;
export function useMergedRefs<I>(
  a: InputRef<I>,
  b: InputRef<I>,
  c: InputRef<I>,
  d: InputRef<I>,
): Result<I>;
export function useMergedRefs<I>(
  a: InputRef<I>,
  b: InputRef<I>,
  c?: InputRef<I>,
  d?: InputRef<I>,
): Result<I> {
  const forkRef = createForkRef<I>();
  if (didChange(forkRef, a, b, c, d)) {
    update(forkRef, [a, b, c, d]);
  }
  return forkRef.callback;
}

/**
 * Merges an array of refs into a single memoized callback ref or `null`.
 *
 * If you need to merge a fixed number (up to four) of refs, use `useMergedRefs` instead for better performance.
 */
export function useMergedRefsN<I>(refs: InputRef<I>[]): Result<I> {
  const forkRef = createForkRef<I>();
  if (didChangeN(forkRef, refs)) {
    update(forkRef, refs);
  }
  return forkRef.callback;
}

function createForkRef<I>(): ForkRef<I> {
  const forkRef: ForkRef<I> = {
    callback: null,
    cleanup: null as Cleanup | null,
    refs: [],
    instance: null,
  };
  // Solid-only: React calls a callback ref with `null` when the element unmounts, which detaches
  // every merged ref. Solid never calls a ref again, so object refs are cleared when the owner is
  // disposed instead; without it, an object ref that outlives the component (a context default's
  // `inputRef`, say) keeps the removed DOM tree alive. Solid disposes the old owner after a
  // replacing element attached its refs, so only refs still holding this element are cleared,
  // and callback refs are left alone: calling them with `null` then would undo the new attach.
  if (getOwner()) {
    onCleanup(() => {
      if (forkRef.instance != null) {
        detachObjectRefs(forkRef.refs, forkRef.instance);
        forkRef.instance = null;
      }
    });
  }
  return forkRef;
}

/**
 * Solid-only: clears the object refs that still hold `instance`. Used when an owner is disposed,
 * where React would have called the ref with `null` on unmount.
 */
export function detachObjectRefs<I>(refs: InputRef<I>[], instance: I) {
  for (let i = 0; i < refs.length; i += 1) {
    const ref = refs[i];
    if (ref != null && typeof ref === 'object' && ref.current === instance) {
      ref.current = null;
    }
  }
}

function didChange<I>(
  forkRef: ForkRef<I>,
  a: InputRef<I>,
  b: InputRef<I>,
  c: InputRef<I>,
  d: InputRef<I>,
) {
  // prettier-ignore
  return (
    forkRef.refs[0] !== a ||
    forkRef.refs[1] !== b ||
    forkRef.refs[2] !== c ||
    forkRef.refs[3] !== d
  )
}

function didChangeN<I>(forkRef: ForkRef<I>, newRefs: InputRef<I>[]) {
  return (
    forkRef.refs.length !== newRefs.length ||
    forkRef.refs.some((ref, index) => ref !== newRefs[index])
  );
}

function update<I>(forkRef: ForkRef<I>, refs: InputRef<I>[]) {
  forkRef.refs = refs;

  if (refs.every((ref) => ref == null)) {
    forkRef.callback = null;
    return;
  }

  forkRef.callback = (instance: I) => {
    if (forkRef.cleanup) {
      forkRef.cleanup();
      forkRef.cleanup = null;
    }
    forkRef.instance = instance ?? null;

    if (instance != null) {
      const cleanupCallbacks = Array(refs.length).fill(null) as Array<Cleanup | null>;

      for (let i = 0; i < refs.length; i += 1) {
        const ref = refs[i];
        if (typeof ref === 'function') {
          const refCleanup = ref(instance);
          if (typeof refCleanup === 'function') {
            cleanupCallbacks[i] = refCleanup;
          }
        } else if (ref != null && typeof ref === 'object') {
          ref.current = instance;
        }
      }

      forkRef.cleanup = () => {
        for (let i = 0; i < refs.length; i += 1) {
          const ref = refs[i];
          if (typeof ref === 'function') {
            const cleanupCallback = cleanupCallbacks[i];
            if (typeof cleanupCallback === 'function') {
              cleanupCallback();
            } else {
              // Legacy ref with no attach-time cleanup: detach by calling it with `null`.
              // It returns nothing; React 19 cleanups are handled in the branch above.
              void (ref as (instance: I | null) => void)(null);
            }
          } else if (ref != null && typeof ref === 'object') {
            ref.current = null;
          }
        }
      };
    }
  };
}
