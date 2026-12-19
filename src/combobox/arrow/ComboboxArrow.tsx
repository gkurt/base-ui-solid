// Port of packages/react/src/combobox/arrow/ComboboxArrow.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The
// positioner's `arrowRef` is called with `null` when the arrow unmounts (Solid never calls refs
// with `null`).
import { omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useComboboxPositionerContext } from '../positioner/ComboboxPositionerContext';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { Side, Align } from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { popupStateMapping } from '../../utils/popups/popupStateMapping';

/**
 * Displays an element positioned against the anchor.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxArrow(componentProps: ComboboxArrow.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const store = useComboboxRootContext();
  const positionerContext = useComboboxPositionerContext();
  const { arrowRef } = positionerContext;

  const open = store.useState('open');

  const state: ComboboxArrowState = {
    get open() {
      return open();
    },
    get side() {
      return positionerContext.side;
    },
    get align() {
      return positionerContext.align;
    },
    get uncentered() {
      return positionerContext.arrowUncentered;
    },
  };

  onCleanup(() => arrowRef(null));

  return useRenderElement('div', componentProps, {
    ref: arrowRef,
    stateAttributesMapping: popupStateMapping,
    state,
    props: [
      {
        get style() {
          return positionerContext.arrowStyles;
        },
        'aria-hidden': 'true',
      },
      elementProps,
    ],
  });
}

export interface ComboboxArrowState {
  /**
   * Whether the popup is currently open.
   */
  open: boolean;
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

export interface ComboboxArrowProps extends BaseUIComponentProps<'div', ComboboxArrowState> {}

export namespace ComboboxArrow {
  export type State = ComboboxArrowState;
  export type Props = ComboboxArrowProps;
}
