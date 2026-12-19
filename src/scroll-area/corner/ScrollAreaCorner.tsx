// Port of packages/react/src/scroll-area/corner/ScrollAreaCorner.tsx
// Solid: upstream returns `null` while the corner is hidden; here the element renders inside
// `<Show>`, and the root ref is released when `<Show>` removes it.
import { omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useScrollAreaRootContext } from '../root/ScrollAreaRootContext';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * A small rectangular area that appears at the intersection of horizontal and vertical scrollbars.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Scroll Area](https://base-ui.com/react/components/scroll-area)
 */
export function ScrollAreaCorner(componentProps: ScrollAreaCorner.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const rootContext = useScrollAreaRootContext();
  const { cornerRef } = rootContext;

  const renderElement = () => {
    onCleanup(() => {
      cornerRef.current = null;
    });

    return untrack(() =>
      useRenderElement('div', componentProps, {
        ref: cornerRef,
        props: [
          {
            'aria-hidden': 'true',
            get style(): JSX.CSSProperties {
              const cornerSize = rootContext.cornerSize;
              return {
                position: 'absolute',
                bottom: '0',
                'inset-inline-end': '0',
                width: `${cornerSize.width}px`,
                height: `${cornerSize.height}px`,
              };
            },
          },
          elementProps,
        ],
      }),
    );
  };

  return <Show when={!rootContext.hiddenState.corner}>{renderElement()}</Show>;
}

export interface ScrollAreaCornerState {}

export interface ScrollAreaCornerProps extends BaseUIComponentProps<'div', ScrollAreaCornerState> {}

export namespace ScrollAreaCorner {
  export type State = ScrollAreaCornerState;
  export type Props = ScrollAreaCornerProps;
}
