// Port of packages/react/src/scroll-area/root/ScrollAreaRoot.tsx
// Solid:
// - State lives in owned-write signals (written from effects, observers and handlers); the
//   context value and the state are objects with getters.
// - Handlers receive native events; they read state untracked, as they run inside effects'
//   apply phases too.
// - The element renders inside the provider so the children resolve the context.
import { createMemo, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useTimeout } from '../../base-utils/useTimeout';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { ScrollAreaRootContext } from './ScrollAreaRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { SCROLL_TIMEOUT } from '../constants';
import { getOffset } from '../utils/getOffset';
import { styleDisableScrollbar } from '../../utils/styles';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { scrollAreaStateAttributesMapping } from './stateAttributes';
import { useCSPContext } from '../../internals/csp-context/CSPContext';
import * as ScrollAreaRootCssVars from './ScrollAreaRootCssVars';

const DEFAULT_COORDS = { x: 0, y: 0 };
const DEFAULT_SIZE = { width: 0, height: 0 };
const DEFAULT_OVERFLOW_EDGES = { xStart: false, xEnd: false, yStart: false, yEnd: false };
const DEFAULT_HIDDEN_STATE = { x: true, y: true, corner: true };

export type HiddenState = typeof DEFAULT_HIDDEN_STATE;
export type OverflowEdges = typeof DEFAULT_OVERFLOW_EDGES;
export type Size = typeof DEFAULT_SIZE;
export type Coords = typeof DEFAULT_COORDS;

/**
 * Groups all parts of the scroll area.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Scroll Area](https://base-ui.com/react/components/scroll-area)
 */
