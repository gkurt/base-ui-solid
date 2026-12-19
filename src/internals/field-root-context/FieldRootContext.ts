// Port of packages/react/src/internals/field-root-context/FieldRootContext.ts
// Solid: values that change (`invalid`, `name`, `validityData`, `disabled`, `validationMode`,
// `state`) are getters on the context value that `<Field.Root>` provides, so consumers read them
// lazily (`context.invalid`) and never destructure them at setup. Setters and refs are stable and
// can be destructured as upstream. The context keeps upstream's default value: Field parts and
// controls also work outside `<Field.Root>`.
import { createContext, useContext } from 'solid-js';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { NOOP } from '../noop';
import { DEFAULT_FIELD_ROOT_STATE, DEFAULT_VALIDITY_STATE } from '../field-constants/constants';
import type { FieldValidityData, FieldRootState } from '../../field/root/FieldRoot';
import type { Form } from '../../form';
import type { UseFieldValidationReturnValue } from '../../field/root/useFieldValidation';
import type { HTMLProps } from '../types';
import type { FieldControlRegistration } from '../field-register-control/useFieldControlRegistration';

type SetStateAction<T> = T | ((prev: T) => T);
type Dispatch<A> = (value: A) => void;

export interface FieldRootContext {
  invalid: boolean | undefined;
  name: string | undefined;
  validityData: FieldValidityData;
  setValidityData: Dispatch<SetStateAction<FieldValidityData>>;
  disabled: boolean | undefined;
  setTouched: Dispatch<SetStateAction<boolean>>;
  setDirty: Dispatch<SetStateAction<boolean>>;
  setFilled: Dispatch<SetStateAction<boolean>>;
  /**
   * Solid-only: lets a control whose filled state derives from its value provide it as a source,
   * instead of pushing it with `setFilled` from an effect (which lands one flush late,
   * `EFFECT_RELAY_TEAR`). Upstream sets the state from a layout effect, before paint. Returns the
   * unregister function.
   */
  registerFilledSource: (source: () => boolean) => () => void;
  setFocused: Dispatch<SetStateAction<boolean>>;
  /**
   * Identifies the control the focused state belongs to, so that disabling or unmounting a
   * different control in the same field can't clear it. Written through `useSetFieldFocused`.
   */
  focusOwnerRef: { current: unknown };
  validationMode: Form.ValidationMode;
  shouldValidateOnChange: () => boolean;
  state: FieldRootState;
  registerFieldControl: (
    source: symbol,
    registration: FieldControlRegistration | undefined,
  ) => void;
  validation: UseFieldValidationReturnValue;
}

export const DEFAULT_FIELD_ROOT_CONTEXT: FieldRootContext = {
  invalid: undefined,
  name: undefined,
  validityData: {
    state: DEFAULT_VALIDITY_STATE,
    errors: [],
    error: '',
    value: '',
    initialValue: null,
  },
  setValidityData: NOOP,
  disabled: undefined,
  setTouched: NOOP,
  setDirty: NOOP,
  setFilled: NOOP,
  registerFilledSource: () => NOOP,
  setFocused: NOOP,
  focusOwnerRef: { current: undefined },
  validationMode: 'onSubmit',
  shouldValidateOnChange: () => false,
  state: DEFAULT_FIELD_ROOT_STATE,
  registerFieldControl: NOOP,
  validation: {
    getValidationProps: (_disabled: boolean, props: HTMLProps = EMPTY_OBJECT) => props,
    inputRef: { current: null },
    registeredInputs: new Map(),
    registerInput: NOOP,
    getInputControl: () => null,
    commit: async () => {},
    change: NOOP,
  },
};

export const FieldRootContext = createContext<FieldRootContext>(DEFAULT_FIELD_ROOT_CONTEXT);

export function useFieldRootContext(optional = true) {
  const context = useContext(FieldRootContext);

  if (context.setValidityData === NOOP && !optional) {
    throw new Error('FieldRootContext is missing. Field parts must be placed within <Field.Root>.');
  }

  return context;
}
