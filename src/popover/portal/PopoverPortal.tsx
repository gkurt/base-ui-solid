// Port of packages/react/src/popover/portal/PopoverPortal.tsx
// Solid: the early `return null` becomes `<Show>`, and the portal context holds an accessor for
// `keepMounted`. The component's `ref` stays in the portal props.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { FloatingPortal } from '../../utils/popups/portal/FloatingPortal';
import type { BaseUIComponentProps } from '../../internals/types';
import { usePopoverRootContext } from '../root/PopoverRootContext';
import { PopoverPortalContext } from './PopoverPortalContext';

/**
 * A portal element that moves the popup to a different part of the DOM.
 * By default, the portal element is appended to `<body>`.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Popover](https://base-ui.com/react/components/popover)
 */
export function PopoverPortal(props: PopoverPortal.Props): JSX.Element {
  const keepMounted = () => props.keepMounted ?? false;
  const portalProps = omit(props, 'keepMounted');

  const store = usePopoverRootContext();
  const mounted = store.useState('mounted');

  return (
    <Show when={mounted() || keepMounted()}>
      <PopoverPortalContext value={keepMounted}>
        <FloatingPortal {...portalProps} />
      </PopoverPortalContext>
    </Show>
  );
}

export interface PopoverPortalState {}

export interface PopoverPortalProps extends BaseUIComponentProps<'div', PopoverPortalState> {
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

export namespace PopoverPortal {
  export type State = PopoverPortalState;
  export type Props = PopoverPortalProps;
}