export function ScrollAreaRoot(componentProps: ScrollAreaRoot.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'overflowEdgeThreshold', 'style');

  const overflowEdgeThreshold = createMemo(
    () => normalizeOverflowEdgeThreshold(componentProps.overflowEdgeThreshold),
    {
      equals: (a, b) =>
        a.xStart === b.xStart && a.xEnd === b.xEnd && a.yStart === b.yStart && a.yEnd === b.yEnd,
    },
  );

  const rootId = useBaseUiId();

  const scrollYTimeout = useTimeout();
  const scrollXTimeout = useTimeout();

  const csp = useCSPContext();

  const [hovering, setHovering] = signal(false);
  const [scrollingX, setScrollingX] = signal(false);
  const [scrollingY, setScrollingY] = signal(false);
  const [touchModality, setTouchModality] = signal(false);
  const [hasMeasuredScrollbar, setHasMeasuredScrollbar] = signal(false);
  const [cornerSize, setCornerSize] = signal<Size>(DEFAULT_SIZE);
  const [thumbSize, setThumbSize] = signal<Size>(DEFAULT_SIZE);
  const [overflowEdges, setOverflowEdges] = signal(DEFAULT_OVERFLOW_EDGES);
  const [hiddenState, setHiddenState] = signal(DEFAULT_HIDDEN_STATE);

  const rootRef = { current: null as HTMLDivElement | null };
  const viewportRef = { current: null as HTMLDivElement | null };
  const scrollbarYRef = { current: null as HTMLDivElement | null };
  const scrollbarXRef = { current: null as HTMLDivElement | null };
  const thumbYRef = { current: null as HTMLDivElement | null };
  const thumbXRef = { current: null as HTMLDivElement | null };
  const cornerRef = { current: null as HTMLDivElement | null };

  const activePointerIdRef = { current: null as number | null };
  // The drag's axis, with its pointer coordinate and scroll offset at the press.
  const draggingVerticalRef = { current: true };
  const startPointerRef = { current: 0 };
  const startScrollRef = { current: 0 };
  const scrollPositionRef = { current: DEFAULT_COORDS };
  const savedSnapTypeRef = { current: null as string | null };

  function startScrolling(vertical: boolean) {
    const setScrolling = vertical ? setScrollingY : setScrollingX;
    const timeout = vertical ? scrollYTimeout : scrollXTimeout;

    setScrolling(true);
    timeout.start(SCROLL_TIMEOUT, () => {
      setScrolling(false);
    });
  }

  function getDraggedThumb() {
    return (draggingVerticalRef.current ? thumbYRef : thumbXRef).current;
  }

  const handleScroll = (viewportEl: HTMLElement) => {
    const { x, y } = scrollPositionRef.current;
    const { scrollLeft, scrollTop } = viewportEl;

    scrollPositionRef.current = { x: scrollLeft, y: scrollTop };

    if (scrollTop !== y) {
      startScrolling(true);
    }

    if (scrollLeft !== x) {
      startScrolling(false);
    }
  };

  // CSS scroll snap forces every programmatic scroll to land on a snap
  // point, making thumb dragging jump between snap points. Native
  // scrollbars suppress snapping while dragging, so disable it until the
  // pointer is released; restoring the value re-snaps the viewport. The
  // save is guarded so a second pointer during an active drag can't
  // clobber the saved value with `none`.
  function disableViewportSnap() {
    const viewportEl = viewportRef.current;
    if (viewportEl && savedSnapTypeRef.current === null) {
      savedSnapTypeRef.current = viewportEl.style.scrollSnapType;
      viewportEl.style.scrollSnapType = 'none';
    }
  }

  const handlePointerDown = (event: PointerEvent, vertical: boolean, rtl: boolean) => {
    if (event.button !== 0) {
      return;
    }

    // A live drag holds capture for the active pointer — ignore other pointers.
    // No capture means the release went missing entirely (silent capture drop
    // with an id that never reappears, e.g. a lost touch contact), so let the
    // new pointer take over the latch instead of leaving dragging dead.
    if (
      activePointerIdRef.current !== null &&
      getDraggedThumb()?.hasPointerCapture(activePointerIdRef.current)
    ) {
      return;
    }

    const viewportEl = viewportRef.current;
    const thumbEl = vertical ? thumbYRef.current : thumbXRef.current;
    const scrollbarEl = vertical ? scrollbarYRef.current : scrollbarXRef.current;
    if (!viewportEl || !thumbEl || !scrollbarEl) {
      return;
    }

    // Presses on the thumb drag from where they landed; presses on the track
    // first jump the thumb under the pointer. Test the real (composed-path)
    // target, as the press may come from inside a shadow root.
    const target = getTarget(event) as Element | null;

    if (contains(thumbEl, target)) {
      disableViewportSnap();
    } else {
      const axis = vertical ? 'y' : 'x';
      const thumbOffset = getOffset(thumbEl, 'margin', axis);
      const scrollbarOffset = getOffset(scrollbarEl, 'padding', axis);
      const thumbSizePx = vertical ? thumbEl.offsetHeight : thumbEl.offsetWidth;
      const trackSize = vertical ? scrollbarEl.offsetHeight : scrollbarEl.offsetWidth;

      const maxThumbOffset = trackSize - thumbSizePx - scrollbarOffset - thumbOffset;
      // A short or heavily padded track can drive `maxThumbOffset` to zero or
      // negative once the thumb hits its `MIN_THUMB_SIZE` floor. Dividing by it
      // would yield a non-finite (`Infinity`/`NaN`) or inverted scroll position.
      if (maxThumbOffset <= 0) {
        return;
      }

      // Disable snapping before the jump-to-click assignment, or the
      // assigned position quantizes to the nearest snap point and the thumb
      // stays offset from the pointer for the whole drag.
      disableViewportSnap();

      const trackRect = scrollbarEl.getBoundingClientRect();
      const clickPosition = vertical
        ? event.clientY - trackRect.top - thumbSizePx / 2 - scrollbarOffset + thumbOffset / 2
        : event.clientX - trackRect.left - thumbSizePx / 2 - scrollbarOffset + thumbOffset / 2;

      const scrollableSize = vertical ? viewportEl.scrollHeight : viewportEl.scrollWidth;
      const viewportSize = vertical ? viewportEl.clientHeight : viewportEl.clientWidth;

      const scrollRatio = clickPosition / maxThumbOffset;
      const maxScrollDistance = scrollableSize - viewportSize;

      if (vertical) {
        viewportEl.scrollTop = scrollRatio * maxScrollDistance;
      } else if (rtl) {
        viewportEl.scrollLeft = -(1 - scrollRatio) * maxScrollDistance;
      } else {
        viewportEl.scrollLeft = scrollRatio * maxScrollDistance;
      }

      handleScroll(viewportEl);
    }

    activePointerIdRef.current = event.pointerId;
    draggingVerticalRef.current = vertical;
    startPointerRef.current = vertical ? event.clientY : event.clientX;
    startScrollRef.current = vertical ? viewportEl.scrollTop : viewportEl.scrollLeft;

    getDraggedThumb()?.setPointerCapture(event.pointerId);
  };

  const handlePointerUp = (event: PointerEvent) => {
    if (event.pointerId !== activePointerIdRef.current) {
      return;
    }

    activePointerIdRef.current = null;
    // Clear the drag's scrolling state immediately rather than waiting for the
    // `SCROLL_TIMEOUT` timer armed by the last drag move, so every release path
    // (real, `pointercancel`, or the missed-release fallback) behaves the same.
    (draggingVerticalRef.current ? setScrollingY : setScrollingX)(false);

    if (savedSnapTypeRef.current !== null) {
      if (viewportRef.current) {
        viewportRef.current.style.scrollSnapType = savedSnapTypeRef.current;
      }
      savedSnapTypeRef.current = null;
    }

    const thumb = getDraggedThumb();
    // `pointercancel` releases capture implicitly, so guard against releasing a
    // capture we no longer hold (which would throw).
    if (thumb?.hasPointerCapture(event.pointerId)) {
      thumb.releasePointerCapture(event.pointerId);
    }
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (event.pointerId !== activePointerIdRef.current) {
      return;
    }

    // The release can go missing entirely (e.g. the browser drops pointer
    // capture while the scrollbar is hidden mid-drag), leaving the drag
    // latched so a buttonless hover over the thumb scrolls the viewport.
    // Treat a move without the primary button held (`buttons` bit 1 unset)
    // as the missed release.
    if (event.buttons % 2 === 0) {
      handlePointerUp(event);
      return;
    }

    const vertical = draggingVerticalRef.current;
    const viewportEl = viewportRef.current;
    const thumbEl = getDraggedThumb();
    const scrollbarEl = (vertical ? scrollbarYRef : scrollbarXRef).current;
    if (!viewportEl || !thumbEl || !scrollbarEl) {
      return;
    }

    const axis = vertical ? 'y' : 'x';
    const scrollbarOffset = getOffset(scrollbarEl, 'padding', axis);
    const thumbOffset = getOffset(thumbEl, 'margin', axis);
    const thumbSizePx = vertical ? thumbEl.offsetHeight : thumbEl.offsetWidth;
    const trackSize = vertical ? scrollbarEl.offsetHeight : scrollbarEl.offsetWidth;
    const maxThumbOffset = trackSize - thumbSizePx - scrollbarOffset - thumbOffset;
    // A short or heavily padded track can drive `maxThumbOffset` to zero or
    // negative once the thumb hits its `MIN_THUMB_SIZE` floor. Dividing by it
    // would yield a non-finite (`Infinity`/`NaN`) or inverted scroll position.
    const delta = (vertical ? event.clientY : event.clientX) - startPointerRef.current;
    const scrollRatio = maxThumbOffset <= 0 ? 0 : delta / maxThumbOffset;

    const scrollableSize = vertical ? viewportEl.scrollHeight : viewportEl.scrollWidth;
    const viewportSize = vertical ? viewportEl.clientHeight : viewportEl.clientWidth;
    const nextScroll = startScrollRef.current + scrollRatio * (scrollableSize - viewportSize);

    if (vertical) {
      viewportEl.scrollTop = nextScroll;
    } else {
      viewportEl.scrollLeft = nextScroll;
    }
    event.preventDefault();

    startScrolling(vertical);
  };

  function handleTouchModalityChange(event: PointerEvent) {
    setTouchModality(event.pointerType === 'touch');
  }

  function handlePointerEnterOrMove(event: PointerEvent) {
    handleTouchModalityChange(event);

    if (event.pointerType !== 'touch') {
      const isTargetRootChild = contains(rootRef.current, event.target as Element);
      setHovering(isTargetRootChild);
    }
  }

  const state: ScrollAreaRootState = {
    get scrolling() {
      return scrollingX() || scrollingY();
    },
    get hasOverflowX() {
      return !hiddenState().x;
    },
    get hasOverflowY() {
      return !hiddenState().y;
    },
    get overflowXStart() {
      return overflowEdges().xStart;
    },
    get overflowXEnd() {
      return overflowEdges().xEnd;
    },
    get overflowYStart() {
      return overflowEdges().yStart;
    },
    get overflowYEnd() {
      return overflowEdges().yEnd;
    },
    get cornerHidden() {
      return hiddenState().corner;
    },
  };

  const props: HTMLProps = {
    role: 'presentation',
    onPointerEnter: handlePointerEnterOrMove,
    onPointerMove: handlePointerEnterOrMove,
    onPointerDown: handleTouchModalityChange,
    onPointerLeave() {
      setHovering(false);
    },
    get style(): JSX.CSSProperties {
      return {
        position: 'relative',
        [ScrollAreaRootCssVars.scrollAreaCornerHeight as string]: `${cornerSize().height}px`,
        [ScrollAreaRootCssVars.scrollAreaCornerWidth as string]: `${cornerSize().width}px`,
      };
    },
  } as HTMLProps;

  const contextValue: ScrollAreaRootContext = {
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleScroll,
    get cornerSize() {
      return cornerSize();
    },
    setCornerSize,
    get thumbSize() {
      return thumbSize();
    },
    setThumbSize,
    get hasMeasuredScrollbar() {
      return hasMeasuredScrollbar();
    },
    setHasMeasuredScrollbar,
    get touchModality() {
      return touchModality();
    },
    cornerRef,
    get scrollingX() {
      return scrollingX();
    },
    get scrollingY() {
      return scrollingY();
    },
    get hovering() {
      return hovering();
    },
    setHovering,
    viewportRef,
    scrollbarYRef,
    scrollbarXRef,
    thumbYRef,
    thumbXRef,
    get rootId() {
      return rootId();
    },
    get hiddenState() {
      return hiddenState();
    },
    setHiddenState,
    setOverflowEdges,
    viewportState: state,
    get overflowEdgeThreshold() {
      return overflowEdgeThreshold();
    },
  };

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    untrack(() => {
      return useRenderElement('div', componentProps, {
        state,
        ref: rootRef,
        props: [props, elementProps],
        stateAttributesMapping: scrollAreaStateAttributesMapping,
      });
    });

  return (
    <ScrollAreaRootContext value={contextValue}>
      {!csp.disableStyleElements && styleDisableScrollbar.getElement(csp.nonce)}
      {renderElement()}
    </ScrollAreaRootContext>
  );
}

