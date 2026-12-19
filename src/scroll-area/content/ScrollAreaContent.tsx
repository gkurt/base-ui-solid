// Port of packages/react/src/scroll-area/content/ScrollAreaContent.tsx
// Solid:
// - The mount-only layout effect becomes `onSettled`.
import { omit, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useScrollAreaViewportContext } from '../viewport/ScrollAreaViewportContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { useScrollAreaRootContext } from '../root/ScrollAreaRootContext';
import { scrollAreaStateAttributesMapping } from '../root/stateAttributes';
import type { ScrollAreaRootState } from '../root/ScrollAreaRoot';
import { SCROLL_AREA_CONTENT_CLASS_NAME } from '../../utils/styles';

/**
 * A container for the content of the scroll area.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Scroll Area](https://base-ui.com/react/components/scroll-area)
 */
export function ScrollAreaContent(componentProps: ScrollAreaContent.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const computeThumbPosition = useScrollAreaViewportContext();
  const rootContext = useScrollAreaRootContext();
  const { viewportState } = rootContext;

  const contentWrapperRef = { current: null as HTMLDivElement | null };
  const computeOnInitialResizeRef = { current: untrack(() => rootContext.hasMeasuredScrollbar) };

  onSettled(() => {
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    let hasInitialized = false;
    const resizeObserver = new ResizeObserver(() => {
      // ResizeObserver fires once upon observing. Skip that initial call to avoid
      // double-calculating the thumb position on mount, unless the content mounted
      // after the viewport's initial measurement (in which case this fire is what
      // brings the overflow state in sync).
      if (hasInitialized || computeOnInitialResizeRef.current) {
        computeThumbPosition();
      }
      hasInitialized = true;
    });

    if (contentWrapperRef.current) {
      resizeObserver.observe(contentWrapperRef.current);
    }

    return () => {
      resizeObserver.disconnect();
    };
  });

  const element = useRenderElement('div', componentProps, {
    ref: contentWrapperRef,
    state: viewportState,
    stateAttributesMapping: scrollAreaStateAttributesMapping,
    props: [
      {
        role: 'presentation',
        class: SCROLL_AREA_CONTENT_CLASS_NAME,
        style: {
          'min-width': 'fit-content',
        },
      },
      elementProps,
    ],
  });

  return element;
}

export interface ScrollAreaContentState extends ScrollAreaRootState {}

export interface ScrollAreaContentProps extends BaseUIComponentProps<
  'div',
  ScrollAreaContentState
> {}

export namespace ScrollAreaContent {
  export type State = ScrollAreaContentState;
  export type Props = ScrollAreaContentProps;
}
