// Port of packages/react/src/checkbox-group/CheckboxGroup.tsx
// Solid: props are read lazily (getters); the component's `ref` stays in the element props. The
// context value is a static object with getters. The element is rendered as the provider's child
// so its children resolve the context (PORTING.md).
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { createEffect, isStatic, omit, onCleanup, untrack } from 'solid-js';
import { useMergedRefs } from '../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../utils/directProps';
import { resolveClassName } from '../utils/resolveClassName';
import { resolveStyle } from '../utils/resolveStyle';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../base-utils/useControlled';
import { EMPTY_ARRAY } from '../base-utils/empty';
import { areArraysEqual } from '../base-utils/areArraysEqual';
import { useBaseUiId } from '../internals/useBaseUiId';
import { useRenderElement } from '../internals/useRenderElement';
import { CheckboxGroupContext } from './CheckboxGroupContext';
import type { FieldRootState } from '../field/root/FieldRoot';
import { isEligibleInput } from '../field/root/useFieldValidation';
import { useFieldRootContext } from '../internals/field-root-context/FieldRootContext';
import { useRegisterFieldControl } from '../internals/field-register-control/useRegisterFieldControl';
import { useLabelableContext } from '../internals/labelable-provider/LabelableContext';
import { useLabelableId } from '../internals/labelable-provider/useLabelableId';
import type { BaseUIComponentProps, HTMLProps } from '../internals/types';
import { fieldValidityMapping } from '../internals/field-constants/constants';
import { useCheckboxGroupParent } from './useCheckboxGroupParent';
import type { BaseUIChangeEventDetails } from '../internals/createBaseUIEventDetails';
import type { REASONS } from '../internals/reasons';
import { useFormContext } from '../internals/form-context/FormContext';
import { useValueChanged } from '../internals/useValueChanged';

/**
 * Provides a shared state to a series of checkboxes.
 *
 * Documentation: [Base UI Checkbox Group](https://base-ui.com/react/components/checkbox-group)
 */
