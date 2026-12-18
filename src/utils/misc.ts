import { createContext, useContext, type JSX } from 'solid-js';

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
export const DirectionContextProvider = DirectionContext.Provider;
export const useDirection = () => useContext(DirectionContext);

export const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

export function getTabbables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (el) => !el.hasAttribute('inert') && !el.closest('[inert]') && el.getAttribute('aria-hidden') !== 'true',
  );
}

/** Context helper that throws a readable error when a part is used outside its root. */
export function createStrictContext<T>(name: string) {
  const Ctx = createContext<T>();
  const use = (): T => {
    const v = useContext(Ctx);
    if (v === undefined) throw new Error(`Base UI Solid: <${name}> context is missing. Wrap this part in its Root.`);
    return v;
  };
  return [Ctx.Provider, use, () => useContext(Ctx)] as const;
}
