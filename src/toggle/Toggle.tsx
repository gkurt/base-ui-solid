// Port of packages/react/src/toggle/Toggle.tsx
// Solid: props and the group context are read lazily (getters); the component's `ref` attaches
// after the button ref, as upstream. The group context is fixed at setup, so the branch between the plain
// element and the `CompositeItem` is decided once (upstream: `enabled: !groupContext`).
// Solid-only: a native toggle without a `render` prop is rendered with each attribute bound
// directly and the user's other props spread separately (see `utils/directProps.ts`). Inside a
// group, it takes `useCompositeItem`'s props itself instead of rendering a `CompositeItem`.
import { createEffect, createMemo, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefsN } from '../base-utils/useMergedRefs';
import { makeEventPreventable } from '../merge-props';
import type { BaseUIEvent } from '../internals/types';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../utils/directProps';
import { resolveClassName } from '../utils/resolveClassName';
import { resolveStyle } from '../utils/resolveStyle';
import { useCompositeItem } from '../internals/composite/item/useCompositeItem';
import { useControlled } from '../base-utils/useControlled';
import { error } from '../base-utils/error';
import { useBaseUiId } from '../internals/useBaseUiId';
import { useRenderElement } from '../internals/useRenderElement';
import type { BaseUIComponentProps, NativeButtonProps } from '../internals/types';
import { useToggleGroupContext } from '../toggle-group/ToggleGroupContext';
import type { ToolbarRoot } from '../toolbar/root/ToolbarRoot';
import { useButton } from '../internals/use-button/useButton';
import { CompositeItem } from '../internals/composite/item/CompositeItem';
import { createChangeEventDetails } from '../internals/createBaseUIEventDetails';
import type { BaseUIChangeEventDetails } from '../internals/createBaseUIEventDetails';
import { REASONS } from '../internals/reasons';

/**
 * A two-state button that can be on or off.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Toggle](https://base-ui.com/react/components/toggle)
 */
