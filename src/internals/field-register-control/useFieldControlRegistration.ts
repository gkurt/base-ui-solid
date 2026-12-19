// Port of packages/react/src/internals/field-register-control/useFieldControlRegistration.ts
// Solid: `invalid`, `name` and `validityData` change over time, so they are getters on `params`
// and are read lazily (never destructured). Callbacks are plain functions (already stable).
import { createEffect, onSettled, untrack } from 'solid-js';
import { getCombinedFieldValidityData } from '../../field/utils/getCombinedFieldValidityData';
import { useFormContext } from '../form-context/FormContext';
import type { FieldValidityData } from '../../field/root/FieldRoot';

type SetStateAction<T> = T | ((prev: T) => T);

export interface FieldControlRegistration {
  controlRef: { current: any };
  id: string | undefined;
  name?: string | undefined;
  getValue?: (() => unknown) | undefined;
  value: unknown;
}

export function useFieldControlRegistration(params: UseFieldControlRegistrationParameters) {
  const {
    change,
    commit,
    markedDirtyRef,
    setRegisteredFieldName,
    registeredFieldIdRef,
    setValidityData,
  } = params;

  const { formRef } = useFormContext();

  const activeFieldControlSourceRef = { current: null as symbol | null };
  const registrationRef = { current: null as FieldControlRegistration | null };
  const initialValueCapturedRef = { current: false };

  const getValueForForm = () => {
    const registration = registrationRef.current;
    if (!registration) {
      return undefined;
    }

    if (registration.getValue) {
      return registration.getValue();
    }

    return registration.value;
  };

  function getRegistrationValue(registration: FieldControlRegistration) {
    return registration.value === undefined ? getValueForForm() : registration.value;
  }

  const validate = () => {
    const registration = registrationRef.current;
    markedDirtyRef.current = true;

    if (!registration) {
      commit(params.validityData.value);
      return;
    }

    commit(getRegistrationValue(registration));
  };

  function refreshRegistration() {
    const registration = registrationRef.current;
    if (!registration || !registration.id) {
      return;
    }

    formRef.current.fields.set(registration.id, {
      getValue: getValueForForm,
      name: params.name ?? registration.name,
      controlRef: registration.controlRef,
      validityData: getCombinedFieldValidityData(params.validityData, params.invalid),
      validate,
    });
  }

  function deleteRegistration(id = registrationRef.current?.id) {
    if (id) {
      formRef.current.fields.delete(id);
    }
  }

  // The baseline belongs to the field, not to a control instance: registration re-runs on every
  // value change, and a control that unmounts and remounts (or is swapped for another one) comes
  // back as a brand new registration. Capturing more than once would turn whichever value the
  // control happens to hold at that point into the initial value, so a modified field would read
  // pristine and its real initial value would read dirty. Consumers that want a fresh baseline
  // remount or key `<Field.Root>` itself.
  function captureInitialValue(registration: FieldControlRegistration) {
    if (initialValueCapturedRef.current) {
      return;
    }

    initialValueCapturedRef.current = true;
    const initialValue = getRegistrationValue(registration);

    setValidityData((prev) =>
      prev.initialValue === initialValue ? prev : { ...prev, initialValue },
    );
  }

  createEffect(
    () => [params.invalid, params.name, params.validityData] as const,
    ([invalid, name, validityData]) => {
      const registration = registrationRef.current;
      if (!registration || !registration.id) {
        return;
      }

      setRegisteredFieldName(name ? undefined : registration.name);

      formRef.current.fields.set(registration.id, {
        getValue: getValueForForm,
        name: name ?? registration.name,
        controlRef: registration.controlRef,
        validityData: getCombinedFieldValidityData(validityData, invalid),
        validate,
      });
    },
  );

  onSettled(() => {
    const fields = formRef.current.fields;

    return () => {
      const id = registrationRef.current?.id;
      if (id) {
        fields.delete(id);
      }
    };
  });

  const register = (source: symbol, registration: FieldControlRegistration | undefined) => {
    if (!registration) {
      if (activeFieldControlSourceRef.current === source) {
        activeFieldControlSourceRef.current = null;
        change(undefined, true);
        deleteRegistration();
        registrationRef.current = null;
        setRegisteredFieldName(undefined);
        registeredFieldIdRef.current = undefined;
      }
      return;
    }

    const previousId = registrationRef.current?.id;
    const previousSource = activeFieldControlSourceRef.current;

    // Drop work owned by a replaced control, but not on first registration.
    if (previousSource && previousSource !== source) {
      change(undefined, true);
    }

    activeFieldControlSourceRef.current = source;
    registrationRef.current = registration;
    // Runs inside useRegisterFieldControl's effect callback: read untracked.
    if (!untrack(() => params.name)) {
      setRegisteredFieldName(registration.name);
    }
    registeredFieldIdRef.current = registration.id;

    if (previousId && previousId !== registration.id) {
      deleteRegistration(previousId);
    }

    captureInitialValue(registration);
    untrack(refreshRegistration);
  };

  return [validate, register] as const;
}

export interface UseFieldControlRegistrationParameters {
  change: (value: unknown, cancelPending?: boolean) => void;
  commit: (value: unknown) => void;
  /** Solid: a getter (changes over time). */
  readonly invalid: boolean;
  markedDirtyRef: { current: boolean };
  /** Solid: a getter (changes over time). */
  readonly name: string | undefined;
  setRegisteredFieldName: (name: string | undefined) => void;
  registeredFieldIdRef: { current: string | undefined };
  setValidityData: (value: SetStateAction<FieldValidityData>) => void;
  /** Solid: a getter (changes over time). */
  readonly validityData: FieldValidityData;
}
