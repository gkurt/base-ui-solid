// Port of packages/react/src/radio-group/RadioGroup.tsx
// Solid:
// - props are read lazily (getters); the component's `ref` stays in the element props. The context
//   value is a static object with getters.
// - `onBlur` relies on React's bubbling: it becomes `onFocusOut` (PORTING.md).
// - `onKeyDownCapture` has no Solid counterpart: a native capture listener is attached to the
//   element (React-tree portal propagation is lost).
import {
  createEffect,
  createMemo,
  merge,
  omit,
  onCleanup,
  runWithOwner,
  untrack,
  type Accessor,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../base-utils/useControlled';
import { useMergedRefs } from '../base-utils/useMergedRefs';
import { contains } from '../base-utils/shadowDom';
import { signal } from '../base-utils/signal';
import type { BaseUIComponentProps, HTMLProps } from '../internals/types';
import { useBaseUiId } from '../internals/useBaseUiId';
import { SHIFT } from '../internals/composite/composite';
import { CompositeRoot } from '../internals/composite/root/CompositeRoot';
import { useFieldRootContext } from '../internals/field-root-context/FieldRootContext';
import { useRegisterFieldControl } from '../internals/field-register-control/useRegisterFieldControl';
import { fieldValidityMapping } from '../internals/field-constants/constants';
import type { FieldRootState } from '../field/root/FieldRoot';
import { isEligibleInput } from '../field/root/useFieldValidation';
import { useFieldsetRootContext } from '../fieldset/root/FieldsetRootContext';
import { useFormContext } from '../internals/form-context/FormContext';
import { useLabelableContext } from '../internals/labelable-provider/LabelableContext';
import { useValueChanged } from '../internals/useValueChanged';
import { mergeProps } from '../merge-props';
import { RadioGroupContext } from './RadioGroupContext';
import type { BaseUIChangeEventDetails } from '../internals/createBaseUIEventDetails';
import type { REASONS } from '../internals/reasons';

type RefProp<T> = ((instance: T) => void) | { current: T | null } | undefined;
type InputRefCallback = ((instance: HTMLInputElement | null) => void) | null;

const MODIFIER_KEYS = [SHIFT];

/**
 * Provides shared state to a series of radio buttons.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Radio Group](https://base-ui.com/react/components/radio-group)
 */
export function RadioGroup<Value>(componentProps: RadioGroup.Props<Value>): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'disabled',
    'readOnly',
    'required',
    'onValueChange',
    'value',
    'defaultValue',
    'form',
    'name',
    'inputRef',
    'id',
    'style',
  );

  const fieldRootContext = useFieldRootContext();
  const {
    setTouched: setFieldTouched,
    setFocused,
    validation,
    setDirty,
    setFilled,
  } = fieldRootContext;
  const labelableContext = useLabelableContext();
  const { clearErrors, elementRef } = useFormContext();
  const fieldsetContext = useFieldsetRootContext(true);

  const disabled = () => fieldRootContext.disabled || componentProps.disabled;
  const name = () => fieldRootContext.name ?? componentProps.name;
  const id = useBaseUiId(() => componentProps.id as string | undefined);

  const [checkedValue, setCheckedValueUnwrapped] = useControlled<Value>({
    controlled: () => componentProps.value,
    default: untrack(() => componentProps.defaultValue),
    name: 'RadioGroup',
    state: 'value',
  });
  const [touched, setTouched] = signal(false);

  const setCheckedValue = (value: Value, eventDetails: RadioGroup.ChangeEventDetails) => {
    componentProps.onValueChange?.(value, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    setCheckedValueUnwrapped(value);
  };

  const getInputControl = validation.getInputControl;
  const controlRef: { current: HTMLElement | null } = {
    get current() {
      return getInputControl();
    },
  };
  const groupInputRef = { current: null as HTMLInputElement | null };
  const firstEnabledInputRef = { current: null as HTMLInputElement | null };
  // Solid: `useMergedRefs` keeps no state between calls, so a changed `inputRef` gets a new merged
  // ref here and the previously applied one is detached explicitly (upstream's merged ref shares
  // one fork whose cleanup runs when the new callback is applied). The fork is made without an
  // owner, so a re-run of the memo doesn't clear refs the input is about to be re-applied to; the
  // last applied one is detached on unmount below.
  const mergedInputRef = createMemo(() => {
    const inputRef = componentProps.inputRef as RefProp<HTMLInputElement>;
    return runWithOwner(null, () => useMergedRefs<HTMLInputElement>(groupInputRef, inputRef));
  }) as Accessor<InputRefCallback>;
  const lastAppliedInputRef = { current: null as InputRefCallback };
  // Solid: React calls the applied ref with `null` on unmount.
  onCleanup(() => {
    lastAppliedInputRef.current?.(null);
    lastAppliedInputRef.current = null;
  });

  // Only forwards the public `inputRef` and tracks the current representative for that forwarding.
  // The registry (`validation.registeredInputs`) is authoritative for validation and form-value
  // projection, so the group must not write `validation.inputRef`: a stale, unmounted radio left
  // there would become the Field's fallback once the registry empties and keep blocking submission.
  const setInputRef = (hiddenInput: HTMLInputElement | null) => {
    const currentMergedInputRef = untrack(mergedInputRef);
    if (
      groupInputRef.current === hiddenInput &&
      lastAppliedInputRef.current === currentMergedInputRef
    ) {
      return;
    }

    // Solid: detach the previously applied merged ref (see above).
    const previousMergedInputRef = lastAppliedInputRef.current;
    if (previousMergedInputRef && previousMergedInputRef !== currentMergedInputRef) {
      previousMergedInputRef(null);
    }

    lastAppliedInputRef.current = currentMergedInputRef;
    void currentMergedInputRef?.(hiddenInput);
  };

  createEffect(mergedInputRef, () => {
    setInputRef(groupInputRef.current);
  });

  const registerInputRef = (input: HTMLInputElement | null) => {
    if (!input) {
      return undefined;
    }

    if (!input.disabled) {
      if (!firstEnabledInputRef.current) {
        firstEnabledInputRef.current = input;
      }

      const currentInput = groupInputRef.current;
      if (input.checked || currentInput == null || currentInput.disabled) {
        setInputRef(input);
      }
    }

    // Detach when this input unmounts while still forwarded, so consumers don't
    // keep holding a disconnected node. The input may have become the forwarded
    // one after attach (via the re-registration effect), so always return this.
    return () => {
      if (firstEnabledInputRef.current === input) {
        firstEnabledInputRef.current = null;
      }
      if (groupInputRef.current === input) {
        setInputRef(null);
      }
    };
  };

  const getFormValue = () => {
    // Solid: read like an event handler (untracked).
    const currentCheckedValue = untrack(checkedValue);
    const formElement = elementRef.current;
    if (!formElement) {
      return currentCheckedValue ?? null;
    }

    for (const input of validation.registeredInputs.keys()) {
      if (input.checked && isEligibleInput(input, formElement)) {
        return currentCheckedValue ?? null;
      }
    }

    return null;
  };

  useRegisterFieldControl(
    controlRef,
    id,
    () => checkedValue() ?? null,
    getFormValue,
    () => !disabled(),
    () => componentProps.name,
  );

  useValueChanged(checkedValue, () => {
    // Solid: runs in an effect callback, so the latest values are read untracked.
    const currentCheckedValue = untrack(checkedValue);
    clearErrors(untrack(name));

    setDirty(
      currentCheckedValue !== untrack(() => fieldRootContext.validityData.initialValue),
    );
    setFilled(currentCheckedValue != null);

    validation.change(currentCheckedValue);

    const fallbackInput = firstEnabledInputRef.current;
    if (currentCheckedValue == null && fallbackInput && !fallbackInput.disabled) {
      setInputRef(fallbackInput);
    }
  });

  const ariaLabelledby = () => labelableContext.labelId ?? fieldsetContext?.legendId;

  const state: RadioGroupState = merge(fieldRootContext.state, {
    get disabled() {
      return disabled() ?? false;
    },
    get required() {
      return componentProps.required ?? false;
    },
    get readOnly() {
      return componentProps.readOnly ?? false;
    },
  }) as RadioGroupState;

  const contextValue: RadioGroupContext<Value> = {
    get checkedValue() {
      return checkedValue();
    },
    get disabled() {
      return disabled();
    },
    get form() {
      return componentProps.form;
    },
    validation,
    get name() {
      return name();
    },
    get readOnly() {
      return componentProps.readOnly;
    },
    registerInputRef,
    get required() {
      return componentProps.required;
    },
    setCheckedValue,
    setTouched,
    get touched() {
      return touched();
    },
  };

  // Solid: `onKeyDownCapture` -> a native capture listener (see the header).
  let capturedElement: HTMLElement | null = null;
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key.startsWith('Arrow')) {
      setTouched(true);
    }
  };
  const keyDownCaptureRef = (element: HTMLElement | null) => {
    capturedElement?.removeEventListener('keydown', onKeyDownCapture, true);
    capturedElement = element;
    element?.addEventListener('keydown', onKeyDownCapture, true);
  };
  onCleanup(() => keyDownCaptureRef(null));

  const defaultProps = {
    get id() {
      return componentProps.id;
    },
    role: 'radiogroup',
    get 'aria-required'() {
      return componentProps.required || undefined;
    },
    get 'aria-disabled'() {
      return disabled() || undefined;
    },
    get 'aria-readonly'() {
      return componentProps.readOnly || undefined;
    },
    get 'aria-labelledby'() {
      return ariaLabelledby();
    },
    onFocusOut(event: FocusEvent & { currentTarget: HTMLElement }) {
      if (!contains(event.currentTarget, event.relatedTarget as Element | null)) {
        setTouched(false);
        setFieldTouched(true);
        setFocused(false);

        if (untrack(() => fieldRootContext.validationMode) === 'onBlur') {
          validation.commit(untrack(checkedValue));
        }
      }
    },
  };

  return (
    <RadioGroupContext value={contextValue}>
      <CompositeRoot
        render={componentProps.render}
        class={componentProps.class}
        style={componentProps.style}
        state={state}
        props={[
          defaultProps,
          elementProps,
          // Solid: `getValidationProps` copies the props it receives into a memo, which would
          // re-create `children` whenever a prop changes, so they skip the copy.
          (props: HTMLProps) =>
            mergeProps(
              validation.getValidationProps(
                () => disabled() ?? false,
                omit(props, 'children'),
              ),
              {
                get children() {
                  return props.children;
                },
              },
            ),
        ]}
        refs={[keyDownCaptureRef]}
        stateAttributesMapping={fieldValidityMapping}
        enableHomeAndEndKeys={false}
        modifierKeys={MODIFIER_KEYS}
      />
    </RadioGroupContext>
  );
}

