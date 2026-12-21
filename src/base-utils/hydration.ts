// Port of packages/utils/src/hydration.ts
//
// Solid: upstream tells hydration from a client-only mount with `useSyncExternalStore`'s server
// snapshot; Solid says so directly with `isHydrating()`, read at setup. The hooks return accessors
// and switch from `onSettled`, once hydration is over, as Solid's docs prescribe. The React 17
// fallback has no counterpart.
//
// The server and a hydrating client both register the `onSettled` callback: it is an owner, and
// hydration keys are counted from owners.
import { isHydrating, onSettled, type Accessor } from 'solid-js';
import { isServer } from '@solidjs/web';
import { signal } from './signal';

const TRUE: Accessor<boolean> = () => true;

/** Returns `true` once Solid has taken over on the client. */
export function useIsHydrated(): Accessor<boolean> {
  if (!isServer && !isHydrating()) {
    return TRUE;
  }
  const [hydrated, setHydrated] = signal(false);
  onSettled(() => {
    if (!isServer) {
      setHydrated(true);
    }
  });
  return hydrated;
}

/**
 * Returns `true` while Solid is rendering on the server or hydrating server-rendered markup, and
 * `false` for fresh client-only mounts: the inverse of {@link useIsHydrated}.
 */
export function useIsHydrating(): Accessor<boolean> {
  const hydrated = useIsHydrated();
  return () => !hydrated();
}
