// Port of packages/react/src/checkbox-group/CheckboxGroup.tsx
// Solid: props are read lazily (getters); the component's `ref` stays in the element props. The
// context value is a static object with getters. The element is rendered as the provider's child
// so its children resolve the context (PORTING.md).
import { createEffect, merge, omit, onCleanup, untrack } from 'solid-js';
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

  const state: CheckboxGroupState = merge(fieldRootContext.state, {
    get disabled() {
      return disabled();
    },
  }) as CheckboxGroupState;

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

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() =>
      useRenderElement('div', componentProps, {
        state,
        props: [defaultProps, elementProps, getDescriptionProps],
        stateAttributesMapping: fieldValidityMapping,
      }),
    );

  return <CheckboxGroupContext value={contextValue}>{renderElement()}</CheckboxGroupContext>;
}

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
