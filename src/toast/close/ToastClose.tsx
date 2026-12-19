// Port of packages/react/src/toast/close/ToastClose.tsx
// Solid: runs once; `hasFocus` is a signal and `aria-hidden` a getter. React's bubbling
// `onFocus`/`onBlur` become `onFocusIn`/`onFocusOut`. The component's `ref` stays in its element
// props.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { signal } from '../../base-utils/signal';
import { useToastRootContext } from '../root/ToastRootContext';
import { useToastProviderContext } from '../provider/ToastProviderContext';
import { useButton } from '../../internals/use-button/useButton';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * Closes the toast when clicked.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Toast](https://base-ui.com/react/components/toast)
 */
export function ToastClose(componentProps: ToastClose.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'disabled', 'nativeButton');

  const store = useToastProviderContext();
  const context = useToastRootContext();

  const [hasFocus, setHasFocus] = signal(false);

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return Boolean(componentProps.disabled);
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  const state: ToastCloseState = {
    get type() {
      return context.toast.type;
    },
  };

  return useRenderElement<ToastCloseState, HTMLElement, 'button'>('button', componentProps, {
    ref: [buttonRef],
    state,
    props: [
      {
        get 'aria-hidden'() {
          return !context.expanded && !hasFocus() ? 'true' : undefined;
        },
        onClick() {
          store.closeToast(context.toast.id);
        },
        onFocusIn() {
          setHasFocus(true);
        },
        onFocusOut() {
          setHasFocus(false);
        },
      },
      elementProps,
      getButtonProps,
    ],
  });
}

export interface ToastCloseState {
  /**
   * The type of the toast.
   */
  type: string | undefined;
}

export interface ToastCloseProps
  extends NativeButtonProps, BaseUIComponentProps<'button', ToastCloseState> {}

export namespace ToastClose {
  export type State = ToastCloseState;
  export type Props = ToastCloseProps;
}
