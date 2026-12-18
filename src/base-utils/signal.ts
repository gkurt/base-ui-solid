// Solid-only: no upstream counterpart. Owned-write signals and element refs for Solid 2.0 (see PORTING.md).
import { createSignal, onSettled, type Signal } from 'solid-js';

/**
 * Internal component state. Solid 2.0 forbids signal writes from owned scopes (component
 * bodies, refs, effect computes) unless the signal opts in. Library-internal state such as
 * registered elements, measured sizes and transition status is written from refs and effect
 * callbacks by design, so it opts in here.
 *
 * Note: unlike 1.x, `createSignal(fn)` creates a derived signal; to store a function value,
 * wrap it in an object.
 */
export function signal<T>(value: T): Signal<T>;
export function signal<T>(): Signal<T | undefined>;
export function signal<T>(value?: T): Signal<T | undefined> {
  return createSignal<T | undefined>(value as any, { ownedWrite: true }) as Signal<T | undefined>;
}

/**
 * Element ref for component bodies. Writing an element signal from a ref happens inside the
 * element's own spread effect; when that spread also reads the element (ids, tabindex,
 * indexes), Solid 2.0 flags the feedback (EFFECT_WRITES_OWN_SOURCE). This publishes the
 * element in `onSettled` instead, right after mount.
 */
export function createElementRef<T extends Element = HTMLElement>() {
  let node: T | undefined;
  const [el, setEl] = signal<T>();
  onSettled(() => {
    if (node) setEl(() => node);
  });
  return {
    ref: (e: T) => {
      node = e;
    },
    el,
    /** The element as soon as the ref ran (plain read; `el()` updates only after a flush). */
    node: () => node,
  };
}
