// Port of packages/react/src/otp-field/root/OTPFieldRoot.tsx
// Solid:
// - Props are read lazily; `state` and the context value are objects with getters, and the
//   element renders inside the providers so the parts resolve the context.
// - `useValueAsRef(value)` becomes a `{ current }` getter reading the value untracked: like
//   upstream's ref, it lags a write until the next flush.
// - The hidden input's React `onChange` becomes `onInput` (Solid binds native events) and
//   `event.nativeEvent` is the event itself. The hidden input renders inside `<Show>`.
// - React-only: `SafeReact.captureOwnerStack` (no owner stacks in Solid).
import { createEffect, createMemo, merge, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { clamp } from '../../base-utils/clamp';
import { useControlled } from '../../base-utils/useControlled';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { signal } from '../../base-utils/signal';
import { visuallyHiddenInput, visuallyHiddenInputPinned } from '../../base-utils/visuallyHidden';
import { warn } from '../../base-utils/warn';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement, contains } from '../../base-utils/shadowDom';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useRegisterFieldControl } from '../../internals/field-register-control/useRegisterFieldControl';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { useFormContext } from '../../internals/form-context/FormContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { useAriaLabelledBy } from '../../internals/labelable-provider/useAriaLabelledBy';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { useRenderElement } from '../../internals/useRenderElement';
import { useValueChanged } from '../../internals/useValueChanged';
import type { BaseUIComponentProps } from '../../internals/types';
import {
  createChangeEventDetails,
  createGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import type {
  BaseUIChangeEventDetails,
  BaseUIGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { handleHiddenInputInvalid } from '../../internals/handleHiddenInputInvalid';
import { OTPFieldRootContext } from './OTPFieldRootContext';
import { rootStateAttributesMapping } from '../utils/stateAttributesMapping';
import {
  getOTPValidationConfig,
  normalizeOTPValue,
  normalizeOTPValueWithDetails,
} from '../utils/otp';
import type { OTPValidationType } from '../utils/otp';

/**
 * Groups all OTP field parts and manages their state.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI OTP Field](https://base-ui.com/react/components/otp-field)
 */
export function OTPFieldRoot(componentProps: OTPFieldRoot.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'aria-describedby',
    'aria-labelledby',
    'id',
    'autoComplete',
    'defaultValue',
    'value',
    'onValueChange',
    'onValueComplete',
    'form',
    'length',
    'autoSubmit',
    'mask',
    'inputMode',
    'validationType',
    'normalizeValue',
    'disabled',
    'readOnly',
    'required',
    'name',
    'onValueInvalid',
    'render',
    'class',
    'style',
  );

  const autoComplete = () => componentProps.autoComplete ?? 'one-time-code';
  const length = () => componentProps.length;
  const autoSubmit = () => componentProps.autoSubmit ?? false;
  const mask = () => componentProps.mask ?? false;
  const validationType = () => componentProps.validationType ?? 'numeric';
  const readOnly = () => componentProps.readOnly ?? false;
  const required = () => componentProps.required ?? false;

  const fieldRootContext = useFieldRootContext();
  const {
    setDirty,
    validation,
    setFocused: setFieldFocused,
    setTouched,
  } = fieldRootContext;
  const { clearErrors } = useFormContext();
  const labelableContext = useLabelableContext();

  const disabled = () => (fieldRootContext.disabled ?? false) || (componentProps.disabled ?? false);
  const name = () => fieldRootContext.name ?? componentProps.name;

  const [valueUnwrapped, setValueUnwrapped] = useControlled<string>({
    controlled: () => componentProps.value,
    default: untrack(() => componentProps.defaultValue ?? ''),
    name: 'OTPField',
    state: 'value',
  });

  const rootRef = { current: null as HTMLDivElement | null };
  const inputRefs = { current: [] as Array<HTMLInputElement | null> };
  const hiddenInputElementRef = { current: null as HTMLInputElement | null };
  const pendingFocusRef: { current: { index: number; value: string } | null } = { current: null };
  const pendingCompleteValueRef: {
    current: { value: string; eventDetails: OTPFieldRoot.CompleteEventDetails } | null;
  } = { current: null };
  const [inputCount, setInputCount] = signal(0);
  const firstInputRef = {
    get current() {
      return inputRefs.current[0] ?? null;
    },
  };

  const id = useLabelableId({
    get id() {
      return componentProps.id;
    },
  });
  const ariaLabelledBy = useAriaLabelledBy(
    () => componentProps['aria-labelledby'],
    () => labelableContext.labelId,
    firstInputRef,
    // Solid: upstream passes `true` and relies on the fallback effect running after every commit,
    // which finds the first slot once the list has registered it. The effect here only re-runs
    // when its inputs change, so the fallback waits for the slots to register.
    () => inputCount() > 0,
    id,
  );
  const inputAriaLabelledBy = () =>
    componentProps['aria-labelledby'] == null ? ariaLabelledBy() : undefined;
  const ariaDescribedBy = () => {
    const descriptionIds = [
      componentProps['aria-describedby'],
      labelableContext.getDescriptionProps({})['aria-describedby'],
    ]
      .join(' ')
      .match(/\S+/g);
    return descriptionIds ? Array.from(new Set(descriptionIds)).join(' ') : undefined;
  };
  const validationConfig = () => getOTPValidationConfig(validationType());
  const pattern = () => validationConfig()?.slotPattern;
  const hiddenInputPattern = () => validationConfig()?.getRootPattern(length());
  const inputMode = () => componentProps.inputMode ?? validationConfig()?.inputMode;
  const hasValidLength = () => Number.isInteger(length()) && length() > 0;

  const value = createMemo(() =>
    normalizeOTPValue(valueUnwrapped(), length(), validationType(), componentProps.normalizeValue),
  );
  const valueRef = {
    get current() {
      return untrack(value);
    },
  };
  const filled = () => value() !== '';

  const [focusedIndex, setFocusedIndex] = signal(
    untrack(() => Math.min(value().length, length() - 1)),
  );
  const [focused, setFocusedState] = signal(false);

  const activeIndex = () =>
    focused()
      ? Math.min(focusedIndex(), Math.max(length() - 1, 0))
      : Math.min(value().length, length() - 1);

  // Solid: the filled state is a source FieldRoot reads (upstream: `setFilled` from an effect).
  onCleanup(fieldRootContext.registerFilledSource(filled));

  /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => [hasValidLength(), length()] as const,
      ([validLength, currentLength]) => {
        if (!validLength) {
          warn(
            `<OTPField.Root> \`length\` must be a positive integer. Received \`length={${String(currentLength)}}\`.`,
            // React-only: SafeReact.captureOwnerStack
            '',
          );
        }
      },
    );

    createEffect(
      () => [hasValidLength(), inputCount(), length()] as const,
      ([validLength, count, currentLength]) => {
        if (validLength && count !== 0 && count !== currentLength) {
          warn(
            '<OTPField.Root> `length` must match the number of rendered ' +
              `<OTPField.Input /> parts. Received \`length={${currentLength}}\` but rendered ` +
              `${count} input${count === 1 ? '' : 's'}.`,
            // React-only: SafeReact.captureOwnerStack
            '',
          );
        }
      },
    );
  }

  useRegisterFieldControl(
    firstInputRef,
    id,
    value,
    undefined,
    () => !disabled(),
    () => componentProps.name,
  );

  const focusInput = (index: number) => {
    const targetIndex = clamp(index, 0, Math.max(inputRefs.current.length - 1, 0));
    const target = inputRefs.current[targetIndex];
    target?.focus();
    target?.select();
  };

  function completeValue(completedValue: string, eventDetails: OTPFieldRoot.CompleteEventDetails) {
    componentProps.onValueComplete?.(completedValue, eventDetails);

    if (!untrack(autoSubmit)) {
      return;
    }

    // Not `validation.inputRef`: outside a Field, every control shares it.
    // The hidden input only renders for a valid `length` and the slots may be portaled,
    // so prefer the hidden input's form before falling back to the first slot.
    let formElement = hiddenInputElementRef.current?.form ?? inputRefs.current[0]?.form ?? null;

    const form = untrack(() => componentProps.form);
    if (form) {
      const associatedElement = ownerDocument(rootRef.current).getElementById(form);
      if (associatedElement?.tagName === 'FORM') {
        formElement = associatedElement as HTMLFormElement;
      }
    }

    if (formElement && typeof formElement.requestSubmit === 'function') {
      formElement.requestSubmit();
    }
  }

  useValueChanged(value, () => {
    // Solid: runs in an effect callback, so the latest values are read untracked.
    const currentValue = untrack(value);
    clearErrors(untrack(name));
    setDirty(currentValue !== untrack(() => fieldRootContext.validityData.initialValue));

    validation.change(currentValue);

    const pendingFocus = pendingFocusRef.current;
    pendingFocusRef.current = null;

    if (pendingFocus?.value === currentValue) {
      focusInput(pendingFocus.index);
    }

    // When the value shrinks externally, move focus off slots past the first empty one so typing
    // and Backspace keep working.
    const focusedElement = activeElement(ownerDocument(rootRef.current));

    if (
      focusedElement &&
      inputRefs.current.indexOf(focusedElement as HTMLInputElement) > currentValue.length
    ) {
      const redirectFocus = () => {
        focusInput(currentValue.length);
        // Slots may not have their updated indexes yet when leading slots unmount, so sync the
        // tab stop with the redirect target directly.
        setFocusedIndex(currentValue.length);
      };

      // Solid: upstream's `<CompositeList>` layout effect (a child's) refreshes `inputRefs` before
      // this one runs. Solid runs effects in creation order, so when slots just unmounted the list
      // still holds them; the redirect then waits for the list to flush.
      if (inputRefs.current.some((element) => element != null && !element.isConnected)) {
        queueMicrotask(redirectFocus);
      } else {
        redirectFocus();
      }
    }

    const pendingCompleteValue = pendingCompleteValueRef.current;
    pendingCompleteValueRef.current = null;

    if (pendingCompleteValue?.value === currentValue) {
      completeValue(currentValue, pendingCompleteValue.eventDetails);
    }
  });

  const setValue = (
    nextValue: string,
    reason: OTPFieldRoot.ChangeEventReason,
    event: Event,
    focusIndex?: number,
  ) => {
    const currentLength = untrack(length);
    const normalizedValue = normalizeOTPValue(
      nextValue,
      currentLength,
      untrack(validationType),
      untrack(() => componentProps.normalizeValue),
    );
    const canComplete = reason === REASONS.inputChange || reason === REASONS.inputPaste;
    const completeEventDetails =
      canComplete &&
      normalizedValue.length === currentLength &&
      (valueRef.current.length !== currentLength || reason === REASONS.inputPaste)
        ? createGenericEventDetails(reason, event)
        : null;

    if (normalizedValue === valueRef.current) {
      if (completeEventDetails != null) {
        completeValue(normalizedValue, completeEventDetails);
      }

      return null;
    }

    const details = createChangeEventDetails(reason, event);
    componentProps.onValueChange?.(normalizedValue, details);

    if (details.isCanceled) {
      return null;
    }

    setValueUnwrapped(normalizedValue);
    if (focusIndex != null) {
      pendingFocusRef.current = { index: focusIndex, value: normalizedValue };
    }
    if (completeEventDetails != null) {
      pendingCompleteValueRef.current = {
        value: normalizedValue,
        eventDetails: completeEventDetails,
      };
    } else if (normalizedValue.length !== currentLength) {
      pendingCompleteValueRef.current = null;
    }

    return normalizedValue;
  };

  const normalizeInput = (
    rawValue: string,
    reason: OTPFieldRoot.InvalidEventReason,
    event: Event,
  ) => {
    const [normalizedValue, didRejectCharacters] = normalizeOTPValueWithDetails(
      rawValue,
      untrack(length),
      untrack(validationType),
      untrack(() => componentProps.normalizeValue),
    );

    if (didRejectCharacters) {
      componentProps.onValueInvalid?.(rawValue, createGenericEventDetails(reason, event));
    }

    return normalizedValue;
  };

  const handleInputFocus = (
    index: number,
    event: FocusEvent & { currentTarget: HTMLInputElement },
  ) => {
    if (index > valueRef.current.length) {
      focusInput(Math.min(valueRef.current.length, untrack(length) - 1));
      return;
    }

    setFocusedIndex(index);
    event.currentTarget.select();
  };

  const handleInputBlur = (event: FocusEvent & { currentTarget: HTMLInputElement }) => {
    if (contains(rootRef.current, event.relatedTarget as Element | null)) {
      return;
    }

    setTouched(true);
    setFocusedState(false);
    setFieldFocused(false);

    if (untrack(() => fieldRootContext.validationMode) === 'onBlur') {
      validation.commit(valueRef.current);
    }
  };

  const state: OTPFieldRootState = merge(fieldRootContext.state, {
    get complete() {
      return value().length === length();
    },
    get disabled() {
      return disabled();
    },
    get filled() {
      return filled();
    },
    get focused() {
      return focused();
    },
    get length() {
      return length();
    },
    get readOnly() {
      return readOnly();
    },
    get required() {
      return required();
    },
    get value() {
      return value();
    },
  }) as OTPFieldRootState;

  const contextValue: OTPFieldRootContext = {
    get autoComplete() {
      return autoComplete();
    },
    get activeIndex() {
      return activeIndex();
    },
    get form() {
      return componentProps.form;
    },
    focusInput,
    handleInputBlur,
    handleInputFocus,
    get id() {
      return id();
    },
    get inputMode() {
      return inputMode();
    },
    get inputAriaLabelledBy() {
      return inputAriaLabelledBy();
    },
    get invalid() {
      return fieldRootContext.invalid;
    },
    get mask() {
      return mask();
    },
    get pattern() {
      return pattern();
    },
    normalizeInput,
    get normalizeValue() {
      return componentProps.normalizeValue;
    },
    setValue,
    setFocused: (nextFocused) => setFocusedState(nextFocused),
    state,
    get validationType() {
      return validationType();
    },
  };

  const hiddenInputRef = useMergedRefs<HTMLInputElement>(
    validation.inputRef,
    hiddenInputElementRef,
  );
  // Solid: React calls the ref with `null` on unmount, which clears `validation.inputRef`
  // (outside a Field, the module-level default every control shares). Solid never does.
  onCleanup(() => {
    (hiddenInputRef as ((instance: HTMLInputElement | null) => void) | null)?.(null);
  });

  // Solid: `getValidationProps` returns live props, so it is called once.
  const hiddenInputProps = validation.getValidationProps(disabled, {
    onFocus() {
      focusInput(0);
    },
    onInput(event: InputEvent & { currentTarget: HTMLInputElement }) {
      if (event.defaultPrevented || disabled() || readOnly()) {
        return;
      }

      const committedValue = setValue(
        normalizeInput(event.currentTarget.value, REASONS.inputChange, event),
        REASONS.inputChange,
        event,
      );

      if (committedValue) {
        pendingFocusRef.current = {
          index: committedValue.length - 1,
          value: committedValue,
        };
      }
    },
  });

  return (
    <CompositeList
      elementsRef={inputRefs}
      onMapChange={(newMap) => {
        setInputCount(newMap.size);
      }}
    >
      <OTPFieldRootContext value={contextValue}>
        {useRenderElement('div', componentProps, {
          ref: rootRef,
          state,
          props: [
            {
              role: 'group',
              get 'aria-describedby'() {
                return ariaDescribedBy();
              },
              get 'aria-labelledby'() {
                return ariaLabelledBy();
              },
            },
            elementProps,
          ],
          stateAttributesMapping: rootStateAttributesMapping,
        })}
        <Show when={hasValidLength()}>
          <input
            {...hiddenInputProps}
            ref={hiddenInputRef ?? undefined}
            type="text"
            id={id() && name() == null ? `${id()}-hidden-input` : undefined}
            form={componentProps.form}
            name={name()}
            value={value()}
            autocomplete={autoComplete()}
            inputmode={inputMode()}
            minlength={length()}
            maxlength={length()}
            pattern={hiddenInputPattern()}
            disabled={disabled()}
            readonly={readOnly()}
            required={required()}
            aria-hidden="true"
            tabindex={-1}
            style={name() ? visuallyHiddenInput : visuallyHiddenInputPinned}
            onInvalid={handleHiddenInputInvalid}
          />
        </Show>
      </OTPFieldRootContext>
    </CompositeList>
  );
}

