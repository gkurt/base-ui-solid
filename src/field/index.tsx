import { createMemo, createSignal, onCleanup, Show, untrack, type JSX } from 'solid-js';
import {
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  renderElement,
  REASONS,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
} from '../utils';
import { useFormContext, type FormValidationMode, type FormValues } from '../form/context';
import { useFieldsetContext } from '../fieldset/context';
import {
  FieldControlContextObject,
  fieldValidityMapping,
  useFieldControl,
  type FieldControlContext,
  type FieldRootState,
  type FieldValidityData,
  type FieldValidityState,
} from './context';

export * from './context';

const DEFAULT_VALIDITY: FieldValidityState = {
  badInput: false,
  customError: false,
  patternMismatch: false,
  rangeOverflow: false,
  rangeUnderflow: false,
  stepMismatch: false,
  tooLong: false,
  tooShort: false,
  typeMismatch: false,
  valueMissing: false,
  valid: null,
};
const VALIDITY_KEYS = Object.keys(DEFAULT_VALIDITY).filter((k) => k !== 'valid') as (keyof FieldValidityState)[];

const toArray = (r: unknown): string[] =>
  r == null || r === false || r === '' ? [] : Array.isArray(r) ? r.filter(Boolean).map(String) : [String(r)];

export type FieldValidateResult = string | string[] | null | undefined;

export interface FieldRootProps extends BaseUIComponentProps<'div', FieldRootState> {
  name?: string;
  disabled?: boolean;
  /** Force the invalid state (e.g. from server-side validation). */
  invalid?: boolean;
  dirty?: boolean;
  touched?: boolean;
  /** Custom validation; return an error string/array, or null when valid. May return a promise. */
  validate?: (value: unknown, formValues: FormValues) => FieldValidateResult | Promise<FieldValidateResult>;
  validationMode?: FormValidationMode;
}

function FieldRoot(props: FieldRootProps) {
  const form = useFormContext();
  const fieldset = useFieldsetContext();
  const [controlId, setControlIdSignal] = createSignal(createBaseUIId('field-control'));
  const [labelId, setLabelId] = createSignal<string>();
  const [messageIds, setMessageIds] = createSignal<string[]>([]);
  const [touchedOwn, setTouched] = createSignal(false);
  const [dirtyOwn, setDirty] = createSignal(false);
  const [focused, setFocused] = createSignal(false);
  const [filled, setFilled] = createSignal(false);
  const [validity, setValidity] = createSignal<FieldValidityData>({
    state: DEFAULT_VALIDITY,
    error: '',
    errors: [],
    value: null,
    initialValue: null,
  });
  let controlEl: HTMLElement | undefined;
  let getValue: () => unknown = () => undefined;
  let initialValue: unknown;
  let initialCaptured = false;
  let validationRun = 0;

  const disabled = () => !!props.disabled || !!fieldset?.disabled();
  const touched = () => props.touched ?? touchedOwn();
  const dirty = () => props.dirty ?? dirtyOwn();
  const mode = () => props.validationMode ?? form?.validationMode() ?? 'onSubmit';
  const formError = () => {
    const name = props.name;
    return name ? toArray(form?.errors()[name]) : [];
  };
  const valid = createMemo<boolean | null>(() => {
    if (props.invalid === true) return false;
    if (formError().length > 0) return false;
    return validity().state.valid;
  });

  const applyResult = (nativeState: FieldValidityState, nativeErrors: string[], custom: string[], value: unknown) => {
    const errors = [...nativeErrors, ...custom];
    const state = { ...nativeState, customError: nativeState.customError || custom.length > 0, valid: errors.length === 0 };
    const input = controlEl as HTMLInputElement | undefined;
    if (custom.length && input?.setCustomValidity) input.setCustomValidity(custom[0]);
    setValidity({ state, error: errors[0] ?? '', errors, value, initialValue });
    return errors.length === 0;
  };

  const validate = (): boolean => {
    const run = ++validationRun;
    const value = getValue();
    const input = controlEl as HTMLInputElement | undefined;
    let nativeState: FieldValidityState = { ...DEFAULT_VALIDITY };
    const nativeErrors: string[] = [];
    if (input && 'validity' in input && input.validity) {
      input.setCustomValidity?.('');
      for (const key of VALIDITY_KEYS) (nativeState as any)[key] = (input.validity as any)[key] ?? false;
      if (!input.validity.valid) nativeErrors.push(input.validationMessage || 'Invalid value');
    }
    let custom: string[] = [];
    if (props.validate && nativeErrors.length === 0) {
      const result = props.validate(value, form?.values() ?? {});
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        (result as Promise<FieldValidateResult>).then((r) => {
          if (run === validationRun) applyResult(nativeState, nativeErrors, toArray(r), value);
        });
        return true;
      }
      custom = toArray(result);
    }
    return applyResult(nativeState, nativeErrors, custom, value);
  };

  const shouldRevalidateOnChange = () =>
    mode() === 'onChange' || form?.submitted() || (validity().state.valid === false);

  const state: FieldRootState = {
    get disabled() {
      return disabled();
    },
    get touched() {
      return touched();
    },
    get dirty() {
      return dirty();
    },
    get valid() {
      return valid();
    },
    get filled() {
      return filled();
    },
    get focused() {
      return focused();
    },
  };

  const ctx: FieldControlContext = {
    controlId,
    setControlId: (id) => id && setControlIdSignal(id),
    labelId,
    setLabelId,
    describedBy: () => (messageIds().length ? messageIds().join(' ') : undefined),
    addMessageId(id) {
      setMessageIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      return () => setMessageIds((prev) => prev.filter((m) => m !== id));
    },
    name: () => props.name,
    disabled,
    invalid: () => valid() === false,
    markDirty(value) {
      if (!initialCaptured) {
        initialCaptured = true;
      }
      setDirty(value !== initialValue);
      setFilled(value != null && value !== '' && value !== false && !(Array.isArray(value) && value.length === 0));
      form?.clearErrors(props.name);
      if (untrack(shouldRevalidateOnChange)) queueMicrotask(validate);
    },
    markTouched() {
      setTouched(true);
      if (mode() === 'onBlur') validate();
    },
    setFocused,
    setFilled,
    registerControl(el, get) {
      controlEl = el;
      getValue = get;
      initialValue = get();
      initialCaptured = true;
      const v = initialValue;
      setFilled(v != null && v !== '' && v !== false);
    },
    state,
    validity,
    validate,
  };

  if (form) {
    const unregister = form.register({
      name: () => props.name,
      getValue: () => getValue(),
      validate,
      focus: () => controlEl?.focus(),
    });
    onCleanup(unregister);
  }

  return (
    <FieldControlContextObject.Provider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: fieldValidityMapping,
        omit: ['name', 'disabled', 'invalid', 'dirty', 'touched', 'validate', 'validationMode'],
      })}
    </FieldControlContextObject.Provider>
  );
}

