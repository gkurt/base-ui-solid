// Port of packages/react/src/dialog/viewport/DialogViewport.tsx
//
// Solid: a plain function component; the component's `ref` stays in the element props. `enabled`
// becomes a `<Show>` around the element, and the viewport element is cleared from the store by an
// `onCleanup` in its child (Solid never calls refs with `null`).
import { omit, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useDialogRootContext } from '../root/DialogRootContext';
import { useDialogPortalContext } from '../portal/DialogPortalContext';
import { dialogStateAttributesMapping } from '../utils/stateAttributesMapping';

/**
 * A positioning container for the dialog popup that can be made scrollable.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Dialog](https://base-ui.com/react/components/dialog)
 */
export function DialogViewport(componentProps: DialogViewport.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'children');

  const keepMounted = useDialogPortalContext();
  const store = useDialogRootContext();

  const open = store.useState('open');
  const nested = store.useState('nested');
  const transitionStatus = store.useState('transitionStatus');
  const nestedOpenDialogCount = store.useState('nestedOpenDialogCount');
  const mounted = store.useState('mounted');

  const setViewportElement = store.useStateSetter('viewportElement');

  const nestedDialogOpen = () => nestedOpenDialogCount() > 0;

  const state: DialogViewportState = {
    get open() {
      return open();
    },
    get nested() {
      return nested();
    },
    get transitionStatus() {
      return transitionStatus();
    },
    get nestedDialogOpen() {
      return nestedDialogOpen();
    },
  };

  return (
    <Show when={keepMounted() || mounted()}>
      {(_) => {
        let element: HTMLElement | null = null;
        onCleanup(() => {
          if (store.state.viewportElement === element) {
            setViewportElement(null);
          }
        });

        return useRenderElement('div', componentProps, {
          state,
          ref: [
            (node: HTMLElement) => {
              element = node;
            },
            setViewportElement,
          ],
          stateAttributesMapping: dialogStateAttributesMapping,
          props: [
            {
              role: 'presentation',
              get hidden() {
                return !mounted();
              },
              get style() {
                return {
                  'pointer-events': !open() ? 'none' : undefined,
                } as JSX.CSSProperties;
              },
              get children() {
                return componentProps.children;
              },
            },
            elementProps,
          ],
        });
      }}
    </Show>
  );
}

export interface DialogViewportState {
  /**
   * Whether the dialog is currently open.
   */
  open: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * Whether the dialog is nested within another dialog.
   */
  nested: boolean;
  /**
   * Whether the dialog has nested dialogs open.
   */
  nestedDialogOpen: boolean;
}

export interface DialogViewportProps extends BaseUIComponentProps<'div', DialogViewportState> {}

export namespace DialogViewport {
  export type State = DialogViewportState;
  export type Props = DialogViewportProps;
}