export interface ScrollAreaRootState {
  /**
   * Whether the scroll area is being scrolled.
   */
  scrolling: boolean;
  /**
   * Whether horizontal overflow is present.
   */
  hasOverflowX: boolean;
  /**
   * Whether vertical overflow is present.
   */
  hasOverflowY: boolean;
  /**
   * Whether there is overflow on the inline start side for the horizontal axis.
   */
  overflowXStart: boolean;
  /**
   * Whether there is overflow on the inline end side for the horizontal axis.
   */
  overflowXEnd: boolean;
  /**
   * Whether there is overflow on the block start side.
   */
  overflowYStart: boolean;
  /**
   * Whether there is overflow on the block end side.
   */
  overflowYEnd: boolean;
  /**
   * Whether the scrollbar corner is hidden.
   */
  cornerHidden: boolean;
}

export interface ScrollAreaRootProps extends BaseUIComponentProps<'div', ScrollAreaRootState> {
  /**
   * The threshold in pixels that must be passed before the overflow edge attributes are applied.
   * Accepts a single number for all edges or an object to configure them individually.
   * @default 0
   */
  overflowEdgeThreshold?:
    | number
    | Partial<{
        xStart: number;
        xEnd: number;
        yStart: number;
        yEnd: number;
      }>
    | undefined;
}

export namespace ScrollAreaRoot {
  export type State = ScrollAreaRootState;
  export type Props = ScrollAreaRootProps;
}

function normalizeOverflowEdgeThreshold(
  threshold: ScrollAreaRoot.Props['overflowEdgeThreshold'] | undefined,
) {
  const thresholds =
    typeof threshold === 'number'
      ? { xStart: threshold, xEnd: threshold, yStart: threshold, yEnd: threshold }
      : threshold;

  return {
    xStart: Math.max(0, thresholds?.xStart || 0),
    xEnd: Math.max(0, thresholds?.xEnd || 0),
    yStart: Math.max(0, thresholds?.yStart || 0),
    yEnd: Math.max(0, thresholds?.yEnd || 0),
  };
}