/** Shared props for any control that lives inside a Field: aria wiring + field state attributes. */
export function fieldControlProps(field: FieldControlContext | undefined) {
  if (!field) return undefined;
  return {
    get 'aria-invalid'() {
      return field.invalid() ? 'true' : undefined;
    },
    get 'aria-describedby'() {
      return field.describedBy();
    },
  };
}

const LABELABLE = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'METER', 'OUTPUT', 'PROGRESS']);

export interface FieldLabelProps extends BaseUIComponentProps<'label', FieldRootState> {}

/** An accessible label automatically associated with the field control. Renders a `<label>`. */
function FieldLabel(props: FieldLabelProps) {
  const field = useFieldControl();
  const id = props.id ?? createBaseUIId('field-label');
  field?.setLabelId(id);
  onCleanup(() => field?.setLabelId(undefined));
  return renderElement({
    tag: 'label',
    props,
    state: field?.state,
    stateAttributesMapping: fieldValidityMapping,
    internal: {
      id,
      get for() {
        return field?.controlId();
      },
      onClick(event: MouseEvent) {
        // Non-native controls (e.g. a <span role="switch">) aren't activated by <label for>.
        const target = field && document.getElementById(field.controlId());
        if (target && !LABELABLE.has(target.tagName)) {
          event.preventDefault();
          target.focus();
          target.click();
        }
      },
      onMouseDown(event: MouseEvent) {
        // Prevent text selection on double click.
        if (event.detail > 1) event.preventDefault();
      },
    },
  });
}

export interface FieldDescriptionProps extends BaseUIComponentProps<'p', FieldRootState> {}

/** A paragraph with additional information about the field. Renders a `<p>`. */
function FieldDescription(props: FieldDescriptionProps) {
  const field = useFieldControl();
  const id = props.id ?? createBaseUIId('field-description');
  if (field) onCleanup(field.addMessageId(id));
  return renderElement({
    tag: 'p',
    props,
    state: field?.state,
    stateAttributesMapping: fieldValidityMapping,
    internal: { id },
  });
}

