import { createContext, createEffect, onCleanup, Show, untrack, useContext, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createStrictContext, renderElement, signal, type BaseUIComponentProps, type Orientation } from '../utils';

const MIN_THUMB_SIZE = 16;
const SCROLL_TIMEOUT = 500;

export interface ScrollAreaRootState {
  scrolling: boolean;
  hasOverflowX: boolean;
  hasOverflowY: boolean;
  overflowXStart: boolean;
  overflowXEnd: boolean;
  overflowYStart: boolean;
  overflowYEnd: boolean;
  cornerHidden: boolean;
}

interface Metrics {
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  scrollLeft: number;
  scrollTop: number;
}

interface ScrollAreaContextValue {
  viewport: Accessor<HTMLElement | undefined>;
  setViewport(el: HTMLElement): void;
  metrics: Accessor<Metrics>;
  update(): void;
  scrollingX: Accessor<boolean>;
  scrollingY: Accessor<boolean>;
  onScroll(): void;
  hasOverflowX: Accessor<boolean>;
  hasOverflowY: Accessor<boolean>;
  scrollbarSizes: { x: Accessor<number>; y: Accessor<number>; setX(n: number): void; setY(n: number): void };
  state: ScrollAreaRootState;
}
const [ScrollAreaProvider, useScrollArea] = createStrictContext<ScrollAreaContextValue>('ScrollArea.Root');

const rootMapping = { cornerHidden: () => null };

let styleInjected = false;
function injectHideScrollbarStyle() {
  if (styleInjected || typeof document === 'undefined') return;
  styleInjected = true;
  const style = document.createElement('style');
  style.textContent =
    '[data-base-ui-scroll-area-viewport]{scrollbar-width:none}[data-base-ui-scroll-area-viewport]::-webkit-scrollbar{display:none}';
  document.head.appendChild(style);
}

export interface ScrollAreaRootProps extends BaseUIComponentProps<'div', ScrollAreaRootState> {
  /** Threshold in px before `data-overflow-*-start/end` are set. */
  overflowEdgeThreshold?: number;
}

/** Groups all parts of the scroll area. Renders a `<div>`. */
function ScrollAreaRoot(props: ScrollAreaRootProps) {
  injectHideScrollbarStyle();
  const [viewport, setViewport] = signal<HTMLElement>();
  const [metrics, setMetrics] = signal<Metrics>({
    clientWidth: 0,
    clientHeight: 0,
    scrollWidth: 0,
    scrollHeight: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });
  const [scrollingX, setScrollingX] = signal(false);
  const [scrollingY, setScrollingY] = signal(false);
  const [sizeX, setSizeX] = signal(0);
  const [sizeY, setSizeY] = signal(0);
  let last = { left: 0, top: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  // Measurement, called from effects, observers and scroll events: an explicit untracked read.
  const update = () => {
    const v = untrack(viewport);
    if (!v) return;
    setMetrics({
      clientWidth: v.clientWidth,
      clientHeight: v.clientHeight,
      scrollWidth: v.scrollWidth,
      scrollHeight: v.scrollHeight,
      scrollLeft: v.scrollLeft,
      scrollTop: v.scrollTop,
    });
  };

  const onScroll = () => {
    const v = viewport();
    if (!v) return;
    if (v.scrollLeft !== last.left) setScrollingX(true);
    if (v.scrollTop !== last.top) setScrollingY(true);
    last = { left: v.scrollLeft, top: v.scrollTop };
    update();
    clearTimeout(timer);
    timer = setTimeout(() => {
      setScrollingX(false);
      setScrollingY(false);
    }, SCROLL_TIMEOUT);
  };

  const hasOverflowX = () => metrics().scrollWidth > metrics().clientWidth;
  const hasOverflowY = () => metrics().scrollHeight > metrics().clientHeight;
  const threshold = () => props.overflowEdgeThreshold ?? 0;

  const state: ScrollAreaRootState = {
    get scrolling() {
      return scrollingX() || scrollingY();
    },
    get hasOverflowX() {
      return hasOverflowX();
    },
    get hasOverflowY() {
      return hasOverflowY();
    },
    get overflowXStart() {
      return hasOverflowX() && metrics().scrollLeft > threshold();
    },
    get overflowXEnd() {
      const m = metrics();
      return hasOverflowX() && m.scrollWidth - m.clientWidth - m.scrollLeft > threshold();
    },
    get overflowYStart() {
      return hasOverflowY() && metrics().scrollTop > threshold();
    },
    get overflowYEnd() {
      const m = metrics();
      return hasOverflowY() && m.scrollHeight - m.clientHeight - m.scrollTop > threshold();
    },
    get cornerHidden() {
      return !(hasOverflowX() && hasOverflowY());
    },
  };

  const ctx: ScrollAreaContextValue = {
    viewport,
    setViewport,
    metrics,
    update,
    scrollingX,
    scrollingY,
    onScroll,
    hasOverflowX,
    hasOverflowY,
    scrollbarSizes: { x: sizeX, y: sizeY, setX: setSizeX, setY: setSizeY },
    state,
  };

  return (
    <ScrollAreaProvider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: rootMapping,
        omit: ['overflowEdgeThreshold'],
        internal: {
          get style(): JSX.CSSProperties {
            return {
              position: 'relative',
              '--scroll-area-corner-width': `${sizeY()}px`,
              '--scroll-area-corner-height': `${sizeX()}px`,
            };
          },
        },
      })}
    </ScrollAreaProvider>
  );
}