export interface RadioGroupState extends FieldRootState {
  /**
   * Whether the user should be unable to select a different radio button in the group.
   */
  readOnly: boolean;
  /**
   * Whether the user must tick a radio button within the group before submitting a form.
   */
  required: boolean;
}

export interface RadioGroupProps<Value = any> extends Omit<
  BaseUIComponentProps<'div', RadioGroupState>,
  'value'
> {
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether the user should be unable to select a different radio button in the group.
   * @default false
   */
  readOnly?: boolean | undefined;
  /**
   * Whether the user must choose a value before submitting a form.
   * @default false
   */
  required?: boolean | undefined;
  /**
   * Identifies the field when a form is submitted.
   */
  name?: string | undefined;
  /**
   * Identifies the form that owns the radio inputs.
   * Useful when the radio group is rendered outside the form.
   */
  form?: string | undefined;
  /**
   * The controlled value of the radio item that should be currently selected.
   *
   * To render an uncontrolled radio group, use the `defaultValue` prop instead.
   */
  value?: Value | undefined;
  /**
   * The uncontrolled value of the radio button that should be initially selected.
   *
   * To render a controlled radio group, use the `value` prop instead.
   */
  defaultValue?: Value | undefined;
  /**
   * Callback fired when the value changes.
   */
  onValueChange?: ((value: Value, eventDetails: RadioGroup.ChangeEventDetails) => void) | undefined;
  /**
   * A ref to access the hidden input element.
   */
  inputRef?:
    | ((instance: HTMLInputElement) => void)
    | { current: HTMLInputElement | null }
    | undefined;
}

export type RadioGroupChangeEventReason = typeof REASONS.none;

export type RadioGroupChangeEventDetails = BaseUIChangeEventDetails<RadioGroup.ChangeEventReason>;

export namespace RadioGroup {
  export type State = RadioGroupState;
  export type Props<TValue = any> = RadioGroupProps<TValue>;
  export type ChangeEventReason = RadioGroupChangeEventReason;
  export type ChangeEventDetails = RadioGroupChangeEventDetails;
}