export interface FieldErrorProps extends BaseUIComponentProps<'div', FieldRootState> {
  /** `true` to always show, or a ValidityState key to show only for that failure. */
  match?: boolean | Exclude<keyof FieldValidityState, 'valid'> | 'customError';
}

/** An error message displayed if the field control fails validation. Renders a `<div>`. */
function FieldError(props: FieldErrorProps) {
  const field = useFieldControl();
  const form = useFormContext();
  const id = props.id ?? createBaseUIId('field-error');
  const formError = () => {
    const name = field?.name();
    const e = name ? form?.errors()[name] : undefined;
    return e == null ? [] : Array.isArray(e) ? e : [e];
  };
  const rendered = () => {
    if (!field) return props.match === true;
    if (props.match === true) return true;
    if (field.disabled()) return false;
    if (typeof props.match === 'string') return !!field.validity().state[props.match];
    return formError().length > 0 || field.invalid();
  };
  const messages = () => {
    if (typeof props.match !== 'string' && formError().length) return formError();
    return field?.validity().errors ?? [];
  };

  return (
    <Show when={rendered()}>
      {(() => {
        if (field) onCleanup(field.addMessageId(id));
        return renderElement({
          tag: 'div',
          props,
          state: field?.state,
          stateAttributesMapping: fieldValidityMapping,
          omit: ['match'],
          internal: {
            id,
            get children() {
              const m = messages();
              if (m.length > 1)
                return (
                  <ul>
                    {m.map((msg) => (
                      <li>{msg}</li>
                    ))}
                  </ul>
                );
              return m[0];
            },
          },
        });
      })()}
    </Show>
  );
}

export interface FieldControlState extends FieldRootState {}

export interface FieldControlProps extends Omit<BaseUIComponentProps<'input', FieldControlState>, 'value'> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string, details: BaseUIChangeEventDetails) => void;
}

/** The form control to label and validate. Renders an `<input>`. */
function FieldControl(props: FieldControlProps) {
  const field = useFieldControl();
  if (props.id) field?.setControlId(props.id);
  const [value, setValue] = createControllableSignal({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? '',
  });
  const [ownFocused, setOwnFocused] = createSignal(false);
  const [ownDirty, setOwnDirty] = createSignal(false);
  const state: FieldControlState = field?.state ?? {
    disabled: false,
    touched: false,
    get dirty() {
      return ownDirty();
    },
    valid: null,
    get filled() {
      return value() !== '';
    },
    get focused() {
      return ownFocused();
    },
  };
  const disabled = () => !!props.disabled || !!field?.disabled();

  return renderElement({
    tag: 'input',
    props,
    state,
    stateAttributesMapping: fieldValidityMapping,
    omit: ['value', 'defaultValue', 'onValueChange', 'disabled'],
    ref: (el: HTMLInputElement) => field?.registerControl(el, () => el.value),
    internal: [
      fieldControlProps(field),
      {
        get id() {
          return field?.controlId() ?? props.id;
        },
        get name() {
          return field?.name();
        },
        get disabled() {
          return disabled() || undefined;
        },
        get value() {
          return value();
        },
        onInput(event: InputEvent) {
          const next = (event.currentTarget as HTMLInputElement).value;
          const details = createChangeEventDetails(REASONS.none, event);
          props.onValueChange?.(next, details);
          if (details.isCanceled) {
            (event.currentTarget as HTMLInputElement).value = value();
            return;
          }
          setValue(next);
          setOwnDirty(true);
          field?.markDirty(next);
        },
        onFocus() {
          setOwnFocused(true);
          field?.setFocused(true);
        },
        onBlur() {
          setOwnFocused(false);
          field?.setFocused(false);
          field?.markTouched();
        },
      },
    ],
  });
}

export interface FieldValidityProps {
  children: (validity: FieldValidityData) => JSX.Element;
}

/** Renders its children function with the field's validity data. */
function FieldValidity(props: FieldValidityProps) {
  const field = useFieldControl();
  return <>{field ? props.children(field.validity()) : null}</>;
}

export const Field = {
  Root: FieldRoot,
  Label: FieldLabel,
  Description: FieldDescription,
  Error: FieldError,
  Control: FieldControl,
  Validity: FieldValidity,
};
