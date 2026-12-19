// Port of packages/react/src/navigation-menu/link/NavigationMenuLink.tsx
// Solid: runs once; props are read lazily and the handlers read them when they run. Events are
// native, so `event.nativeEvent` is the event itself. The component's `ref` stays in its element
// props.
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useNavigationMenuRootContext } from '../root/NavigationMenuRootContext';
import { useFocusOutClose } from '../utils/useFocusOutClose';
import { CompositeItem } from '../../internals/composite/item/CompositeItem';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

/**
 * A link in the navigation menu that can be used to navigate to a different page or section.
 * Renders an `<a>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuLink(componentProps: NavigationMenuLink.Props): JSX.Element {
  const elementProps = omit(componentProps, 'class', 'render', 'active', 'closeOnClick', 'style');
  const active = () => componentProps.active ?? false;

  const rootContext = useNavigationMenuRootContext();
  const handleBlur = useFocusOutClose();

  const state: NavigationMenuLinkState = {
    get active() {
      return active();
    },
  };

  const defaultProps: HTMLProps = {
    get 'aria-current'() {
      return active() ? 'page' : undefined;
    },
    tabindex: undefined,
    onClick(event: MouseEvent) {
      if (untrack(() => componentProps.closeOnClick)) {
        rootContext.setValue(null, createChangeEventDetails(REASONS.linkPress, event));
      }
    },
    onBlur: handleBlur,
  };

  return (
    <CompositeItem
      tag="a"
      render={componentProps.render}
      class={componentProps.class}
      style={componentProps.style}
      state={state}
      props={[defaultProps, elementProps]}
    />
  );
}

export interface NavigationMenuLinkState {
  /**
   * Whether the link is the currently active page.
   */
  active: boolean;
}

export interface NavigationMenuLinkProps extends BaseUIComponentProps<
  'a',
  NavigationMenuLinkState
> {
  /**
   * Whether the link is the currently active page.
   * @default false
   */
  active?: boolean | undefined;
  /**
   * Whether to close the navigation menu when the link is clicked.
   * @default false
   */
  closeOnClick?: boolean | undefined;
}

export namespace NavigationMenuLink {
  export type State = NavigationMenuLinkState;
  export type Props = NavigationMenuLinkProps;
}
