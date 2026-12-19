// Port of packages/react/src/navigation-menu/popup/NavigationMenuPopup.tsx
// Solid: runs once; the state is a getter object and the style uses explicit units. The popup
// element is cleared from the root and the size hook when the popup unmounts (Solid never calls
// refs with `null`). The component's `ref` stays in its element props.
import { omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useNavigationMenuRootContext } from '../root/NavigationMenuRootContext';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useNavigationMenuPositionerContext } from '../positioner/NavigationMenuPositionerContext';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import type { Align, Side } from '../../internals/useAnchorPositioning';
import { getDisabledMountTransitionStyles } from '../../internals/getDisabledMountTransitionStyles';

/**
 * A container for the navigation menu contents.
 * Renders a `<nav>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuPopup(componentProps: NavigationMenuPopup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'id');

  const rootContext = useNavigationMenuRootContext();
  const positioning = useNavigationMenuPositionerContext();
  const direction = useDirection();

  const id = useBaseUiId(() => componentProps.id as string | undefined);

  const state: NavigationMenuPopupState = {
    get open() {
      return rootContext.open;
    },
    get transitionStatus() {
      return rootContext.transitionStatus;
    },
    get side() {
      return positioning.side;
    },
    get align() {
      return positioning.align;
    },
    get anchorHidden() {
      return positioning.anchorHidden;
    },
  };

  // Ensure popup size transitions correctly when anchored to `bottom` (side=top) or `right` (side=left).
  const isPhysicalLeft = () =>
    positioning.side === 'left' ||
    positioning.side === (direction() === 'rtl' ? 'inline-end' : 'inline-start');
  const isOriginSide = () => positioning.side === 'top' || isPhysicalLeft();

  // Solid: see the file header.
  onCleanup(() => {
    rootContext.setPopupElement(null);
    positioning.popupSizeRef(null);
  });

  return useRenderElement('nav', componentProps, {
    state,
    ref: [
      (element: HTMLElement) => {
        rootContext.setPopupElement(element);
      },
      positioning.popupSizeRef,
    ],
    props: [
      {
        get id() {
          return id();
        },
        tabindex: -1,
        get style(): JSX.CSSProperties {
          return isOriginSide()
            ? {
                position: 'absolute',
                [positioning.side === 'top' ? 'bottom' : 'top']: '0',
                [isPhysicalLeft() ? 'right' : 'left']: '0',
              }
            : {};
        },
      },
      createLiveProps(() => getDisabledMountTransitionStyles(rootContext.transitionStatus)),
      elementProps,
    ],
    stateAttributesMapping: popupTransitionStateMapping,
  });
}

export interface NavigationMenuPopupState {
  /**
   * If `true`, the popup is open.
   */
  open: boolean;
  /**
   * The transition status of the popup.
   */
  transitionStatus: TransitionStatus;
  /**
   * The side of the anchor the popup is positioned on.
   */
  side: Side;
  /**
   * The alignment of the popup relative to the anchor.
   */
  align: Align;
  /**
   * Whether the anchor element is hidden.
   */
  anchorHidden: boolean;
}

export interface NavigationMenuPopupProps extends BaseUIComponentProps<
  'nav',
  NavigationMenuPopupState
> {}

export namespace NavigationMenuPopup {
  export type State = NavigationMenuPopupState;
  export type Props = NavigationMenuPopupProps;
}
