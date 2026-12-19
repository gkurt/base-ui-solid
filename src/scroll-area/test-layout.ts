// Test-only layout emulation for the scroll-area tests.
// Upstream runs most scroll-area tests in a real browser (`describe.skipIf(isJSDOM)`). jsdom has
// no layout, so this module derives element geometry from the inline styles the tests set, using
// the same rules the browser follows for these trees:
// - the root has its own pixel size;
// - the viewport fills the root (`100%`), and its scroll size is the extent of its children;
// - a scrollbar is absolutely positioned along one root edge, ending at the corner variable,
//   minus its margins; its cross size is its own width/height (0 when unset);
// - a thumb's main size is the thumb-size variable plus its padding, and its position follows
//   the scrollbar padding, its margin and its `translate3d` transform;
// - `display: none` and `content-visibility: hidden` ancestors hide the subtree.
// `scrollTop`/`scrollLeft` are clamped to the scrollable range as the browser does (RTL uses the
// negative `scrollLeft` range). Pointer capture is tracked per element, since jsdom has no active
// pointers to capture. `ResizeObserver` is replaced by a controllable mock that reports
// the initial observation asynchronously, like the real one.
import { afterEach, beforeEach, vi } from 'vitest';
import { flush } from 'test-utils';

type Axis = 'width' | 'height';

const VIEWPORT_CLASS = 'base-ui-disable-scrollbar';
const CONTENT_CLASS = 'base-ui-scroll-area-content';

function parsePx(value: string): number | null {
  const match = /^(-?[\d.]+)px$/.exec(value.trim());
  return match ? Number(match[1]) : null;
}

function isViewport(el: Element) {
  return el.classList.contains(VIEWPORT_CLASS);
}

function isScrollbar(el: Element) {
  return el.getAttribute('data-id')?.endsWith('-scrollbar') ?? false;
}

function isThumb(el: Element) {
  return el.parentElement != null && isScrollbar(el.parentElement);
}

function isRoot(el: Element) {
  return Array.from(el.children).some((child) => isViewport(child) || isScrollbar(child));
}

function computed(el: Element, prop: string) {
  return parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0;
}

function isLaidOut(el: Element) {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const style = (node as HTMLElement).style;
    if (style?.display === 'none' || style?.getPropertyValue('content-visibility') === 'hidden') {
      return false;
    }
  }
  return el.isConnected;
}

function isRtl(el: Element) {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const dir = (node as HTMLElement).style?.direction || node.getAttribute('dir');
    if (dir) {
      return dir === 'rtl';
    }
  }
  return false;
}

function specified(el: Element, axis: Axis): number | null {
  const value = (el as HTMLElement).style?.getPropertyValue(axis) ?? '';
  const px = parsePx(value);
  if (px != null) {
    return px;
  }
  const pct = /^([\d.]+)%$/.exec(value.trim());
  if (pct && el.parentElement) {
    return (box(el.parentElement, axis) * Number(pct[1])) / 100;
  }
  return null;
}

function rootOf(el: Element) {
  return el.parentElement;
}

function cornerVar(root: Element | null, axis: Axis) {
  return root
    ? (parsePx((root as HTMLElement).style.getPropertyValue(`--scroll-area-corner-${axis}`)) ?? 0)
    : 0;
}

function scrollbarVertical(el: Element) {
  return el.getAttribute('data-orientation') !== 'horizontal';
}

