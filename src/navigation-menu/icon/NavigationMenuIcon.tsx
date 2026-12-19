// Port of packages/react/src/navigation-menu/icon/NavigationMenuIcon.tsx
// Solid: runs once; the state is a getter object. The component's `ref` stays in its element props.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useNavigationMenuRootContext } from '../root/NavigationMenuRootContext';
import { triggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { useNavigationMenuItemContext } from '../item/NavigationMenuItemContext';

/**
 * An icon that indicates that the trigger button opens a menu.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuIcon(componentProps: NavigationMenuIcon.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const itemContext = useNavigationMenuItemContext();
  const rootContext = useNavigationMenuRootContext();

  const state: NavigationMenuIconState = {
    get open() {
      return rootContext.open && rootContext.value === itemContext.value;
    },
  };

  return useRenderElement('span', componentProps, {
    state,
    props: [{ 'aria-hidden': 'true', children: '▼' }, elementProps],
    stateAttributesMapping: triggerOpenStateMapping,
  });
}

export interface NavigationMenuIconState {
  /**
   * Whether the navigation menu is open and the item is active.
   */
  open: boolean;
}

export interface NavigationMenuIconProps extends BaseUIComponentProps<
  'span',
  NavigationMenuIconState
> {}

export namespace NavigationMenuIcon {
  export type State = NavigationMenuIconState;
  export type Props = NavigationMenuIconProps;
}
