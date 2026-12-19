// Port of packages/react/src/preview-card/portal/PreviewCardPortal.tsx
// Solid: the early `return null` becomes `<Show>`, and the portal context holds an accessor for
// `keepMounted`. The component's `ref` stays in the portal props.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { FloatingPortalLite } from '../../utils/popups/portal/FloatingPortalLite';
import type { BaseUIComponentProps } from '../../internals/types';
import { usePreviewCardRootContext } from '../root/PreviewCardContext';
import { PreviewCardPortalContext } from './PreviewCardPortalContext';

/**
 * A portal element that moves the popup to a different part of the DOM.
 * By default, the portal element is appended to `<body>`.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Preview Card](https://base-ui.com/react/components/preview-card)
 */
export function PreviewCardPortal(props: PreviewCardPortal.Props): JSX.Element {
  const keepMounted = () => props.keepMounted ?? false;
  const portalProps = omit(props, 'keepMounted');

  const store = usePreviewCardRootContext();
  const mounted = store.useState('mounted');

  return (
    <Show when={mounted() || keepMounted()}>
      <PreviewCardPortalContext value={keepMounted}>
        <FloatingPortalLite {...portalProps} />
      </PreviewCardPortalContext>
    </Show>
  );
}

export interface PreviewCardPortalState {}

export interface PreviewCardPortalProps extends BaseUIComponentProps<'div', PreviewCardPortalState> {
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

export namespace PreviewCardPortal {
  export type State = PreviewCardPortalState;
  export type Props = PreviewCardPortalProps;
}