/** The actual scrollable container. Renders a `<div>`. */
function ScrollAreaViewport(props: BaseUIComponentProps<'div', ScrollAreaRootState>) {
  const ctx = useScrollArea();
  createEffect(ctx.viewport, (v) => {
    if (!v) return;
    ctx.update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => ctx.update());
    ro.observe(v);
    for (const child of v.children) ro.observe(child);
    return () => ro.disconnect();
  });
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    stateAttributesMapping: rootMapping,
    ref: ctx.setViewport,
    internal: {
      'data-base-ui-scroll-area-viewport': '',
      get tabindex() {
        return ctx.hasOverflowX() || ctx.hasOverflowY() ? 0 : undefined;
      },
      get style(): JSX.CSSProperties {
        const m = ctx.metrics();
        const maxX = Math.max(0, m.scrollWidth - m.clientWidth);
        const maxY = Math.max(0, m.scrollHeight - m.clientHeight);
        return {
          overflow: 'scroll',
          '--scroll-area-overflow-x-start': `${m.scrollLeft}px`,
          '--scroll-area-overflow-x-end': `${maxX - m.scrollLeft}px`,
          '--scroll-area-overflow-y-start': `${m.scrollTop}px`,
          '--scroll-area-overflow-y-end': `${maxY - m.scrollTop}px`,
        };
      },
      onScroll: ctx.onScroll,
    },
  });
}

/** A container for the content of the scroll area. Renders a `<div>`. */
function ScrollAreaContent(props: BaseUIComponentProps<'div', ScrollAreaRootState>) {
  const ctx = useScrollArea();
  const [el, setEl] = signal<HTMLElement>();
  createEffect(el, (node) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => ctx.update());
    ro.observe(node);
    return () => ro.disconnect();
  });
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    stateAttributesMapping: rootMapping,
    ref: setEl,
    internal: { style: { 'min-width': 'fit-content' } },
  });
}

export interface ScrollAreaScrollbarState extends ScrollAreaRootState {
  orientation: Orientation;
  hovering: boolean;
}

interface ScrollbarContextValue {
  orientation: Orientation;
  thumbSize: Accessor<number>;
  thumbOffset: Accessor<number>;
  scrollbar: Accessor<HTMLElement | undefined>;
  state: ScrollAreaScrollbarState;
}
const ScrollbarContext = createContext<ScrollbarContextValue | null>(null);

