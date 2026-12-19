// Port of packages/react/src/menu/portal/MenuPortal.tsx
//
// Solid: the portal mounts in `<Show>`. The `MenuPortalContext` provider goes in as the portal
// node's children (see PORTING.md), and `ref` stays in the props passed to `FloatingPortal`.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { FloatingPortal } from '../../utils/popups/portal/FloatingPortal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useMenuRootContext } from '../root/MenuRootContext';
import { MenuPortalContext } from './MenuPortalContext';

/**
 * A portal element that moves the popup to a different part of the DOM.
 * By default, the portal element is appended to `<body>`.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuPortal(props: MenuPortal.Props): JSX.Element {
  const portalProps = omit(props, 'keepMounted', 'children');
  const keepMounted = () => props.keepMounted ?? false;

  const { store, parent } = useMenuRootContext();
  const mounted = store.useState('mounted');

  const shouldRender = () => mounted() || keepMounted();

  // The hidden `aria-owns` owner renders here, in the React tree, so the role must be decided by
  // where this portal sits, not by the active trigger. `parent` comes from context (the `Menu.Root`
  // position), unlike the store's `parent`, which a detached trigger overwrites with its own.
  const portalOwnerRole = parent.type === 'menu' || parent.type === 'menubar' ? 'group' : undefined;

  return (
    <Show when={shouldRender()}>
      {/* The hidden `aria-owns` owner needs `group` only under role-constrained parents. */}
      <FloatingPortal {...portalProps} portalOwnerRole={portalOwnerRole}>
        <MenuPortalContext value={keepMounted}>{props.children}</MenuPortalContext>
      </FloatingPortal>
    </Show>
  );
}

export interface MenuPortalState {}

export interface MenuPortalProps extends BaseUIComponentProps<'div', MenuPortalState> {
  /**
   * Whether to keep the portal mounted in the DOM while the popup is hidden.
   * @default false
   */
  keepMounted?: boolean | undefined;
  /**
   * A parent element to render the portal element into.
   */
  container?:
    | HTMLElement
    | ShadowRoot
    | { current: HTMLElement | ShadowRoot | null }
    | null
    | undefined;
}

export namespace MenuPortal {
  export type State = MenuPortalState;
  export type Props = MenuPortalProps;
}