export interface OTPFieldRootProps extends Omit<
  BaseUIComponentProps<'div', OTPFieldRootState>,
  'onChange'
> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  'aria-labelledby'?: string | undefined;
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  'aria-describedby'?: string | undefined;
  /**
   * The id of the first input element.
   * Subsequent inputs derive their ids from it (`{id}-2`, `{id}-3`, and so on).
   */
  id?: string | false | undefined;
  /**
   * The input autocomplete attribute. Applied to the first slot and hidden validation input.
   * @default 'one-time-code'
   */
  autoComplete?: string | undefined;
  /**
   * A string specifying the `form` element with which the hidden input is associated.
   * This string's value must match the id of a `form` element in the same document.
   */
  form?: string | undefined;
  /**
   * The number of OTP input slots.
   * Required so the root can clamp values, detect completion, and generate
   * consistent validation markup before all slots hydrate.
   */
  length: number;
  /**
   * Whether to submit the owning form when the OTP becomes complete.
   * @default false
   */
  autoSubmit?: boolean | undefined;
  /**
   * Whether the slot inputs should mask entered characters.
   * Pass `type` directly to individual `<OTPField.Input>` parts to use a custom
   * input type.
   * @default false
   */
  mask?: boolean | undefined;
  /**
   * The virtual keyboard hint applied to the slot inputs and hidden validation input.
   *
   * Built-in validation modes provide sensible defaults, but you can override them when needed.
   */
  inputMode?: JSX.HTMLAttributes<HTMLInputElement>['inputmode'] | undefined;
  /**
   * The type of input validation to apply to the OTP value.
   * @default 'numeric'
   */
  validationType?: OTPFieldRoot.ValidationType | undefined;
  /**
   * Function that normalizes the OTP value after whitespace and `validationType` filtering.
   * It runs whenever OTP Field normalizes a value, including initial/default values, controlled
   * values, and user edits.
   *
   * The returned value is filtered by `validationType` again, then clamped to `length`.
   * It should be idempotent because OTP Field may normalize the same value more than once while
   * handling edits, storing state, and rendering controlled or uncontrolled values. Non-idempotent
   * normalizers can compound across those normalization passes. Characters rejected while
   * normalizing typed or pasted text are reported through `onValueInvalid`.
   */
  normalizeValue?: ((value: string) => string) | undefined;
  /**
   * Whether the user must enter a value before submitting a form.
   * @default false
   */
  required?: boolean | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether the user should be unable to change the field value.
   * @default false
   */
  readOnly?: boolean | undefined;
  /**
   * Identifies the field when a form is submitted.
   */
  name?: string | undefined;
  /**
   * The OTP value.
   */
  value?: string | undefined;
  /**
   * The uncontrolled OTP value when the component is initially rendered.
   */
  defaultValue?: string | undefined;
  /**
   * Callback fired when the OTP value changes.
   *
   * The `eventDetails.reason` indicates what triggered the change:
   * - `'input-change'` for typing or autofill
   * - `'input-clear'` when a character is removed by text input
   * - `'input-paste'` for paste interactions
   * - `'keyboard'` for keyboard interactions that change the value
   */
  onValueChange?:
    ((value: string, eventDetails: OTPFieldRoot.ChangeEventDetails) => void) | undefined;
  /**
   * Callback fired when entered text contains characters that are rejected by validation or
   * normalization before the OTP value updates.
   *
   * The `value` argument is the attempted user-entered string before normalization.
   */
  onValueInvalid?:
    ((value: string, eventDetails: OTPFieldRoot.InvalidEventDetails) => void) | undefined;
  /**
   * Callback function that is fired when the OTP value becomes complete, or when a complete value
   * is pasted while the OTP is already complete.
   *
   * When the value changes, it runs later than `onValueChange`, after the internal value update is
   * applied. If a complete pasted value matches the current value, `onValueChange` does not fire.
   *
   * If `autoSubmit` is enabled, it runs immediately before the owning form is submitted.
   */
  onValueComplete?:
    ((value: string, eventDetails: OTPFieldRoot.CompleteEventDetails) => void) | undefined;
}

