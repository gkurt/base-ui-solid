// Port of packages/react/src/toast/action/ToastAction.tsx
// Solid: runs once and returns the part wrapped in `<Show>`. The children are resolved with
// `children()`, and the part renders when they are renderable or when a `render` function renders
// it (upstream inspects the rendered React element's children; see `shouldRenderPart`).
// `toast.actionProps` is a live props layer. The component's `ref` stays in its element props.
import { children as resolveChildren, createMemo, omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useToastRootContext } from '../root/ToastRootContext';
import { useButton } from '../../internals/use-button/useButton';
import { useRenderElement } from '../../internals/useRenderElement';
import { shouldRenderPart } from '../utils/isRenderableNode';

/**
 * Performs an action when clicked.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Toast](https://base-ui.com/react/components/toast)
 */
export function ToastAction(componentProps: ToastAction.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'disabled',
    'nativeButton',
    'children',
  );

  const context = useToastRootContext();

  const computedChildren = resolveChildren(
    () => (context.toast.actionProps?.children ?? componentProps.children) as JSX.Element,
  );

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return Boolean(componentProps.disabled);
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  const state: ToastActionState = {
    get type() {
      return context.toast.type;
    },
  };

  const actionProps = createLiveProps(
    () => omit(
        (context.toast.actionProps ?? EMPTY_OBJECT) as Record<string, any>,
        'children',
      ) as Record<string, any>,
  );

  const shouldRender = createMemo(() =>
    shouldRenderPart(componentProps.render, computedChildren()),
  );

  return (
    <Show when={shouldRender()}>
      {useRenderElement<ToastActionState, HTMLElement, 'button'>('button', componentProps, {
        ref: [buttonRef],
        state,
        props: [
          elementProps,
          actionProps,
          getButtonProps,
          {
            get children() {
              return computedChildren();
            },
          },
        ],
      })}
    </Show>
  );
}

export interface ToastActionState {
  /**
   * The type of the toast.
   */
  type: string | undefined;
}

export interface ToastActionProps
  extends NativeButtonProps, BaseUIComponentProps<'button', ToastActionState> {}

export namespace ToastAction {
  export type State = ToastActionState;
  export type Props = ToastActionProps;
}
