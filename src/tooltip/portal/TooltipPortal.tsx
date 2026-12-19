// Port of packages/react/src/tooltip/portal/TooltipPortal.tsx
// Solid: the early `return null` becomes `<Show>`, and the portal context holds an accessor for
// `keepMounted`. The component's `ref` stays in the portal props.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { FloatingPortalLite } from '../../utils/popups/portal/FloatingPortalLite';
import type { BaseUIComponentProps } from '../../internals/types';
import { useTooltipRootContext } from '../root/TooltipRootContext';
import { TooltipPortalContext } from './TooltipPortalContext';

/**
 * A portal element that moves the popup to a different part of the DOM.
 * By default, the portal element is appended to `<body>`.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Tooltip](https://base-ui.com/react/components/tooltip)
 */
export function TooltipPortal(props: TooltipPortal.Props): JSX.Element {
  const keepMounted = () => props.keepMounted ?? false;
  const portalProps = omit(props, 'keepMounted');

  const store = useTooltipRootContext();
  const mounted = store.useState('mounted');

  return (
    <Show when={mounted() || keepMounted()}>
      <TooltipPortalContext value={keepMounted}>
        <FloatingPortalLite {...portalProps} />
      </TooltipPortalContext>
    </Show>
  );
}

export interface TooltipPortalState {}

export interface TooltipPortalProps extends BaseUIComponentProps<'div', TooltipPortalState> {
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

export namespace TooltipPortal {
  export type State = TooltipPortalState;
  export type Props = TooltipPortalProps;
}
