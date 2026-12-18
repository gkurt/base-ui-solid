import { createContext, useContext, type Accessor } from 'solid-js';

/**
 * What a form control (Input, Checkbox, Switch, Slider, ...) reads from an enclosing <Field.Root>.
 * Every control must work without a Field too, so `useFieldControl()` may return undefined.
 */
export interface FieldControlContext {
  /** id the control should use (Field.Label points `for` at it). */
  controlId: Accessor<string>;
  labelId: Accessor<string | undefined>;
  /** Space-separated ids of Description + Error parts. */
  describedBy: Accessor<string | undefined>;
  name: Accessor<string | undefined>;
  disabled: Accessor<boolean>;
  invalid: Accessor<boolean>;
  /** Called by the control when its value changes. */
  markDirty(value: unknown): void;
  /** Called on blur. */
  markTouched(): void;
  setFocused(focused: boolean): void;
  /** Controls register a getter for their validity-relevant element so Field can validate. */
  registerControl(el: HTMLElement | undefined, getValue: () => unknown): void;
}

export const FieldControlContextObject = createContext<FieldControlContext>();
export const useFieldControl = () => useContext(FieldControlContextObject);