export interface OTPFieldRootState extends FieldRootState {
  /**
   * Whether all slots are filled.
   */
  complete: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * The number of OTP input slots.
   */
  length: number;
  /**
   * Whether the user should be unable to change the field value.
   */
  readOnly: boolean;
  /**
   * Whether the user must enter a value before submitting a form.
   */
  required: boolean;
  /**
   * The OTP value.
   */
  value: string;
}

export type OTPFieldRootChangeEventReason =
  | typeof REASONS.inputChange
  | typeof REASONS.inputClear
  | typeof REASONS.inputPaste
  | typeof REASONS.keyboard;
export type OTPFieldRootChangeEventDetails =
  BaseUIChangeEventDetails<OTPFieldRoot.ChangeEventReason>;

export type OTPFieldRootInvalidEventReason = typeof REASONS.inputChange | typeof REASONS.inputPaste;
export type OTPFieldRootInvalidEventDetails =
  BaseUIGenericEventDetails<OTPFieldRoot.InvalidEventReason>;

export type OTPFieldRootCompleteEventReason =
  typeof REASONS.inputChange | typeof REASONS.inputPaste;
export type OTPFieldRootCompleteEventDetails =
  BaseUIGenericEventDetails<OTPFieldRoot.CompleteEventReason>;

export namespace OTPFieldRoot {
  export type State = OTPFieldRootState;
  export type Props = OTPFieldRootProps;
  export type ValidationType = OTPValidationType;
  export type ChangeEventReason = OTPFieldRootChangeEventReason;
  export type ChangeEventDetails = OTPFieldRootChangeEventDetails;
  export type InvalidEventReason = OTPFieldRootInvalidEventReason;
  export type InvalidEventDetails = OTPFieldRootInvalidEventDetails;
  export type CompleteEventReason = OTPFieldRootCompleteEventReason;
  export type CompleteEventDetails = OTPFieldRootCompleteEventDetails;
}
