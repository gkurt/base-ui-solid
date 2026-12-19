// Port of packages/react/src/navigation-menu/arrow/NavigationMenuArrow.tsx
// Solid: runs once; the state is a getter object. `arrowRef` is called with `null` when the arrow
// unmounts (Solid never calls refs with `null`). The component's `ref` stays in its element props.
import { omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useNavigationMenuPositionerContext } from '../positioner/NavigationMenuPositionerContext';
import { useNavigationMenuRootContext } from '../root/NavigationMenuRootContext';
import type { Align, Side } from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { popupStateMapping } from '../../utils/popups/popupStateMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import { getDisabledMountTransitionStyles } from '../../internals/getDisabledMountTransitionStyles';

/**
 * Displays an element pointing toward the navigation menu's current anchor.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuArrow(componentProps: NavigationMenuArrow.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const rootContext = useNavigationMenuRootContext();
  const positioner = useNavigationMenuPositionerContext();

  const state: NavigationMenuArrowState = {
    get open() {
      return rootContext.open;
    },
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

  onCleanup(() => positioner.arrowRef(null));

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
      createLiveProps(() => getDisabledMountTransitionStyles(rootContext.transitionStatus)),
      elementProps,
    ],
    stateAttributesMapping: popupStateMapping,
  });
}

export interface NavigationMenuArrowState {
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

export interface NavigationMenuArrowProps extends BaseUIComponentProps<
  'div',
  NavigationMenuArrowState
> {}

export namespace NavigationMenuArrow {
  export type State = NavigationMenuArrowState;
  export type Props = NavigationMenuArrowProps;
}
