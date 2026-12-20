// Port of packages/react/src/dialog/close/DialogClose.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The click
// handler reads the open state when it runs.
// Solid-only: without a `render` prop the button is rendered with its attributes bound directly and
// the user's other props spread separately (see `utils/directProps.ts`); its handlers are chained
// as the merged path's `mergeProps` chains them.
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { makeEventPreventable } from '../../merge-props';
import type { BaseUIEvent } from '../../internals/types';
import { useDialogRootContext } from '../root/DialogRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { useButton } from '../../internals/use-button';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

/**
 * A button that closes the dialog.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Dialog](https://base-ui.com/react/components/dialog)
 */
export function DialogClose(componentProps: DialogClose.Props): JSX.Element {
  const disabled = () => componentProps.disabled || false;

  const store = useDialogRootContext();

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  const state: DialogCloseState = {
    get disabled() {
      return disabled();
    },
  };

  function handleClick(event: MouseEvent) {
    if (store.select('open')) {
      store.setOpen(false, createChangeEventDetails(REASONS.closePress, event));
    }
  }

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const props = componentProps as Record<string, any>;
    // `getButtonProps` reads `native` once, when it is called.
    const native = untrack(() => componentProps.nativeButton ?? true);
    const buttonHandlers = getButtonEventHandlers({
      // The user's handler runs first and can skip the close with `preventBaseUIHandler()`.
      onClick(event: BaseUIEvent<MouseEvent>) {
        makeEventPreventable(event);
        props.onClick?.(event);
        if (!event.baseUIHandlerPrevented) {
          handleClick(event);
        }
      },
      onMouseDown: (event) => props.onMouseDown?.(event),
      onKeyDown: (event) => props.onKeyDown?.(event),
      onKeyUp: (event) => props.onKeyUp?.(event),
      onPointerDown: (event) => props.onPointerDown?.(event),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers, so its
    // `onKeyDown` runs first.
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<KeyboardEvent>);
      focusableWhenDisabledProps.onKeyDown(event);
      if (!event.baseUIHandlerPrevented) {
        buttonHandlers.onKeyDown(event);
      }
    };
    const ariaDisabled = () => focusableWhenDisabledProps['aria-disabled'];
    const element = (
      <button
        type="button"
        role={native ? undefined : 'button'}
        tabindex={focusableWhenDisabledProps.tabindex}
        disabled={focusableWhenDisabledProps.disabled}
        aria-disabled={ariaDisabled() === undefined ? undefined : ariaDisabled() ? 'true' : 'false'}
        data-disabled={disabled() ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, buttonRef)!}
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
      >
        {componentProps.children}
      </button>
    ) as HTMLElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style', 'disabled', 'nativeButton');
  return useRenderElement<DialogCloseState, HTMLElement, 'button'>('button', componentProps, {
    state,
    ref: [buttonRef],
    props: [{ onClick: handleClick }, elementProps, getButtonProps],
  });
}

const DIRECT_PROPS = createDirectProps(
  // The props the component reads itself, and the handlers chained with the button's.
  [
    'render',
    'class',
    'style',
    'disabled',
    'nativeButton',
    'ref',
    'children',
    'onClick',
    'onMouseDown',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
  ],
  // The attributes the component binds itself.
  ['type', 'role', 'tabindex', 'tabIndex', 'aria-disabled', 'data-disabled'],
);

export interface DialogCloseProps
  extends NativeButtonProps, BaseUIComponentProps<'button', DialogCloseState> {}

export interface DialogCloseState {
  /**
   * Whether the button is currently disabled.
   */
  disabled: boolean;
}

export namespace DialogClose {
  export type Props = DialogCloseProps;
  export type State = DialogCloseState;
}
