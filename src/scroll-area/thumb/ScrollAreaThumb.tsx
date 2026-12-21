// Port of packages/react/src/scroll-area/thumb/ScrollAreaThumb.tsx
// Solid: the thumb mounts with its scrollbar; the root ref is released when it unmounts, since
// Solid never calls refs with `null`.
import { omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useScrollAreaRootContext } from '../root/ScrollAreaRootContext';
import { useScrollAreaScrollbarContext } from '../scrollbar/ScrollAreaScrollbarContext';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * The draggable part of the scrollbar that indicates the current scroll position.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Scroll Area](https://base-ui.com/react/components/scroll-area)
 */
export function ScrollAreaThumb(componentProps: ScrollAreaThumb.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const rootContext = useScrollAreaRootContext();
  const { thumbYRef, thumbXRef, handlePointerUp } = rootContext;

  const orientation = useScrollAreaScrollbarContext();
  const vertical = orientation === 'vertical';

  const state: ScrollAreaThumbState = {
    get scrolling() {
      return vertical ? rootContext.scrollingY : rootContext.scrollingX;
    },
    orientation,
  };

  const thumbRef = vertical ? thumbYRef : thumbXRef;
  onCleanup(() => {
    thumbRef.current = null;
  });

  const element = useRenderElement('div', componentProps, {
    ref: thumbRef,
    state,
    props: [
      {
        // The thumb holds pointer capture, so the release lands here. Handling it on the thumb as
        // well as the scrollbar ends the drag even when a consumer stops it from bubbling.
        onPointerUp: handlePointerUp,
        onPointerCancel: handlePointerUp,
        get style(): JSX.CSSProperties {
          return {
            visibility: rootContext.hasMeasuredScrollbar ? undefined : 'hidden',
            ...(vertical
              ? { height: 'var(--scroll-area-thumb-height)' }
              : { width: 'var(--scroll-area-thumb-width)' }),
          };
        },
      },
      elementProps,
    ],
  });

  return element;
}

export interface ScrollAreaThumbState {
  /**
   * Whether the scroll area is being scrolled.
   */
  scrolling: boolean;
  /**
   * The component orientation.
   */
  orientation: 'horizontal' | 'vertical';
}

export interface ScrollAreaThumbProps extends BaseUIComponentProps<'div', ScrollAreaThumbState> {}

export namespace ScrollAreaThumb {
  export type State = ScrollAreaThumbState;
  export type Props = ScrollAreaThumbProps;
}
