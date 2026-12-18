import { createContext, useContext, type Accessor } from 'solid-js';

export interface FieldValidityState {
  badInput: boolean;
  customError: boolean;
  patternMismatch: boolean;
  rangeOverflow: boolean;
  rangeUnderflow: boolean;
  stepMismatch: boolean;
  tooLong: boolean;
  tooShort: boolean;
  typeMismatch: boolean;
  valueMissing: boolean;
  /** `null` until validation has run. */
  valid: boolean | null;
}

export interface FieldValidityData {
  state: FieldValidityState;
  error: string;
  errors: string[];
  value: unknown;
  initialValue: unknown;
}

export interface FieldRootState {
  disabled: boolean;
  touched: boolean;
  dirty: boolean;
  valid: boolean | null;
  filled: boolean;
  focused: boolean;
}

/**
 * What a form control (Input, Checkbox, Switch, Slider, ...) reads from an enclosing <Field.Root>.
 * Every control must work without a Field too, so `useFieldControl()` may return undefined.
 */
export interface FieldControlContext {
  /** id the control should use (Field.Label points `for` at it). */
  controlId: Accessor<string>;
  setControlId(id: string | undefined): void;
  labelId: Accessor<string | undefined>;
  setLabelId(id: string | undefined): void;
  /** Space-separated ids of Description + Error parts. */
  describedBy: Accessor<string | undefined>;
  /** Registers a message id (Description/Error) for aria-describedby; returns an unregister fn. */
  addMessageId(id: string): () => void;
  name: Accessor<string | undefined>;
  disabled: Accessor<boolean>;
  invalid: Accessor<boolean>;
  /** Called by the control when its value changes. */
  markDirty(value: unknown): void;
  /** Called on blur. */
  markTouched(): void;
  setFocused(focused: boolean): void;
  setFilled(filled: boolean): void;
  /** Controls register a getter for their validity-relevant element so Field can validate. */
  registerControl(el: HTMLElement | undefined, getValue: () => unknown): void;
  /** Reactive field state (for data attributes on parts and controls). */
  state: FieldRootState;
  validity: Accessor<FieldValidityData>;
  validate(): boolean;
}

// `null` default: controls work outside a Field (Solid 2.0 default-less contexts throw).
export const FieldControlContextObject = createContext<FieldControlContext | null>(null);
export const useFieldControl = () => useContext(FieldControlContextObject) ?? undefined;

export const fieldValidityMapping = {
  valid: (v: boolean | null) => (v === true ? { 'data-valid': '' } : v === false ? { 'data-invalid': '' } : null),
};
