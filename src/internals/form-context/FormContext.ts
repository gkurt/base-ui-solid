// Port of packages/react/src/internals/form-context/FormContext.ts
// Solid: `errors` and `validationMode` change over time, so the provider passes them as getters on
// the context value (read `context.errors` lazily). Refs are plain `{ current }` objects.
// The context keeps upstream's default value, so Form-less consumers read it as upstream.
import { createContext, useContext } from 'solid-js';
import type { FieldValidityData } from '../../field/root/FieldRoot';
import { NOOP } from '../noop';
import type { Form } from '../../form/Form';

type RefObject<T> = { current: T };

export type Errors = Record<string, string | string[]>;

export interface FormContext {
  errors: Errors;
  clearErrors: (name: string | undefined) => void;
  elementRef: RefObject<HTMLFormElement | null>;
  formRef: RefObject<{
    fields: Map<
      string,
      {
        name: string | undefined;
        /**
         * After this returns, the field registry entry reflects the latest synchronous
         * validity verdict. Async validators do not block submit.
         */
        validate: () => void;
        validityData: FieldValidityData;
        controlRef: RefObject<HTMLElement | null>;
        getValue: () => unknown;
      }
    >;
  }>;
  validationMode: Form.ValidationMode;
  submitCountRef: RefObject<number>;
}

export const FormContext = createContext<FormContext>({
  elementRef: { current: null },
  formRef: {
    current: {
      fields: new Map(),
    },
  },
  errors: {},
  clearErrors: NOOP,
  validationMode: 'onSubmit',
  submitCountRef: {
    current: 0,
  },
});

export function useFormContext() {
  return useContext(FormContext);
}
