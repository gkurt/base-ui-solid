// Port of packages/react/src/toggle/Toggle.tsx
// Solid: props and the group context are read lazily (getters); the component's `ref` attaches
// after the button ref, as upstream. The group context is fixed at setup, so the branch between the plain
// element and the `CompositeItem` is decided once (upstream: `enabled: !groupContext`).
import { createEffect, createMemo, omit, untrack } from 'solid-js';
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
export function Toggle<Value extends string>(componentProps: Toggle.Props<Value>) {
  const elementProps = omit(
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

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return componentProps.nativeButton ?? true;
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
  const refs = [buttonRef, componentProps.ref] as any[];
  const props = [
    {
      get 'aria-pressed'() {
        return pressed();
      },
      onClick(event: MouseEvent) {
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
      },
    },
    elementProps,
    getButtonProps,
  ];

  if (!groupContext) {
    return useRenderElement<ToggleState, HTMLElement, 'button'>('button', componentProps, {
      state,
      ref: refs,
      props,
    });
  }

  // A disabled toggle is natively disabled and cannot hold roving focus.
  // Toolbar reads this metadata to compute its `disabledIndices`.
  const itemMetadata = createMemo<ToolbarRoot.ItemMetadata>(() => ({
    disabled: disabled(),
    focusableWhenDisabled: false,
  }));

  return (
    <CompositeItem
      tag="button"
      render={componentProps.render}
      class={componentProps.class}
      style={componentProps.style}
      metadata={itemMetadata()}
      state={state}
      refs={refs}
      props={props}
    />
  );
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
