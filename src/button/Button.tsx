// Port of packages/react/src/button/Button.tsx
// Solid: props are read lazily (getters); the component's `ref` stays in the element props.
// Solid-only: a native button without a `render` prop is rendered with each attribute bound
// directly and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import { useButton } from '../internals/use-button/useButton';
import { useRenderElement } from '../internals/useRenderElement';
import type { BaseUIComponentProps, BaseUIEvent, NativeButtonProps } from '../internals/types';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../utils/directProps';
import { useMergedRefs } from '../base-utils/useMergedRefs';
import { makeEventPreventable } from '../merge-props';
import { resolveClassName } from '../utils/resolveClassName';
import { resolveStyle } from '../utils/resolveStyle';

/**
 * A button component that can be used to trigger actions.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Button](https://base-ui.com/react/components/button)
 */
export function Button(componentProps: Button.Props) {
  // Solid: `disabled` is typed as a boolean attribute, where `''` also means `true`.
  const disabled = () => componentProps.disabled === '' || (componentProps.disabled ?? false);
  const native = () => componentProps.nativeButton ?? true;

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } =
    useButton({
      get disabled() {
        return disabled();
      },
      get focusableWhenDisabled() {
        return componentProps.focusableWhenDisabled ?? false;
      },
      get native() {
        return native();
      },
    });

  const state: ButtonState = {
    get disabled() {
      return disabled();
    },
  };

  // Solid-only: see the header. `nativeButton={false}` keeps the merged path (it adds `role`).
  const otherKeys = getOtherPropKeys(componentProps, BUTTON_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    untrack(native)
  ) {
    const props = componentProps as Record<string, any>;
    // The user's handlers, preventable as `mergeProps` makes them, wrapped by the button's.
    const user = (key: string) => (event: BaseUIEvent<Event>) => {
      makeEventPreventable(event);
      props[key]?.(event);
    };
    const handlers = getButtonEventHandlers({
      onClick: user('onClick'),
      onMouseDown: user('onMouseDown'),
      onKeyDown: (event) => props.onKeyDown?.(event),
      onKeyUp: (event) => props.onKeyUp?.(event),
      onPointerDown: user('onPointerDown'),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers, so its
    // `onKeyDown` runs first.
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<KeyboardEvent>);
      focusableWhenDisabledProps.onKeyDown(event);
      if (!event.baseUIHandlerPrevented) {
        handlers.onKeyDown(event);
      }
    };
    const element = (
      <button
        // Upstream's default element is `type="button"`; a `type` prop replaces it.
        type={(props.type ?? 'button') as any}
        tabindex={focusableWhenDisabledProps.tabindex}
        aria-disabled={ariaValue(focusableWhenDisabledProps['aria-disabled'])}
        disabled={focusableWhenDisabledProps.disabled}
        data-disabled={disabled() ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, buttonRef)!}
        onClick={handlers.onClick}
        onMouseDown={handlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={handlers.onKeyUp}
        onPointerDown={handlers.onPointerDown}
      >
        {componentProps.children}
      </button>
    ) as HTMLButtonElement;
    spreadOtherProps(element, componentProps, otherKeys, BUTTON_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'disabled',
    'focusableWhenDisabled',
    'nativeButton',
    'style',
  );

  return useRenderElement<ButtonState, HTMLElement, 'button'>('button', componentProps, {
    state,
    ref: [buttonRef],
    props: [elementProps, getButtonProps],
  });
}

const BUTTON_DIRECT_PROPS = createDirectProps(
  // The props the button reads itself.
  [
    'render',
    'class',
    'disabled',
    'focusableWhenDisabled',
    'nativeButton',
    'style',
    'ref',
    'children',
    'type',
    // Wrapped by the button's handlers, as the merged path does.
    'onClick',
    'onMouseDown',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
  ],
  // The attributes the button binds itself.
  ['role', 'tabindex', 'tabIndex', 'aria-disabled', 'data-disabled'],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

export interface ButtonState {
  /**
   * Whether the button should ignore user interaction.
   */
  disabled: boolean;
}

export interface ButtonProps
  extends NativeButtonProps, BaseUIComponentProps<'button', ButtonState> {
  /**
   * Whether the button should be focusable when disabled.
   * @default false
   */
  focusableWhenDisabled?: boolean | undefined;
}

export namespace Button {
  export type State = ButtonState;
  export type Props = ButtonProps;
}
