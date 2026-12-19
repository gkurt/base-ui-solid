// Port of packages/react/src/field/root/useFieldValidation.ts
// Solid: the parameters that upstream recomputes each render (`validityData`,
// `validationDebounceTime`, `invalid`, `state`, `validationMode`) are getters on `params`, read
// lazily. `commit` and `change` run from event handlers and effect callbacks, so they read those
// getters with `untrack`. The returned object is built once (its functions are stable).
import { createMemo, untrack, type Accessor } from 'solid-js';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useTimeout } from '../../base-utils/useTimeout';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { mergeProps } from '../../merge-props';
import { DEFAULT_VALIDITY_STATE } from '../../internals/field-constants/constants';
import { useFormContext } from '../../internals/form-context/FormContext';
import type { Form } from '../../form';
import { getCombinedFieldValidityData } from '../utils/getCombinedFieldValidityData';
import type { HTMLProps } from '../../internals/types';
import type { FieldValidityData, FieldRootState } from './FieldRoot';

const validityKeys = Object.keys(DEFAULT_VALIDITY_STATE) as Array<keyof ValidityState>;

export type RegisteredInput = {
  controlRef: { current: HTMLElement | null };
  value: string | undefined;
};

export type RegisteredInputs = Map<HTMLInputElement, RegisteredInput>;

/**
 * Whether an input participates in the surrounding Base UI Form. Inputs that are effectively
 * disabled, or whose `form` attribute explicitly associates them with another form, are excluded.
 * DOM position only matters when it associates the input with a different form. Otherwise, field
 * registration is context-driven, so portaled inputs (for example inside a dialog) still belong to
 * the form for both validation and values projected into `onFormSubmit`.
 */
export function isEligibleInput(input: HTMLInputElement, formElement: HTMLFormElement | null) {
  if (input.matches(':disabled')) {
    return false;
  }

  if (!formElement || input.form === formElement) {
    return true;
  }

  // React context crosses portal boundaries. An unassociated portaled input still participates in
  // contextual validation, unless an explicit `form` attribute opts it out of the surrounding Form.
  return input.form === null && !input.hasAttribute('form');
}

/**
 * Picks the input whose native validity should represent a field that owns several inputs (such as a
 * checkbox or radio group). Prefers the first eligible currently-invalid input, where "first" follows
 * registration order (mount order), and otherwise returns the first eligible input.
 */
function findRepresentativeInput(
  inputs: RegisteredInputs,
  formElement: HTMLFormElement | null,
): HTMLInputElement | null {
  let fallback: HTMLInputElement | null = null;
  for (const input of inputs.keys()) {
    if (!isEligibleInput(input, formElement)) {
      continue;
    }
    if (!input.validity.valid) {
      return input;
    }
    fallback ??= input;
  }
  return fallback;
}

function makeState(customError: boolean): Record<keyof ValidityState, boolean> {
  return { ...DEFAULT_VALIDITY_STATE, valid: !customError, customError };
}

// Whether a native constraint other than `valueMissing` (and `ignoredKey`) is failing.
function hasOtherError(validity: ValidityState, ignoredKey?: keyof ValidityState) {
  return validityKeys.some(
    (key) => key !== 'valid' && key !== 'valueMissing' && key !== ignoredKey && validity[key],
  );
}

function getNativeErrors(element: HTMLInputElement | null): string[] {
  return element && element.validationMessage ? [element.validationMessage] : [];
}

