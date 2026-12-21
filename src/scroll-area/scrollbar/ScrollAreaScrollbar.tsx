// Port of packages/react/src/scroll-area/scrollbar/ScrollAreaScrollbar.tsx
// Solid:
// - `orientation` is read once: it picks the root ref the element attaches to, and refs attach
//   once.
// - Upstream returns `null` while hidden; here the element renders inside `<Show>`, and the
//   element ref is released when `<Show>` removes it (Solid never calls refs with `null`).
// - The wheel effect reads the scrollbar element after mount, from a two-phase `createEffect`.
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useScrollAreaRootContext } from '../root/ScrollAreaRootContext';
import { ScrollAreaScrollbarContext } from './ScrollAreaScrollbarContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { scrollAreaStateAttributesMapping } from '../root/stateAttributes';
import type { ScrollAreaRootState } from '../root/ScrollAreaRoot';
import * as ScrollAreaRootCssVars from '../root/ScrollAreaRootCssVars';
import * as ScrollAreaScrollbarCssVars from './ScrollAreaScrollbarCssVars';

/**
 * A vertical or horizontal scrollbar for the scroll area.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Scroll Area](https://base-ui.com/react/components/scroll-area)
 */
export function ScrollAreaScrollbar(componentProps: ScrollAreaScrollbar.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'orientation', 'keepMounted', 'style');
  // Solid: read once (see the header).
  const orientation = untrack(() => componentProps.orientation ?? 'vertical');
  const keepMounted = () => componentProps.keepMounted ?? false;

  const rootContext = useScrollAreaRootContext();
  const {
    scrollbarYRef,
    scrollbarXRef,
    viewportRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleScroll,
    viewportState,
  } = rootContext;

  const vertical = orientation === 'vertical';

  const state: ScrollAreaScrollbarState = {
    get scrolling() {
      return vertical ? rootContext.scrollingY : rootContext.scrollingX;
    },
    get hasOverflowX() {
      return viewportState.hasOverflowX;
    },
    get hasOverflowY() {
      return viewportState.hasOverflowY;
    },
    get overflowXStart() {
      return viewportState.overflowXStart;
    },
    get overflowXEnd() {
      return viewportState.overflowXEnd;
    },
    get overflowYStart() {
      return viewportState.overflowYStart;
    },
    get overflowYEnd() {
      return viewportState.overflowYEnd;
    },
    get cornerHidden() {
      return viewportState.cornerHidden;
    },
    get hovering() {
      return rootContext.hovering;
    },
    orientation,
  };

  const direction = useDirection();
  const hideTrackUntilMeasured = () => !rootContext.hasMeasuredScrollbar && !keepMounted();
  const isHidden = () => (vertical ? rootContext.hiddenState.y : rootContext.hiddenState.x);
  const shouldRender = () => keepMounted() || !isHidden();

  const scrollbarRef = vertical ? scrollbarYRef : scrollbarXRef;

  createEffect(
    () => [shouldRender(), direction()] as const,
    ([render, currentDirection]) => {
      if (!render) {
        return undefined;
      }

      const viewportEl = viewportRef.current;
      const scrollbarEl = scrollbarRef.current;

      if (!scrollbarEl) {
        return undefined;
      }

      function handleWheel(event: WheelEvent) {
        if (!viewportEl || event.ctrlKey) {
          return;
        }

        const horizontal = !vertical;
        const scrollProperty = horizontal ? 'scrollLeft' : 'scrollTop';
        const delta = horizontal ? event.deltaX : event.deltaY;
        if (delta === 0) {
          return;
        }

        const maxScroll = horizontal
          ? viewportEl.scrollWidth - viewportEl.clientWidth
          : viewportEl.scrollHeight - viewportEl.clientHeight;
        // RTL horizontal scrolling uses a negative `scrollLeft` range, from 0 to `-maxScroll`.
        const minScroll = horizontal && currentDirection === 'rtl' ? -maxScroll : 0;
        const maxScrollValue = horizontal && currentDirection === 'rtl' ? 0 : maxScroll;
        const scrollValue = viewportEl[scrollProperty];

        // At an edge (or with no overflow), let the wheel event chain to the
        // parent/page instead of swallowing it via `preventDefault`.
        if (
          (scrollValue <= minScroll && delta < 0) ||
          (scrollValue >= maxScrollValue && delta > 0)
        ) {
          return;
        }

        event.preventDefault();

        viewportEl[scrollProperty] = Math.min(
          maxScrollValue,
          Math.max(minScroll, scrollValue + delta),
        );

        handleScroll(viewportEl);
      }

      return addEventListener(scrollbarEl, 'wheel', handleWheel, { passive: false });
    },
  );

  const props: HTMLProps = {
    get 'data-id'() {
      const rootId = rootContext.rootId;
      return rootId ? `${rootId}-scrollbar` : undefined;
    },
    'aria-hidden': 'true',
    // Presses on the track and on the thumb bubble here, so the whole gesture
    // has one entry point; the thumb holds pointer capture while dragging.
    onPointerDown(event: PointerEvent) {
      handlePointerDown(event, vertical, untrack(direction) === 'rtl');
    },
    onPointerMove: handlePointerMove,
    // Native scrollbars don't move focus when pressed, whichever button is used.
    // Handled here rather than on the thumb so the bubbled press covers both.
    onMouseDown(event: MouseEvent) {
      event.preventDefault();
    },
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp,
    get style(): JSX.CSSProperties {
      const thumbSize = rootContext.thumbSize;
      return {
        position: 'absolute',
        'touch-action': 'none',
        '-webkit-user-select': 'none',
        'user-select': 'none',
        visibility: hideTrackUntilMeasured() ? 'hidden' : undefined,
        ...(vertical
          ? {
              top: '0',
              bottom: `var(${ScrollAreaRootCssVars.scrollAreaCornerHeight})`,
              'inset-inline-end': '0',
              [ScrollAreaScrollbarCssVars.scrollAreaThumbHeight as string]: `${thumbSize.height}px`,
            }
          : {
              'inset-inline-start': '0',
              'inset-inline-end': `var(${ScrollAreaRootCssVars.scrollAreaCornerWidth})`,
              bottom: '0',
              [ScrollAreaScrollbarCssVars.scrollAreaThumbWidth as string]: `${thumbSize.width}px`,
            }),
      };
    },
  } as HTMLProps;

  const renderElement = () => {
    // Solid: release the element ref when `<Show>` removes it (see the header).
    onCleanup(() => {
      scrollbarRef.current = null;
    });

    return untrack(() => {
      return useRenderElement('div', componentProps, {
        ref: scrollbarRef,
        state,
        props: [props, elementProps],
        stateAttributesMapping: scrollAreaStateAttributesMapping,
      });
    });
  };

  return (
    <Show when={shouldRender()}>
      <ScrollAreaScrollbarContext value={orientation}>{renderElement()}</ScrollAreaScrollbarContext>
    </Show>
  );
}

export interface ScrollAreaScrollbarState extends ScrollAreaRootState {
  /**
   * Whether the scroll area is being hovered.
   */
  hovering: boolean;
  /**
   * Whether the scroll area is being scrolled.
   */
  scrolling: boolean;
  /**
   * The orientation of the scrollbar.
   */
  orientation: 'vertical' | 'horizontal';
}

export interface ScrollAreaScrollbarProps extends BaseUIComponentProps<
  'div',
  ScrollAreaScrollbarState
> {
  /**
   * Whether the scrollbar controls vertical or horizontal scroll.
   * @default 'vertical'
   */
  orientation?: 'vertical' | 'horizontal' | undefined;
  /**
   * Whether to keep the HTML element in the DOM when the viewport isn't scrollable.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace ScrollAreaScrollbar {
  export type State = ScrollAreaScrollbarState;
  export type Props = ScrollAreaScrollbarProps;
}
