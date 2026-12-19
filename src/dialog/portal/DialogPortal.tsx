// Port of packages/react/src/dialog/portal/DialogPortal.tsx
//
// Solid: a plain function component; the component's `ref` stays in the portal props. The early
// `return null` becomes a `<Show>`, and the internal backdrop's ref is cleared by an `onCleanup` in
// its `<Show>` child (Solid never calls refs with `null`).
import { omit, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { inertValue } from '../../base-utils/inertValue';
import { FloatingPortal } from '../../utils/popups/portal/FloatingPortal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useDialogRootContext } from '../root/DialogRootContext';
import { DialogPortalContext } from './DialogPortalContext';
import { InternalBackdrop } from '../../utils/popups/InternalBackdrop';

/**
 * A portal element that moves the popup to a different part of the DOM.
 * By default, the portal element is appended to `<body>`.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Dialog](https://base-ui.com/react/components/dialog)
 */
export function DialogPortal(props: DialogPortal.Props): JSX.Element {
  const keepMounted = () => props.keepMounted ?? false;
  const portalProps = omit(props, 'keepMounted');

  const store = useDialogRootContext();
  const mounted = store.useState('mounted');
  const modal = store.useState('modal');
  const open = store.useState('open');

  return (
    <Show when={mounted() || keepMounted()}>
      <DialogPortalContext value={keepMounted}>
        <FloatingPortal {...portalProps}>
          <Show when={mounted() && modal() === true}>
            {(_) => {
              const internalBackdropRef = store.context.internalBackdropRef;
              let element: HTMLDivElement | null = null;
              onCleanup(() => {
                if (internalBackdropRef.current === element) {
                  internalBackdropRef.current = null;
                }
              });
              return (
                <InternalBackdrop
                  ref={(node: HTMLDivElement) => {
                    element = node;
                    internalBackdropRef.current = node;
                  }}
                  inert={inertValue(!open())}
                />
              );
            }}
          </Show>
          {props.children}
        </FloatingPortal>
      </DialogPortalContext>
    </Show>
  );
}

export interface DialogPortalState {}

export interface DialogPortalProps extends BaseUIComponentProps<'div', DialogPortalState> {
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

export namespace DialogPortal {
  export type State = DialogPortalState;
  export type Props = DialogPortalProps;
}