export interface ScrollAreaScrollbarProps extends BaseUIComponentProps<'div', ScrollAreaScrollbarState> {
  orientation?: Orientation;
  /** Keep the scrollbar mounted when the content doesn't overflow. */
  keepMounted?: boolean;
}

/** A vertical or horizontal scrollbar. Renders a `<div>`. */
function ScrollAreaScrollbar(props: ScrollAreaScrollbarProps) {
  const ctx = useScrollArea();
  // Orientation is fixed per scrollbar instance.
  const orientation: Orientation = untrack(() => props.orientation) ?? 'vertical';
  const vertical = orientation === 'vertical';
  const [el, setEl] = signal<HTMLElement>();
  const [trackSize, setTrackSize] = signal(0);
  const [hovering, setHovering] = signal(false);

  createEffect(el, (node) => {
    if (!node) return;
    const measure = () => {
      setTrackSize(vertical ? node.clientHeight : node.clientWidth);
      (vertical ? ctx.scrollbarSizes.setY : ctx.scrollbarSizes.setX)(vertical ? node.offsetWidth : node.offsetHeight);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
    ro?.observe(node);
    return () => {
      ro?.disconnect();
      (vertical ? ctx.scrollbarSizes.setY : ctx.scrollbarSizes.setX)(0);
    };
  });

  const thumbSize = () => {
    const m = ctx.metrics();
    const client = vertical ? m.clientHeight : m.clientWidth;
    const scroll = vertical ? m.scrollHeight : m.scrollWidth;
    if (!scroll || !trackSize()) return 0;
    return Math.max(MIN_THUMB_SIZE, (client / scroll) * trackSize());
  };
  const thumbOffset = () => {
    const m = ctx.metrics();
    const max = vertical ? m.scrollHeight - m.clientHeight : m.scrollWidth - m.clientWidth;
    const pos = vertical ? m.scrollTop : m.scrollLeft;
    if (max <= 0) return 0;
    return (pos / max) * (trackSize() - thumbSize());
  };

  const hasOverflow = () => (vertical ? ctx.hasOverflowY() : ctx.hasOverflowX());
  const state: ScrollAreaScrollbarState = Object.defineProperties({} as ScrollAreaScrollbarState, {
    ...Object.getOwnPropertyDescriptors(ctx.state),
    scrolling: { enumerable: true, get: () => (vertical ? ctx.scrollingY() : ctx.scrollingX()) },
    orientation: { enumerable: true, value: orientation },
    hovering: { enumerable: true, get: () => hovering() },
  });

  return (
    <Show when={hasOverflow() || props.keepMounted}>
      <ScrollbarContext value={{ orientation, thumbSize, thumbOffset, scrollbar: el, state }}>
        {renderElement({
          tag: 'div',
          props,
          state,
          stateAttributesMapping: rootMapping,
          omit: ['orientation', 'keepMounted'],
          ref: setEl,
          internal: {
            get style(): JSX.CSSProperties {
              const base: JSX.CSSProperties = { position: 'absolute', 'touch-action': 'none', 'user-select': 'none' };
              const pos: JSX.CSSProperties = vertical
                ? { top: '0', bottom: 'var(--scroll-area-corner-height)', 'inset-inline-end': '0' }
                : { left: '0', right: 'var(--scroll-area-corner-width)', bottom: '0' };
              return {
                ...base,
                ...pos,
                [vertical ? '--scroll-area-thumb-height' : '--scroll-area-thumb-width']: `${thumbSize()}px`,
              };
            },
            onPointerEnter: () => setHovering(true),
            onPointerLeave: () => setHovering(false),
            onPointerDown(event: PointerEvent) {
              // Clicking the track (not the thumb) jumps the viewport to that position.
              const node = el();
              const viewport = ctx.viewport();
              if (!node || !viewport || (event.target as HTMLElement).closest('[data-base-ui-scroll-area-thumb]')) return;
              const rect = node.getBoundingClientRect();
              const pointer = vertical ? event.clientY - rect.top : event.clientX - rect.left;
              const ratio = (pointer - thumbSize() / 2) / Math.max(1, trackSize() - thumbSize());
              const m = ctx.metrics();
              const max = vertical ? m.scrollHeight - m.clientHeight : m.scrollWidth - m.clientWidth;
              const target = Math.min(max, Math.max(0, ratio * max));
              if (vertical) viewport.scrollTop = target;
              else viewport.scrollLeft = target;
              ctx.onScroll();
            },
          },
        })}
      </ScrollbarContext>
    </Show>
  );
}

/** The draggable part of the scrollbar. Renders a `<div>`. */
function ScrollAreaThumb(props: BaseUIComponentProps<'div', ScrollAreaScrollbarState>) {
  const ctx = useScrollArea();
  const bar = useContext(ScrollbarContext);
  if (!bar) throw new Error('Base UI Solid: <ScrollArea.Thumb> must be inside <ScrollArea.Scrollbar>.');
  const vertical = bar.orientation === 'vertical';
  let drag: { start: number; scrollStart: number } | undefined;

  return renderElement({
    tag: 'div',
    props,
    state: bar.state,
    stateAttributesMapping: rootMapping,
    internal: {
      'data-base-ui-scroll-area-thumb': '',
      get style(): JSX.CSSProperties {
        const size = `${bar.thumbSize()}px`;
        return vertical
          ? { height: size, transform: `translate3d(0, ${bar.thumbOffset()}px, 0)` }
          : { width: size, transform: `translate3d(${bar.thumbOffset()}px, 0, 0)` };
      },
      onPointerDown(event: PointerEvent) {
        const viewport = ctx.viewport();
        if (!viewport) return;
        event.preventDefault();
        (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
        drag = {
          start: vertical ? event.clientY : event.clientX,
          scrollStart: vertical ? viewport.scrollTop : viewport.scrollLeft,
        };
      },
      onPointerMove(event: PointerEvent) {
        const viewport = ctx.viewport();
        const track = bar.scrollbar();
        if (!drag || !viewport || !track) return;
        const m = ctx.metrics();
        const max = vertical ? m.scrollHeight - m.clientHeight : m.scrollWidth - m.clientWidth;
        const trackLen = (vertical ? track.clientHeight : track.clientWidth) - bar.thumbSize();
        const delta = (vertical ? event.clientY : event.clientX) - drag.start;
        const next = drag.scrollStart + (trackLen > 0 ? (delta / trackLen) * max : 0);
        if (vertical) viewport.scrollTop = next;
        else viewport.scrollLeft = next;
        ctx.onScroll();
      },
      onPointerUp(event: PointerEvent) {
        drag = undefined;
        (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
      },
    },
  });
}

/** A small rectangle where the two scrollbars meet. Renders a `<div>`. */
function ScrollAreaCorner(props: BaseUIComponentProps<'div', ScrollAreaRootState>) {
  const ctx = useScrollArea();
  return (
    <Show when={!ctx.state.cornerHidden}>
      {renderElement({
        tag: 'div',
        props,
        state: ctx.state,
        stateAttributesMapping: rootMapping,
        internal: {
          get style(): JSX.CSSProperties {
            return {
              position: 'absolute',
              bottom: '0',
              'inset-inline-end': '0',
              width: `${ctx.scrollbarSizes.y()}px`,
              height: `${ctx.scrollbarSizes.x()}px`,
            };
          },
        },
      })}
    </Show>
  );
}

export const ScrollArea = {
  Root: ScrollAreaRoot,
  Viewport: ScrollAreaViewport,
  Content: ScrollAreaContent,
  Scrollbar: ScrollAreaScrollbar,
  Thumb: ScrollAreaThumb,
  Corner: ScrollAreaCorner,
};