export function useFieldValidation(
  params: UseFieldValidationParameters,
): UseFieldValidationReturnValue {
  const { elementRef, formRef } = useFormContext();

  const { setValidityData, validate, markedDirtyRef, shouldValidateOnChange, registeredFieldIdRef } =
    params;

  const labelableContext = useLabelableContext();
  const { getDescriptionProps } = labelableContext;

  const timeout = useTimeout();
  const inputRef = { current: null as HTMLInputElement | null };
  const registeredInputs: RegisteredInputs = new Map();
  const validationCommitIdRef = { current: 0 };
  // Tracks the message installed by Base UI and the custom message it displaced.
  const customValidityRef = {
    current: null as [element: HTMLInputElement, message: string, displaced: string] | null,
  };

  // Groups register several inputs against a single field so focus, validation, and form-value
  // projection can use the same live controls. This also ensures a `required` checkbox can't be
  // satisfied by another input in the group, matching native per-checkbox behavior.
  const registerInput = (element: HTMLInputElement, registration: RegisteredInput) => {
    registeredInputs.set(element, registration);
    return () => {
      registeredInputs.delete(element);
    };
  };

  const getInputControl = () => {
    const element = findRepresentativeInput(registeredInputs, elementRef.current);
    return (element && registeredInputs.get(element)?.controlRef.current) || null;
  };

  const commit = async (value: unknown, revalidate = false) => {
    validationCommitIdRef.current += 1;
    const validationCommitId = validationCommitIdRef.current;

    // Solid: snapshot the render-time values upstream's closure captures. `commit` runs from event
    // handlers and effect callbacks, so the reads are untracked.
    const { invalid, stateValid, initialValue, previousCustomError, validationMode, controlId } =
      untrack(() => ({
        invalid: params.invalid,
        stateValid: params.state.valid,
        initialValue: params.validityData.initialValue,
        previousCustomError: params.validityData.state.customError,
        validationMode: params.validationMode,
        controlId: labelableContext.controlId,
      }));

    function clearCustomValidity() {
      const record = customValidityRef.current;
      customValidityRef.current = null;
      // Replacement transfers ownership; barred controls hide `validationMessage`.
      if (record && (!record[0].willValidate || record[0].validationMessage === record[1])) {
        record[0].setCustomValidity(record[2]);
      }
    }

    function publish(
      validityState: FieldValidityData['state'],
      errorMessages: string[],
      externalInvalid = invalid,
    ) {
      // `valueMissing` may be suppressed while the native message remains non-empty.
      const errors = validityState.valid === false ? errorMessages : [];
      const nextValidityData: FieldValidityData = {
        value,
        state: validityState,
        error: errors[0] ?? '',
        errors,
        initialValue,
      };

      // Ids are only registered when non-empty, so `''` never matches a field.
      const fieldId = registeredFieldIdRef.current ?? controlId ?? '';
      const currentFieldData = formRef.current.fields.get(fieldId);
      if (currentFieldData) {
        formRef.current.fields.set(fieldId, {
          ...currentFieldData,
          validityData: getCombinedFieldValidityData(nextValidityData, externalInvalid),
        });
      }

      setValidityData(nextValidityData);
    }

    // A field can own several inputs (such as a checkbox or radio group), but only the last-mounted
    // one wins the shared `inputRef`. Validate against the registry instead so every input counts;
    // `inputRef` is the fallback only when no inputs are registered.
    function resolveRepresentativeInput() {
      return registeredInputs.size > 0
        ? findRepresentativeInput(registeredInputs, elementRef.current)
        : inputRef.current;
    }

    // A field with no eligible input has no native constraint, but its custom validator still
    // applies to the logical value at the configured validation boundary.
    let element = resolveRepresentativeInput();

    function refreshState() {
      element = resolveRepresentativeInput();
      // Barred controls expose no usable native constraint state.
      if (!element?.willValidate) {
        return makeState(false);
      }

      const { validity } = element;
      const computedState = {} as Record<keyof ValidityState, boolean>;
      for (const key of validityKeys) {
        computedState[key] = validity[key];
      }

      // Only make `valueMissing` mark the field invalid if it's been changed
      // to reduce error noise.
      if (computedState.valueMissing && !markedDirtyRef.current && !hasOtherError(computedState)) {
        computedState.valid = true;
        computedState.valueMissing = false;
      }
      return computedState;
    }

    if (revalidate) {
      if (stateValid !== false || !element) {
        return;
      }

      if (!element.validity.valueMissing) {
        // The 'valueMissing' (required) condition has been resolved by the user typing.
        // Temporarily mark the field as valid for this onChange event.
        // Other native errors (e.g., typeMismatch) will be caught by full validation on blur or submit.
        // The required value is now present; ignore stale external invalid state for this pass.
        clearCustomValidity();
        // Clearing can make another registered input with a custom error representative.
        const currentElement = resolveRepresentativeInput();
        const foreign = currentElement?.validity.customError ? getNativeErrors(currentElement) : [];
        publish(makeState(foreign.length > 0), foreign, false);
        return;
      }

      // A stale custom error can coexist with valueMissing, but defer any other native errors.
      if (hasOtherError(element.validity, 'customError')) {
        return;
      }

      // Value is still missing: publish the current native state so valueMissing and the changed
      // value are observable immediately. Full custom validation still waits for its boundary.
    }

    timeout.clear();

    // Do not read Base UI's previous message back as a native constraint.
    clearCustomValidity();

    let nextState: FieldValidityData['state'] = refreshState();
    let validationErrors = getNativeErrors(element);

    // Native or externally set errors take precedence outside onChange validation.
    if (validationErrors.length === 0 || shouldValidateOnChange()) {
      // call the validate function because either
      // - validating on change, or
      // - native constraint validations passed, custom validity check is next
      const formValues: Form.Values = {};
      formRef.current.fields.forEach((field) => {
        if (field.name) {
          formValues[field.name] = field.getValue();
        }
      });

      const resultOrPromise = validate(value, formValues);
      let result: string | string[] | null | void;

      if (resultOrPromise && typeof resultOrPromise === 'object' && 'then' in resultOrPromise) {
        // Validity is unknown while the validator runs, so go neutral, but keep what must block
        // submission synchronously: native failures, and a previous custom error outside onSubmit
        // mode. A previous native error is never kept, since `nextState` already carries the fresh
        // native verdict.
        if (nextState.valid === false || validationMode === 'onSubmit' || !previousCustomError) {
          // Only a native failure (`false`) stays as is.
          nextState.valid &&= null;
          publish(nextState, validationErrors);
        }

        // A rejected validator keeps the previously published state, so a transient
        // failure can't retire an error and unblock submission.
        result = await resultOrPromise;

        if (validationCommitId !== validationCommitIdRef.current) {
          return;
        }
        nextState = refreshState();
      } else {
        result = resultOrPromise;
      }

      // Empty results and empty array entries are valid.
      validationErrors = result ? ([] as string[]).concat(result).filter(Boolean) : [];

      if (validationErrors.length > 0) {
        nextState.valid = false;
        nextState.customError = true;
        // Keep custom errors for barred controls in field state only.
        if (element?.willValidate) {
          // Never reinstall a native constraint message as custom validity.
          const displaced = element.validity.customError ? element.validationMessage : '';
          const ownedMessage = validationErrors.join('\n').replace(/\r\n?/g, '\n');
          element.setCustomValidity(ownedMessage);
          customValidityRef.current = [element, ownedMessage, displaced];
        }
      } else {
        validationErrors = getNativeErrors(element);
      }
    }

    publish(nextState, validationErrors);
  };

  const change = (value: unknown, cancelPending = false) => {
    timeout.clear();
    validationCommitIdRef.current += 1;
    if (cancelPending) {
      return;
    }

    const validateOnChange = shouldValidateOnChange();
    const validationDebounceTime = untrack(() => params.validationDebounceTime);

    if (validateOnChange && value !== '' && validationDebounceTime) {
      timeout.start(validationDebounceTime, () => {
        commit(value);
      });
    } else {
      commit(value, !validateOnChange);
    }
  };

  // Solid: `aria-invalid` is a live props object (its key is present only while invalid, so an
  // `aria-invalid` passed by the consumer still wins while the field is valid). `disabled` may be
  // an accessor, since the props are built once.
  const getValidationProps = (
    disabled: boolean | Accessor<boolean>,
    externalProps: HTMLProps = {},
  ): HTMLProps => {
    const isDisabled = typeof disabled === 'function' ? disabled : () => disabled;
    const invalidProps = createMemo(() =>
      params.state.valid === false && !params.state.disabled && !isDisabled(),
    );
    // Solid: `externalProps` is usually a merged props proxy. Flattening it into one live object
    // keeps the props merged on top of it from recomputing every nested key set on each read
    // (`mergeProps` proxies call `keys()` from their `has` and `getOwnPropertyDescriptor` traps,
    // so reads cost grows with the power of the nesting depth).
    const flatExternalProps = createLiveProps(() => ({ ...externalProps }));
    return mergeProps<any>(
      getDescriptionProps(flatExternalProps),
      createLiveProps(() => (invalidProps() ? { 'aria-invalid': true } : EMPTY_OBJECT)),
    );
  };

  return {
    getValidationProps,
    inputRef,
    registeredInputs,
    registerInput,
    getInputControl,
    commit,
    change,
  };
}

