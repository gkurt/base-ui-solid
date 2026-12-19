// Port of packages/react/src/dialog/backdrop/DialogBackdrop.tsx
//
// Solid: a plain function component; the component's `ref` stays in the element props. `enabled`
// becomes a `<Show>` around the element, and the backdrop ref is cleared by an `onCleanup` in its
// child (Solid never calls refs with `null`).
import { omit, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useDialogRootContext } from '../root/DialogRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import type { BaseUIComponentProps } from '../../internals/types';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';

/**
 * An overlay displayed beneath the popup.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Dialog](https://base-ui.com/react/components/dialog)
 */
export function DialogBackdrop(componentProps: DialogBackdrop.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'forceRender');
  const forceRender = () => componentProps.forceRender ?? false;

  const store = useDialogRootContext();

  const open = store.useState('open');
  const nested = store.useState('nested');
  const mounted = store.useState('mounted');
  const transitionStatus = store.useState('transitionStatus');

  const state: DialogBackdropState = {
    get open() {
      return open();
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  return (
    <Show when={forceRender() || !nested()}>
      {(_) => {
        const backdropRef = store.context.backdropRef;
        let element: HTMLDivElement | null = null;
        onCleanup(() => {
          if (backdropRef.current === element) {
            backdropRef.current = null;
          }
        });

        return useRenderElement('div', componentProps, {
          state,
          ref: [
            (node: HTMLDivElement) => {
              element = node;
              backdropRef.current = node;
            },
          ],
          stateAttributesMapping: popupTransitionStateMapping,
          props: [
            {
              role: 'presentation',
              get hidden() {
                return !mounted();
              },
              style: {
                'user-select': 'none',
                '-webkit-user-select': 'none',
              },
            },
            elementProps,
          ],
        });
      }}
    </Show>
  );
}

export interface DialogBackdropProps extends BaseUIComponentProps<'div', DialogBackdropState> {
  /**
   * Whether the backdrop is forced to render even when nested.
   * @default false
   */
  forceRender?: boolean | undefined;
}

export interface DialogBackdropState {
  /**
   * Whether the dialog is currently open.
   */
  open: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export namespace DialogBackdrop {
  export type Props = DialogBackdropProps;
  export type State = DialogBackdropState;
}
