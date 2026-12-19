// Port of packages/react/src/select/arrow/SelectArrow.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The early
// `return null` becomes a `<Show>` around the element, and the positioner's `arrowRef` is called
// with `null` when the arrow unmounts (Solid never calls refs with `null`).
import { omit, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useSelectPositionerContext } from '../positioner/SelectPositionerContext';
import { useSelectRootContext } from '../root/SelectRootContext';
import type { BaseUIComponentProps } from '../../internals/types';
import type { Align, Side } from '../../internals/useAnchorPositioning';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * Displays an element positioned against the select popup anchor.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectArrow(componentProps: SelectArrow.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const store = useSelectRootContext();
  const positionerContext = useSelectPositionerContext();
  const { arrowRef } = positionerContext;

  const open = store.useState('open');

  const state: SelectArrowState = {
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

  return (
    <Show when={!positionerContext.alignItemWithTriggerActive}>
      {(_) => {
        onCleanup(() => arrowRef(null));
        return useRenderElement('div', componentProps, {
          state,
          ref: arrowRef,
          props: [
            {
              get style() {
                return positionerContext.arrowStyles;
              },
              'aria-hidden': 'true',
            },
            elementProps,
          ],
          stateAttributesMapping: popupTransitionStateMapping,
        });
      }}
    </Show>
  );
}

export interface SelectArrowState {
  /**
   * Whether the select popup is currently open.
   */
  open: boolean;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side | 'none';
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the arrow cannot be centered on the anchor.
   */
  uncentered: boolean;
}

export interface SelectArrowProps extends BaseUIComponentProps<'div', SelectArrowState> {}

export namespace SelectArrow {
  export type State = SelectArrowState;
  export type Props = SelectArrowProps;
}
