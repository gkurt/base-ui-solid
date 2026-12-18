import { createContext, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

export const visuallyHidden: JSX.CSSProperties = {
  clip: 'rect(0 0 0 0)',
  overflow: 'hidden',
  'white-space': 'nowrap',
  position: 'fixed',
  top: '0',
  left: '0',
  border: '0',
  padding: '0',
  width: '1px',
  height: '1px',
  margin: '-1px',
};

let idCounter = 0;
/** Client-side id (prototype: no SSR id hydration). */
export function createBaseUIId(prefix = 'base-ui') {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function ownerDocument(el?: Element | null) {
  return el?.ownerDocument ?? document;
}

export function contains(parent: Element | null | undefined, child: EventTarget | null) {
  return !!parent && child instanceof Node && parent.contains(child);
}

export type TextDirection = 'ltr' | 'rtl';
const DirectionContext = createContext<() => TextDirection>((): TextDirection => 'ltr');
export const DirectionContextProvider = DirectionContext;
export const useDirection = () => useContext(DirectionContext);

export const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

export function getTabbables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (el) => !el.hasAttribute('inert') && !el.closest('[inert]') && el.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * Context helper that throws a readable error when a part is used outside its root.
 * Returns [Provider, use, useOptional]. In Solid 2.0 the context object is the provider,
 * and a default-less context throws on its own, so optional lookups use a `null` default.
 */
export function createStrictContext<T>(name: string) {
  const Ctx = createContext<T | null>(null);
  const use = (): T => {
    const v = useContext(Ctx);
    if (v == null) throw new Error(`Base UI Solid: <${name}> context is missing. Wrap this part in its Root.`);
    return v;
  };
  const useOptional = (): T | undefined => useContext(Ctx) ?? undefined;
  return [Ctx, use, useOptional] as const;
}
