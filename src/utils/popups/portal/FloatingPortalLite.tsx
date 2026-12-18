// Port of packages/react/src/utils/popups/portal/FloatingPortalLite.tsx
//
// Solid: a plain component (`ref` is a prop, kept in `elementProps`); `React.RefObject<T>` becomes
// `{ current: T }`.
import { omit } from 'solid-js';
import type { BaseUIComponentProps } from '../../../internals/types';
import { useFloatingPortalNode } from './FloatingPortal';

type PortalContainer = HTMLElement | ShadowRoot | { current: HTMLElement | ShadowRoot | null } | null;

/**
 * `FloatingPortal` includes tabbable logic handling for focus management.
 * For components that don't need tabbable logic, use `FloatingPortalLite`.
 * @internal
 */
export function FloatingPortalLite(componentProps: FloatingPortalLite.Props<any>) {
  const elementProps = omit(componentProps, 'children', 'container', 'class', 'render', 'style');

  const { subtree } = useFloatingPortalNode({
    get container() {
      return componentProps.container;
    },
    componentProps,
    elementProps,
    get children() {
      return componentProps.children;
    },
  });

  return subtree;
}

export interface FloatingPortalLiteState {}

export interface FloatingPortalLiteProps<TState> extends BaseUIComponentProps<'div', TState> {
  container?: PortalContainer | undefined;
}

export namespace FloatingPortalLite {
  export type State = FloatingPortalLiteState;
  export type Props<TState> = FloatingPortalLiteProps<TState>;
}
