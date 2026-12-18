import { signal } from '../utils/signal';
import { createEffect } from 'solid-js';
import { createChangeEventDetails, renderElement, REASONS, type BaseUIChangeEventDetails, type BaseUIComponentProps } from '../utils';
import { FormContext, type FormContextValue, type FormErrors, type FormValidationMode, type FormValues, type RegisteredField } from './context';

export * from './context';

export interface FormState {}

export interface FormProps extends BaseUIComponentProps<'form', FormState> {
  /** Validation mode applied to every Field inside (fields may override). */
  validationMode?: FormValidationMode;
  /** Server-side errors keyed by field name. Cleared per field when its value changes. */
  errors?: FormErrors;
  /** Called with all field values when the form is submitted and valid. Prevents native submission. */
  onFormSubmit?: (values: FormValues, details: BaseUIChangeEventDetails) => void;
}

/** A native form element with consolidated error handling. Renders a `<form>`. */
export function Form(props: FormProps) {
  const fields = new Set<RegisteredField>();
  const [submitted, setSubmitted] = signal(false);
  const [cleared, setCleared] = signal<Set<string>>(new Set());
  // A new errors object (e.g. a fresh server response) un-clears every field.
  createEffect(
    () => props.errors,
    () => {
      setCleared(new Set<string>());
    },
    { defer: true },
  );

  const errors = () => {
    const e = props.errors ?? {};
    const out: FormErrors = {};
    for (const [k, v] of Object.entries(e)) if (!cleared().has(k)) out[k] = v;
    return out;
  };

  const values = () => {
    const out: FormValues = {};
    for (const f of fields) {
      const n = f.name();
      if (n) out[n] = f.getValue();
    }
    return out;
  };

  const ctx: FormContextValue = {
    errors,
    clearErrors(name) {
      if (!name || !(props.errors && name in props.errors)) return;
      setCleared((prev) => new Set(prev).add(name));
    },
    validationMode: () => props.validationMode ?? 'onSubmit',
    submitted,
    register(field) {
      fields.add(field);
      return () => fields.delete(field);
    },
    values,
  };

  return (
    <FormContext value={ctx}>
      {renderElement({
        tag: 'form',
        props,
        omit: ['validationMode', 'errors', 'onFormSubmit'],
        internal: {
          noValidate: true,
          onSubmit(event: SubmitEvent) {
            setSubmitted(true);
            let firstInvalid: RegisteredField | undefined;
            for (const f of fields) {
              if (!f.validate() && !firstInvalid) firstInvalid = f;
            }
            if (firstInvalid) {
              event.preventDefault();
              firstInvalid.focus();
              return;
            }
            if (props.onFormSubmit) {
              event.preventDefault();
              props.onFormSubmit(values(), createChangeEventDetails(REASONS.none, event));
            }
          },
        },
      })}
    </FormContext>
  );
}