export function CheckboxGroup(componentProps: CheckboxGroup.Props): JSX.Element {
  const fieldRootContext = useFieldRootContext();
  const { validation, setDirty } = fieldRootContext;
  const labelableContext = useLabelableContext();
  const { registerControlId, getDescriptionProps } = labelableContext;
  const { clearErrors, elementRef } = useFormContext();

  const disabled = () => (fieldRootContext.disabled || componentProps.disabled) ?? false;
  const defaultValue = untrack(() => componentProps.defaultValue) ?? (EMPTY_ARRAY as string[]);

  const [value, setValueUnwrapped] = useControlled({
    controlled: () => componentProps.value,
    default: defaultValue,
    name: 'CheckboxGroup',
    state: 'value',
  });

  const setValue = (v: string[], eventDetails: CheckboxGroup.ChangeEventDetails) => {
    componentProps.onValueChange?.(v, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    setValueUnwrapped(v);
  };

  const parent = useCheckboxGroupParent({
    get allValues() {
      return componentProps.allValues;
    },
    get value() {
      return value();
    },
    onValueChange: setValue,
  });

  // The group is the field's control and takes its name from `aria-labelledby`, so `Field.Label`
  // must not point `htmlFor` at one arbitrary checkbox inside the group.
  useLabelableId({ id: null });

  const id = useBaseUiId(() => componentProps.id as string | undefined);
  const getInputControl = validation.getInputControl;

  const controlRef: { current: HTMLElement | null } = {
    get current() {
      return getInputControl();
    },
  };

  const getFormValue = () => {
    // Solid: read like an event handler (untracked).
    const currentValue = untrack(value);
    const formElement = elementRef.current;
    if (!formElement) {
      return currentValue;
    }

    const successfulValues = new Set<string>();
    for (const [input, registration] of validation.registeredInputs) {
      if (
        registration.value !== undefined &&
        input.checked &&
        isEligibleInput(input, formElement)
      ) {
        successfulValues.add(registration.value);
      }
    }

    return currentValue.filter((inputValue) => successfulValues.has(inputValue));
  };

  useRegisterFieldControl(
    controlRef,
    id,
    value,
    getFormValue,
    () => !!fieldRootContext.name && !disabled(),
    () => fieldRootContext.name,
  );

  // Solid: the filled state is a source FieldRoot reads (upstream: `setFilled` from an effect).
  onCleanup(fieldRootContext.registerFilledSource(() => value().length > 0));

  useValueChanged(value, () => {
    // Solid: runs in an effect callback, so the latest values are read untracked.
    const currentValue = untrack(value);
    const fieldName = untrack(() => fieldRootContext.name);
    if (fieldName) {
      clearErrors(fieldName);
    }

    const initialValue = untrack(() => fieldRootContext.validityData.initialValue);
    const initialValueArray = Array.isArray(initialValue)
      ? (initialValue as readonly string[])
      : EMPTY_ARRAY;

    setDirty(!areArraysEqual(currentValue, initialValueArray));

    validation.change(currentValue);
  });

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: CheckboxGroupState = {
    get disabled() {
      return disabled();
    },
    get touched() {
      return fieldState.touched;
    },
    get dirty() {
      return fieldState.dirty;
    },
    get valid() {
      return fieldState.valid;
    },
    get filled() {
      return fieldState.filled;
    },
    get focused() {
      return fieldState.focused;
    },
  };

  const contextValue: CheckboxGroupContext = {
    get allValues() {
      return componentProps.allValues;
    },
    get value() {
      return value();
    },
    setValue,
    parent,
    get disabled() {
      return disabled();
    },
    validation,
    registerControlId,
  };

  const defaultProps = {
    get id() {
      return componentProps.id;
    },
    role: 'group',
    get 'aria-labelledby'() {
      return labelableContext.labelId;
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() => {
      if (directPath) {
        const describedProps = getDescriptionProps(componentProps as HTMLProps);
        const element = (
          <div
            id={componentProps.id}
            role="group"
            aria-labelledby={labelableContext.labelId}
            aria-describedby={describedProps['aria-describedby']}
            data-disabled={state.disabled ? '' : undefined}
            data-touched={state.touched ? '' : undefined}
            data-dirty={state.dirty ? '' : undefined}
            data-valid={state.valid === true ? '' : undefined}
            data-invalid={state.valid === false ? '' : undefined}
            data-filled={state.filled ? '' : undefined}
            data-focused={state.focused ? '' : undefined}
            class={resolveClassName(componentProps.class as any, state)}
            style={resolveStyle(componentProps.style as any, state)}
            ref={useMergedRefs<HTMLElement>(componentProps.ref as any, undefined) ?? undefined}
          >
            {componentProps.children}
          </div>
        ) as HTMLElement;
        spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
        return element;
      }
      const elementProps = omit(
        componentProps,
        'allValues',
        'class',
        'defaultValue',
        'disabled',
        'id',
        'onValueChange',
        'render',
        'value',
        'style',
      );
      return useRenderElement('div', componentProps, {
        state,
        props: [defaultProps, elementProps, getDescriptionProps],
        stateAttributesMapping: fieldValidityMapping,
      });
    });

  return <CheckboxGroupContext value={contextValue}>{renderElement()}</CheckboxGroupContext>;
}

const DIRECT_PROPS = createDirectProps(
  [
    'allValues',
    'class',
    'defaultValue',
    'disabled',
    'id',
    'onValueChange',
    'render',
    'value',
    'style',
    'ref',
    'children',
    // Merged into the bound value by `getDescriptionProps`.
    'aria-describedby',
  ],
  [
    'role',
    'aria-labelledby',
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
  ],
);

export interface CheckboxGroupState extends FieldRootState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
}

export interface CheckboxGroupProps extends BaseUIComponentProps<'div', CheckboxGroupState> {
  /**
   * Names of the checkboxes in the group that should be ticked.
   *
   * To render an uncontrolled checkbox group, use the `defaultValue` prop instead.
   */
  value?: string[] | undefined;
  /**
   * Names of the checkboxes in the group that should be initially ticked.
   *
   * To render a controlled checkbox group, use the `value` prop instead.
   */
  defaultValue?: string[] | undefined;
  /**
   * Event handler called when a checkbox in the group is ticked or unticked.
   * Provides the new value as an argument.
   */
  onValueChange?:
    ((value: string[], eventDetails: CheckboxGroupChangeEventDetails) => void) | undefined;
  /**
   * Names of all checkboxes in the group. Use this when creating a parent checkbox.
   */
  allValues?: string[] | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
}

export type CheckboxGroupChangeEventReason = typeof REASONS.none;
export type CheckboxGroupChangeEventDetails =
  BaseUIChangeEventDetails<CheckboxGroup.ChangeEventReason>;

export namespace CheckboxGroup {
  export type State = CheckboxGroupState;
  export type Props = CheckboxGroupProps;
  export type ChangeEventReason = CheckboxGroupChangeEventReason;
  export type ChangeEventDetails = CheckboxGroupChangeEventDetails;
}
