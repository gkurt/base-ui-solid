import { createSignal, onSettled, type Accessor } from 'solid-js';
import { createElementRef, signal } from './signal';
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
  /**
   * Derives the highlighted index (e.g. the selected tab). Keyboard focus can still move the
   * highlight; it re-derives whenever this source changes. Return -1 to keep the current one.
   */
  highlight?: (elements: HTMLElement[]) => number;
}

const defaultDisabled = (el: HTMLElement) =>
  el.hasAttribute('data-disabled') || el.getAttribute('aria-disabled') === 'true' || (el as HTMLButtonElement).disabled === true;

/**
 * Roving-tabindex list (port of Base UI's CompositeRoot/CompositeItem essentials).
 * Items register their element; order follows the DOM.
 */
export function createComposite(options: CompositeOptions) {
  const [registered, setRegistered] = signal<HTMLElement[]>([]);

  const isDisabled = options.isDisabled ?? defaultDisabled;

  const sort = (list: HTMLElement[]) =>
    [...list].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

  // Sorted on read: refs fire before nodes are inserted, so DOM order is only known later.
  // `version` is bumped after mount so readers (e.g. tabindex getters) re-sort with real positions.
  const [version, setVersion] = signal(0);
  // Items usually register from a ref, where Solid 2.0 forbids onCleanup. Instead, an item that
  // has been attached and is later detached is dropped on read.
  const seenConnected = new WeakSet<HTMLElement>();
  const elements = () => {
    version();
    return sort(
      registered().filter((el) => {
        if (el.isConnected) {
          seenConnected.add(el);
          return true;
        }
        return !seenConnected.has(el);
      }),
    );
  };

  /**
   * Registers an element; returns an unregister function. Prefer `item()` in components:
   * calling this from a ref writes the registry inside the element's own spread effect, which
   * reads it back (tabindex), and Solid 2.0 flags that as EFFECT_WRITES_OWN_SOURCE.
   */
  const register = (el: HTMLElement) => {
    setRegistered((prev) => (prev.includes(el) ? prev : [...prev, el]));
    return () => {
      setRegistered((prev) => prev.filter((e) => e !== el));
      setVersion((v) => v + 1);
    };
  };

  // Writable derived signal (Solid 2.0): follows `options.highlight` without an effect relay.
  const [highlightedIndex, setHighlightedIndex] = createSignal<number>(
    (prev) => {
      if (!options.highlight) return prev ?? 0;
      const i = options.highlight(elements());
      return i === -1 ? (prev ?? 0) : i;
    },
    { ownedWrite: true },
  );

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
    get tabindex() {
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

  /**
   * Item helper for component bodies: pass `ref` to the element, read `el()`. The element is
   * published and registered in `onSettled` (after mount, outside any render effect), and
   * unregistered when the item's owner is disposed.
   */
  const item = () => {
    const { ref, el, node } = createElementRef<HTMLElement>();
    onSettled(() => {
      const n = node();
      return n ? register(n) : undefined;
    });
    return { ref, el };
  };

  return { item, elements, register, highlightedIndex, setHighlightedIndex, onKeyDown, itemProps, indexOf };
}