/** Border-box size. */
function box(el: Element, axis: Axis): number {
  if (!isLaidOut(el)) {
    return 0;
  }

  const own = specified(el, axis);

  if (isScrollbar(el)) {
    const vertical = scrollbarVertical(el);
    const mainAxis: Axis = vertical ? 'height' : 'width';
    if (axis !== mainAxis || own != null) {
      return own ?? 0;
    }
    const root = rootOf(el);
    const margins = vertical
      ? computed(el, 'margin-block-start') + computed(el, 'margin-block-end')
      : computed(el, 'margin-inline-start') + computed(el, 'margin-inline-end');
    const corner = cornerVar(root, vertical ? 'height' : 'width');
    return Math.max(0, (root ? box(root, axis) : 0) - corner - margins);
  }

  if (isThumb(el)) {
    const scrollbar = el.parentElement!;
    const vertical = scrollbarVertical(scrollbar);
    const mainAxis: Axis = vertical ? 'height' : 'width';
    if (axis !== mainAxis) {
      return own ?? box(scrollbar, axis);
    }
    const name = vertical ? '--scroll-area-thumb-height' : '--scroll-area-thumb-width';
    const size =
      parsePx((el as HTMLElement).style.getPropertyValue(name)) ??
      parsePx((scrollbar as HTMLElement).style.getPropertyValue(name)) ??
      0;
    const padding = vertical
      ? computed(el, 'padding-block-start') + computed(el, 'padding-block-end')
      : computed(el, 'padding-inline-start') + computed(el, 'padding-inline-end');
    return size + padding;
  }

  if (own != null) {
    return own;
  }

  if (isRoot(el)) {
    return 0;
  }

  if (isViewport(el)) {
    return el.parentElement ? box(el.parentElement, axis) : 0;
  }

  const children = Array.from(el.children);
  if (axis === 'height') {
    return children.reduce((sum, child) => sum + box(child, 'height'), 0);
  }

  // Block children fill the viewport's width; `<ScrollArea.Content>` (`min-width: fit-content`)
  // grows to its widest child, whose own fill is still the viewport's width.
  let parent = el.parentElement;
  if (parent?.classList.contains(CONTENT_CLASS)) {
    parent = parent.parentElement;
  }
  const fill = parent && isViewport(parent) ? box(parent, 'width') : 0;
  if (el.classList.contains(CONTENT_CLASS)) {
    return Math.max(fill, ...children.map((child) => box(child, 'width')));
  }
  return fill;
}

function scrollSize(el: Element, axis: Axis) {
  const children = Array.from(el.children);
  const extent =
    axis === 'height'
      ? children.reduce((sum, child) => sum + box(child, 'height'), 0)
      : Math.max(0, ...children.map((child) => box(child, 'width')));
  return Math.max(box(el, axis), extent);
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON() {},
  } as DOMRect;
}

/** Client rect, with the scroll-area root at the origin. */
function clientRect(el: Element): DOMRect {
  const width = box(el, 'width');
  const height = box(el, 'height');

  if (isScrollbar(el)) {
    const root = rootOf(el);
    const rootWidth = root ? box(root, 'width') : 0;
    const rootHeight = root ? box(root, 'height') : 0;
    const rtl = isRtl(el);
    if (scrollbarVertical(el)) {
      return rect(rtl ? 0 : rootWidth - width, computed(el, 'margin-block-start'), width, height);
    }
    const left = rtl
      ? cornerVar(root, 'width') + computed(el, 'margin-inline-end')
      : computed(el, 'margin-inline-start');
    return rect(left, rootHeight - height, width, height);
  }

  if (isThumb(el)) {
    const scrollbar = el.parentElement!;
    const track = clientRect(scrollbar);
    const match = /translate3d\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(
      (el as HTMLElement).style.transform,
    );
    const tx = match ? Number(match[1]) : 0;
    const ty = match ? Number(match[2]) : 0;
    if (scrollbarVertical(scrollbar)) {
      const top =
        track.top + computed(scrollbar, 'padding-block-start') + computed(el, 'margin-block-start');
      return rect(track.left, top + ty, width, height);
    }
    const inset =
      computed(scrollbar, 'padding-inline-start') + computed(el, 'margin-inline-start');
    const left = isRtl(el) ? track.right - inset - width : track.left + inset;
    return rect(left + tx, track.top, width, height);
  }

  return rect(0, 0, width, height);
}

const scrollPositions = new WeakMap<Element, { top: number; left: number }>();

function clampScroll(el: Element, prop: 'top' | 'left', value: number) {
  const max =
    prop === 'top'
      ? Math.max(0, scrollSize(el, 'height') - box(el, 'height'))
      : Math.max(0, scrollSize(el, 'width') - box(el, 'width'));
  if (prop === 'left' && isRtl(el)) {
    return Math.min(0, Math.max(-max, value));
  }
  return Math.min(max, Math.max(0, value));
}

