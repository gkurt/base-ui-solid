// Port of packages/react/src/toggle-group/ToggleGroup.tsx
// Solid: props are read lazily (getters); the component's `ref` stays in the element props. The
// context value is a static object with getters. The toolbar context is fixed at setup, so the
// branch between the plain element and the `CompositeRoot` is decided once (upstream:
// `enabled: Boolean(toolbarContext)`); the plain element is rendered as the provider's child so
// its children resolve the context (PORTING.md).
import { omit, untrack } from 'solid-js';
import { useControlled } from '../base-utils/useControlled';
import { EMPTY_ARRAY } from '../base-utils/empty';
import { useRenderElement } from '../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps, Orientation } from '../internals/types';
import { CompositeRoot } from '../internals/composite/root/CompositeRoot';
import { useToolbarRootContext } from '../toolbar/root/ToolbarRootContext';
import { useToolbarGroupContext } from '../toolbar/group/ToolbarGroupContext';
import { ToggleGroupContext } from './ToggleGroupContext';
import type { BaseUIChangeEventDetails } from '../internals/createBaseUIEventDetails';
import type { REASONS } from '../internals/reasons';

/**
 * Provides a shared state to a series of toggle buttons.
 *
 * Documentation: [Base UI Toggle Group](https://base-ui.com/react/components/toggle-group)
 */
export function ToggleGroup<Value extends string>(componentProps: ToggleGroup.Props<Value>) {
  const elementProps = omit(
    componentProps,
    'defaultValue',
    'disabled',
    'loopFocus',
    'onValueChange',
    'orientation',
    'multiple',
    'value',
    'class',
    'render',
    'style',
  );

  const toolbarContext = useToolbarRootContext(true);
  const toolbarGroupContext = useToolbarGroupContext();

  // Use the raw prop to distinguish an omitted value from the empty default.
  const isValueInitialized = () =>
    componentProps.value !== undefined || componentProps.defaultValue !== undefined;

  const disabled = () =>
    toolbarContext?.disabled || toolbarGroupContext?.disabled || (componentProps.disabled ?? false);
  const orientation = () => componentProps.orientation ?? 'horizontal';
  const multiple = () => componentProps.multiple ?? false;

  const [groupValue, setValueState] = useControlled<readonly Value[]>({
    controlled: () => componentProps.value,
    default: untrack(() => componentProps.defaultValue) ?? EMPTY_ARRAY,
    name: 'ToggleGroup',
    state: 'value',
  });

  const setGroupValue = (
    newValue: Value,
    nextPressed: boolean,
    eventDetails: BaseUIChangeEventDetails<typeof REASONS.none>,
  ) => {
    // Solid: read like an event handler (untracked).
    const currentValue = untrack(groupValue);
    let newGroupValue: Value[];
    if (untrack(multiple)) {
      newGroupValue = currentValue.slice();
      if (nextPressed) {
        newGroupValue.push(newValue);
      } else {
        newGroupValue.splice(currentValue.indexOf(newValue), 1);
      }
    } else {
      newGroupValue = nextPressed ? [newValue] : [];
    }

    componentProps.onValueChange?.(newGroupValue, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    setValueState(newGroupValue);
  };

  const state: ToggleGroupState = {
    get disabled() {
      return disabled();
    },
    get multiple() {
      return multiple();
    },
    get orientation() {
      return orientation();
    },
  };

  const contextValue: ToggleGroupContext<Value> = {
    get disabled() {
      return disabled();
    },
    setGroupValue,
    get value() {
      return groupValue();
    },
    get isValueInitialized() {
      return isValueInitialized();
    },
  };

  const defaultProps: HTMLProps = {
    role: 'group',
  };

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() =>
      useRenderElement('div', componentProps, {
        state,
        props: [defaultProps, elementProps],
      }),
    );

  return (
    <ToggleGroupContext value={contextValue}>
      {toolbarContext ? (
        renderElement()
      ) : (
        <CompositeRoot
          render={componentProps.render}
          class={componentProps.class}
          style={componentProps.style}
          state={state}
          props={[defaultProps, elementProps]}
          loopFocus={componentProps.loopFocus ?? true}
          enableHomeAndEndKeys
          orientation={orientation()}
        />
      )}
    </ToggleGroupContext>
  );
}

export interface ToggleGroupState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * When `false` only one item in the group can be pressed. If any item in
   * the group becomes pressed, the others will become unpressed.
   * When `true` multiple items can be pressed.
   * @default false
   */
  multiple: boolean;
  /**
   * The orientation of the toggle group.
   */
  orientation: Orientation;
}

export interface ToggleGroupProps<Value extends string> extends BaseUIComponentProps<
  'div',
  ToggleGroupState
> {
  /**
   * The pressed state of the toggle group represented by an array of
   * the values of all pressed toggle buttons.
   * This is the controlled counterpart of `defaultValue`.
   */
  value?: readonly Value[] | undefined;
  /**
   * The pressed state of the toggle group represented by an array of
   * the values of all pressed toggle buttons.
   * This is the uncontrolled counterpart of `value`.
   */
  defaultValue?: readonly Value[] | undefined;
  /**
   * Callback fired when the pressed states of the toggle group changes.
   */
  onValueChange?:
    ((groupValue: Value[], eventDetails: ToggleGroup.ChangeEventDetails) => void) | undefined;
  /**
   * Whether the toggle group should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * @default 'horizontal'
   */
  orientation?: Orientation | undefined;
  /**
   * Whether to loop keyboard focus back to the first item
   * when the end of the list is reached while using the arrow keys.
   * @default true
   */
  loopFocus?: boolean | undefined;
  /**
   * When `false` only one item in the group can be pressed. If any item in
   * the group becomes pressed, the others will become unpressed.
   * When `true` multiple items can be pressed.
   * @default false
   */
  multiple?: boolean | undefined;
}

export type ToggleGroupChangeEventReason = typeof REASONS.none;

export type ToggleGroupChangeEventDetails = BaseUIChangeEventDetails<ToggleGroup.ChangeEventReason>;

export namespace ToggleGroup {
  export type State = ToggleGroupState;
  export type Props<Value extends string = string> = ToggleGroupProps<Value>;
  export type ChangeEventReason = ToggleGroupChangeEventReason;
  export type ChangeEventDetails = ToggleGroupChangeEventDetails;
}
