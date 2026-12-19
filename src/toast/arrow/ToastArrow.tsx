// Port of packages/react/src/toast/arrow/ToastArrow.tsx
// Solid: runs once; the state is a getter object. `arrowRef` is called with `null` when the arrow
// unmounts (Solid never calls refs with `null`). The component's `ref` stays in its element props.
import { omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useToastPositionerContext } from '../positioner/ToastPositionerContext';
import type { BaseUIComponentProps } from '../../internals/types';
import type { Side, Align } from '../../internals/useAnchorPositioning';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * Displays an element positioned against the toast anchor.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Toast](https://base-ui.com/react/components/toast)
 */
export function ToastArrow(componentProps: ToastArrow.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const positioner = useToastPositionerContext();

  onCleanup(() => positioner.arrowRef(null));

  const state: ToastArrowState = {
    get side() {
      return positioner.side;
    },
    get align() {
      return positioner.align;
    },
    get uncentered() {
      return positioner.arrowUncentered;
    },
  };

  return useRenderElement('div', componentProps, {
    state,
    ref: [positioner.arrowRef],
    props: [
      {
        get style() {
          return positioner.arrowStyles;
        },
        'aria-hidden': 'true',
      },
      elementProps,
    ],
  });
}

export interface ToastArrowState {
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side;
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the arrow cannot be centered on the anchor.
   */
  uncentered: boolean;
}

export interface ToastArrowProps extends BaseUIComponentProps<'div', ToastArrowState> {}

export namespace ToastArrow {
  export type State = ToastArrowState;
  export type Props = ToastArrowProps;
}