export const resizeObservers = new Set<ResizeObserverMock>();

class ResizeObserverMock implements ResizeObserver {
  static reportInitial = true;

  constructor(public callback: ResizeObserverCallback) {}

  observe(target: Element) {
    resizeObservers.add(this);
    // Content skipped by `content-visibility: hidden` (or not rendered) isn't observed until shown.
    if (ResizeObserverMock.reportInitial && isLaidOut(target)) {
      queueMicrotask(() => {
        if (resizeObservers.has(this)) {
          this.callback([], this);
        }
      });
    }
  }

  unobserve() {}

  disconnect() {
    resizeObservers.delete(this);
  }

  takeRecords() {
    return [];
  }
}

/** Delivers a resize observation to every connected observer. */
export function notifyResize() {
  resizeObservers.forEach((observer) => observer.callback([], observer));
  flush();
}

/** Makes the `ResizeObserver` mock skip the initial observation, like upstream's mock. */
export function skipInitialResizeObservation() {
  ResizeObserverMock.reportInitial = false;
}

/** Runs pending microtasks (queued measurements) and flushes, until the tree settles. */
export async function settle() {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
    flush();
  }
}

const getterSpies = new Map<string, { mock: { contexts: unknown[] } }>();

/** The spy behind an emulated layout getter, e.g. to count the elements it was read from. */
export function layoutGetterSpy(key: 'clientHeight' | 'scrollHeight' | 'clientWidth' | 'scrollWidth') {
  return getterSpies.get(key)!;
}

function spyGetter(proto: object, key: string, get: (el: HTMLElement) => number) {
  const spy = vi.spyOn(proto as any, key as any, 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return get(this);
  } as any);
  getterSpies.set(key, spy as any);
}

/** Installs the layout emulation around every test in the calling file. */
export function useScrollAreaLayout() {
  beforeEach(() => {
    spyGetter(HTMLElement.prototype, 'offsetWidth', (el) => box(el, 'width'));
    spyGetter(HTMLElement.prototype, 'offsetHeight', (el) => box(el, 'height'));
    spyGetter(Element.prototype, 'clientWidth', (el) => box(el, 'width'));
    spyGetter(Element.prototype, 'clientHeight', (el) => box(el, 'height'));
    spyGetter(Element.prototype, 'scrollWidth', (el) => scrollSize(el, 'width'));
    spyGetter(Element.prototype, 'scrollHeight', (el) => scrollSize(el, 'height'));

    for (const [key, prop] of [
      ['scrollTop', 'top'],
      ['scrollLeft', 'left'],
    ] as const) {
      vi.spyOn(Element.prototype, key, 'get').mockImplementation(function (this: Element) {
        return scrollPositions.get(this)?.[prop] ?? 0;
      });
      vi.spyOn(Element.prototype, key, 'set').mockImplementation(function (
        this: Element,
        value: number,
      ) {
        const position = scrollPositions.get(this) ?? { top: 0, left: 0 };
        position[prop] = clampScroll(this, prop, Number(value));
        scrollPositions.set(this, position);
      });
    }

    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return clientRect(this);
    });

    // jsdom has no active pointers, so its pointer capture methods throw for synthetic ids.
    const captures = new WeakMap<Element, Set<number>>();
    vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(function (
      this: Element,
      pointerId: number,
    ) {
      const set = captures.get(this) ?? new Set();
      set.add(pointerId);
      captures.set(this, set);
    });
    vi.spyOn(Element.prototype, 'hasPointerCapture').mockImplementation(function (
      this: Element,
      pointerId: number,
    ) {
      return captures.get(this)?.has(pointerId) ?? false;
    });
    vi.spyOn(Element.prototype, 'releasePointerCapture').mockImplementation(function (
      this: Element,
      pointerId: number,
    ) {
      captures.get(this)?.delete(pointerId);
    });

    (Element.prototype as any).checkVisibility = function checkVisibility(this: Element) {
      return isLaidOut(this);
    };

    ResizeObserverMock.reportInitial = true;
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  afterEach(() => {
    resizeObservers.clear();
    delete (Element.prototype as any).checkVisibility;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}