export interface UseFieldValidationParameters {
  setValidityData: (data: FieldValidityData) => void;
  validate: (
    value: unknown,
    formValues: Form.Values,
  ) => string | string[] | null | void | Promise<string | string[] | null | void>;
  /** Solid: a getter (changes over time). */
  readonly validityData: FieldValidityData;
  /** Solid: a getter (changes over time). */
  readonly validationDebounceTime: number;
  /** Solid: a getter (changes over time). */
  readonly invalid: boolean;
  markedDirtyRef: { current: boolean };
  /** Solid: a getter (changes over time). */
  readonly state: FieldRootState;
  shouldValidateOnChange: () => boolean;
  /** Solid: a getter (changes over time). */
  readonly validationMode: Form.ValidationMode;
  registeredFieldIdRef: { current: string | undefined };
}

export interface UseFieldValidationReturnValue {
  /**
   * Solid: `disabled` may be an accessor, since the returned props are live. Declared as a method
   * so the default context value's `(disabled: boolean, ...)` stays assignable.
   */
  getValidationProps(disabled: boolean | Accessor<boolean>, props?: HTMLProps): HTMLProps;
  inputRef: { current: HTMLInputElement | null };
  registeredInputs: RegisteredInputs;
  registerInput: (element: HTMLInputElement, registration: RegisteredInput) => void | (() => void);
  getInputControl: () => HTMLElement | null;
  commit: (value: unknown) => Promise<void>;
  change: (value: unknown, cancelPending?: boolean) => void;
}
