import { createContext, useContext, type Accessor } from 'solid-js';

export type FormValidationMode = 'onSubmit' | 'onBlur' | 'onChange';
export type FormErrors = Record<string, string | string[]>;
export type FormValues = Record<string, unknown>;

export interface RegisteredField {
  name: () => string | undefined;
  getValue: () => unknown;
  /** Runs validation; returns true when valid. */
  validate: () => boolean;
  focus: () => void;
}

export interface FormContextValue {
  errors: Accessor<FormErrors>;
  clearErrors(name: string | undefined): void;
  validationMode: Accessor<FormValidationMode>;
  submitted: Accessor<boolean>;
  register(field: RegisteredField): () => void;
  values(): FormValues;
}

export const FormContext = createContext<FormContextValue | null>(null);
export const useFormContext = () => useContext(FormContext) ?? undefined;