export function Toggle<Value extends string>(componentProps: Toggle.Props<Value>): JSX.Element {
  const getElementProps = () =>
    omit(
      componentProps,
      'class',
      'defaultPressed',
      'disabled',
      'form', // never participates in form validation
      'onPressedChange',
      'pressed',
      'render',
      'type', // cannot change button type
      'value',
      'nativeButton',
      'style',
      'ref',
    );

  // `|| undefined` handles cases, where value is falsy (i.e. "")
  const value = useBaseUiId(() => componentProps.value || undefined);
  const groupContext = useToggleGroupContext<string>();

  const disabled = () => (componentProps.disabled || groupContext?.disabled) ?? false;

  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => [componentProps.value, groupContext?.isValueInitialized] as const,
      ([valueProp, isValueInitialized]) => {
        if (groupContext && valueProp === undefined && isValueInitialized) {
          error(
            'A `<Toggle>` component rendered in a `<ToggleGroup>` has no explicit `value` prop.',
            'This will cause issues between the Toggle Group and Toggle values.',
            'Provide the `<Toggle>` with a `value` prop matching the `<ToggleGroup>` values prop type.',
          );
        }
      },
    );
  }

  const [pressed, setPressedState] = useControlled({
    controlled: () => {
      if (groupContext) {
        const currentValue = value();
        return currentValue !== undefined && groupContext.value?.includes(currentValue) === true;
      }
      return componentProps.pressed;
    },
    default: untrack(() => componentProps.defaultPressed ?? false),
    name: 'Toggle',
    state: 'pressed',
  });

  const native = () => componentProps.nativeButton ?? true;
  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } =
    useButton({
      get disabled() {
        return disabled();
      },
      get native() {
        return native();
      },
    });

  const state: ToggleState = {
    get disabled() {
      return disabled();
    },
    get pressed() {
      return pressed();
    },
  };

  // Upstream order `[buttonRef, forwardedRef]`: the forwarded ref attaches last (an outer
  // composite item's registration must win), so it is taken out of the element props.
  const refs = [buttonRef, untrack(() => componentProps.ref)] as any[];
  const handleClick = (event: MouseEvent) => {
    const nextPressed = !untrack(pressed);
    const details = createChangeEventDetails(REASONS.none, event);

    // `onPressedChange` runs before the group commits so that canceling here
    // can also veto the group value change, which shares this `details` object.
    componentProps.onPressedChange?.(nextPressed, details);

    if (details.isCanceled) {
      return;
    }

    const currentValue = untrack(value);
    if (currentValue) {
      groupContext?.setGroupValue?.(currentValue, nextPressed, details);
    }

    if (details.isCanceled) {
      return;
    }

    setPressedState(nextPressed);
  };
  const getProps = () => [
    {
      get 'aria-pressed'() {
        return pressed();
      },
      onClick: handleClick,
    },
    getElementProps(),
    getButtonProps,
  ];

  // A disabled toggle is natively disabled and cannot hold roving focus.
  // Toolbar reads this metadata to compute its `disabledIndices`.
  const itemMetadata = groupContext
    ? createMemo<ToolbarRoot.ItemMetadata>(() => ({
        disabled: disabled(),
        focusableWhenDisabled: false,
      }))
    : undefined;

  // Solid-only: see the header. `nativeButton={false}` keeps the merged path (it adds `role`).
  const otherKeys = getOtherPropKeys(componentProps, TOGGLE_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    untrack(native)
  ) {
    const composite = itemMetadata
      ? useCompositeItem({
          get metadata() {
            return itemMetadata();
          },
        })
      : undefined;
    const compositeProps = composite?.compositeProps as
      | { tabindex: number; onFocus: () => void; onMouseMove: () => void }
      | undefined;
    const userHandler = (key: string) => (componentProps as Record<string, any>)[key];
    // The user's handler first, then the toggle's (or the composite item's), skipped once the
    // user's calls `preventBaseUIHandler()`, as `mergeProps` chains them.
    const chain =
      (key: string, handler?: (event: any) => void) => (event: BaseUIEvent<any>) => {
        makeEventPreventable(event);
        userHandler(key)?.(event);
        if (handler && !event.baseUIHandlerPrevented) {
          handler(event);
        }
      };
    const buttonHandlers = getButtonEventHandlers({
      onClick: chain('onClick', handleClick),
      onKeyDown: (event) => userHandler('onKeyDown')?.(event),
      onMouseDown: chain('onMouseDown'),
      onKeyUp: (event) => userHandler('onKeyUp')?.(event),
      onPointerDown: chain('onPointerDown'),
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
    // The composite ref attaches first, then upstream's `[buttonRef, forwardedRef]`.
    const ref = useMergedRefsN<HTMLElement>([composite?.compositeRef, ...refs]);
    const element = (
      <button
        type="button"
        aria-pressed={pressed() ? 'true' : 'false'}
        // The composite item's `tabindex` wins over the button's.
        tabindex={compositeProps ? compositeProps.tabindex : focusableWhenDisabledProps.tabindex}
        aria-disabled={ariaValue(focusableWhenDisabledProps['aria-disabled'])}
        disabled={focusableWhenDisabledProps.disabled}
        data-pressed={pressed() ? '' : undefined}
        data-disabled={disabled() ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={ref!}
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
        onFocus={chain('onFocus', compositeProps?.onFocus)}
        onMouseMove={chain('onMouseMove', compositeProps?.onMouseMove)}
      >
        {componentProps.children}
      </button>
    ) as HTMLButtonElement;
    spreadOtherProps(element, componentProps, otherKeys, TOGGLE_DIRECT_PROPS);
    return element;
  }

  if (!itemMetadata) {
    return useRenderElement<ToggleState, HTMLElement, 'button'>('button', componentProps, {
      state,
      ref: refs,
      props: getProps(),
    });
  }

  return (
    <CompositeItem
      tag="button"
      render={componentProps.render}
      class={componentProps.class}
      style={componentProps.style}
      metadata={itemMetadata()}
      state={state}
      refs={refs}
      props={getProps()}
    />
  );
}

const TOGGLE_DIRECT_PROPS = createDirectProps(
  // The props the toggle reads itself (`form` and `type` are dropped, as upstream does).
  [
    'class',
    'defaultPressed',
    'disabled',
    'form',
    'onPressedChange',
    'pressed',
    'render',
    'type',
    'value',
    'nativeButton',
    'style',
    'ref',
    'children',
    // Chained with the toggle's, the composite item's and the button's handlers, as the merged
    // path does.
    'onClick',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
    'onMouseDown',
    'onFocus',
    'onMouseMove',
  ],
  // The attributes the toggle binds itself.
  ['role', 'aria-pressed', 'aria-disabled', 'tabindex', 'tabIndex', 'data-pressed', 'data-disabled'],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

export interface ToggleState {
  /**
   * Whether the toggle is currently pressed.
   */
  pressed: boolean;
  /**
   * Whether the toggle should ignore user interaction.
   */
  disabled: boolean;
}

export interface ToggleProps<Value extends string>
  extends NativeButtonProps, BaseUIComponentProps<'button', ToggleState> {
  /**
   * Whether the toggle button is currently pressed.
   * This is the controlled counterpart of `defaultPressed`.
   */
  pressed?: boolean | undefined;
  /**
   * Whether the toggle button is currently pressed.
   * This is the uncontrolled counterpart of `pressed`.
   * @default false
   */
  defaultPressed?: boolean | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Callback fired when the pressed state is changed.
   */
  onPressedChange?:
    ((pressed: boolean, eventDetails: Toggle.ChangeEventDetails) => void) | undefined;
  /**
   * A unique string that identifies the toggle when used
   * inside a toggle group.
   */
  value?: Value | undefined;
}

export type ToggleChangeEventReason = typeof REASONS.none;

export type ToggleChangeEventDetails = BaseUIChangeEventDetails<Toggle.ChangeEventReason>;

export namespace Toggle {
  export type State = ToggleState;
  export type Props<TValue extends string = string> = ToggleProps<TValue>;
  export type ChangeEventReason = ToggleChangeEventReason;
  export type ChangeEventDetails = ToggleChangeEventDetails;
}
