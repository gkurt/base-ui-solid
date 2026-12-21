// Solid-only: no upstream counterpart.
//
// Helpers for code that builds DOM nodes itself, which can't run on the server (there is no
// `document`) and can't claim server-rendered markup while hydrating (Solid hydrates nodes by the
// hydration keys its compiled templates carry, not nodes made with `document.createElement`).
import { isHydrating, onSettled } from 'solid-js';
import { isServer } from '@solidjs/web';
import { NOOP } from '../base-utils/empty';

/**
 * Registers a part with its parent (`register` returns the unregister function), as upstream does
 * from a part's layout effect. A layout effect doesn't run on the server and runs after hydration,
 * and the registration can change the parent's attributes (`aria-describedby`, `data-filled`,
 * `aria-controls`...). So:
 * - on the client, it registers right away;
 * - while hydrating, it registers once hydration has settled: Solid skips attribute writes while
 *   hydrating, so an attribute the registration changed then would keep the server's value;
 * - on the server, it doesn't register (and writes no signal).
 *
 * The server and a hydrating client both register an `onSettled` callback, so their owner trees,
 * and the hydration keys counted from them, stay the same.
 */
export function registerAfterHydration(register: () => () => void): () => void {
  if (!isServer && !isHydrating()) {
    return register();
  }
  let unregister: (() => void) | undefined;
  let disposed = false;
  onSettled(() => {
    if (!isServer && !disposed) {
      unregister = register();
    }
  });
  return () => {
    disposed = true;
    (unregister ?? NOOP)();
  };
}

/**
 * Whether a component can create its element directly (the fast paths in `useRenderElement` and
 * `utils/directProps.ts`). False on the server and while hydrating, where the generic path renders
 * through Solid's `dynamic()`, which renders on the server and claims the server's markup when
 * hydrating. Read once at setup: elements that mount after hydration take the fast path again.
 */
export function canRenderDirectly(): boolean {
  return !isServer && !isHydrating();
}

/**
 * An empty text node used as a fixed point in a list of children (see `PopoverTrigger`). On the
 * server it renders nothing; while hydrating, the client inserts it as a new node, which leaves the
 * hydrated elements around it in place.
 */
export function createAnchorNode(): Text | undefined {
  return isServer ? undefined : document.createTextNode('');
}
