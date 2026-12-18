import { createSignal, getOwner, onCleanup, type Accessor } from 'solid-js';
import type { Orientation } from './types';
import type { TextDirection } from './misc';

export interface CompositeOptions {
  orientation: () => Orientation | 'both';
  loop: () => boolean;
  direction?: () => TextDirection;
  /** Called when keyboard navigation moves the highlight. */
  onNavigate?: (index: number, element: HTMLElement, event: KeyboardEvent) => void;
  /** Items matching this are skipped (default: data-disabled / aria-disabled). */
  isDisabled?: (el: HTMLElement) => boolean;
  /** Enable Home/End (default true). */
  homeEnd?: boolean;
}

const defaultDisabled = (el: HTMLElement) =>
  el.hasAttribute('data-disabled') || el.getAttribute('aria-disabled') === 'true' || (el as HTMLButtonElement).disabled === true;

/**
 * Roving-tabindex list (port of Base UI's CompositeRoot/CompositeItem essentials).
 * Items register their element; order follows the DOM.
 */
export function createComposite(options: CompositeOptions) {
  const [registered, setRegistered] = createSignal<HTMLElement[]>([]);
  const [highlightedIndex, setHighlightedIndex] = createSignal(0);
  const isDisabled = options.isDisabled ?? defaultDisabled;

  const sort = (list: HTMLElement[]) =>
    [...list].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

  // Sorted on read: refs fire before nodes are inserted, so DOM order is only known later.
  // `version` is bumped after mount so readers (e.g. tabIndex getters) re-sort with real positions.
  const [version, setVersion] = createSignal(0);
  const elements = () => (version(), sort(registered()));

  const register = (el: HTMLElement) => {
    setRegistered((prev) => (prev.includes(el) ? prev : [...prev, el]));
    queueMicrotask(() => setVersion((v) => v + 1));
    if (getOwner()) onCleanup(() => setRegistered((prev) => prev.filter((e) => e !== el)));
  };

  const indexOf = (el: HTMLElement | undefined) => (el ? elements().indexOf(el) : -1);

  const move = (from: number, step: number): number => {
    const list = elements();
    const n = list.length;
    if (n === 0) return -1;
    let i = from;
    for (let tries = 0; tries < n; tries++) {
      i += step;
      if (i < 0 || i >= n) {
        if (!options.loop()) return from;
        i = (i + n) % n;
      }
      if (!isDisabled(list[i])) return i;
    }
    return from;
  };

  const first = () => move(-1, 1);
  const last = () => move(elements().length, -1);

  const onKeyDown = (event: KeyboardEvent) => {
    const list = elements();
    const current = list.indexOf(event.target as HTMLElement);
    if (current === -1) return;
    const orientation = options.orientation();
    const rtl = options.direction?.() === 'rtl';
    const horizontal = orientation === 'horizontal' || orientation === 'both';
    const vertical = orientation === 'vertical' || orientation === 'both';
    let next = -1;
    switch (event.key) {
      case 'ArrowRight':
        if (horizontal) next = move(current, rtl ? -1 : 1);
        break;
      case 'ArrowLeft':
        if (horizontal) next = move(current, rtl ? 1 : -1);
        break;
      case 'ArrowDown':
        if (vertical) next = move(current, 1);
        break;
      case 'ArrowUp':
        if (vertical) next = move(current, -1);
        break;
      case 'Home':
        if (options.homeEnd !== false) next = first();
        break;
      case 'End':
        if (options.homeEnd !== false) next = last();
        break;
      default:
        return;
    }
    if (next === -1) return;
    event.preventDefault();
    setHighlightedIndex(next);
    list[next].focus();
    options.onNavigate?.(next, list[next], event);
  };

  /** Props for an item: roving tabindex + highlight on focus. */
  const itemProps = (el: Accessor<HTMLElement | undefined>) => ({
    get tabIndex() {
      const i = indexOf(el());
      if (i === -1) return 0;
      // If the highlighted item is disabled/missing, fall back to the first enabled one.
      const list = elements();
      let h = highlightedIndex();
      if (!list[h] || isDisabled(list[h])) h = first();
      return i === h ? 0 : -1;
    },
    onFocus: () => {
      const i = indexOf(el());
      if (i !== -1) setHighlightedIndex(i);
    },
  });

  return { elements, register, highlightedIndex, setHighlightedIndex, onKeyDown, itemProps, indexOf };
}
