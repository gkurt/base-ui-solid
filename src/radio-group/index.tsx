import { createEffect } from 'solid-js';
import {
  createChangeEventDetails,
  createComposite,
  createControllableSignal,
  renderElement,
  REASONS,
  useDirection,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
} from '../utils';
import { fieldValidityMapping, useFieldControl, type FieldRootState } from '../field/context';
import { fieldControlProps } from '../field';
import { RadioGroupContext, type RadioGroupContextValue } from './context';

export interface RadioGroupState extends FieldRootState {
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
}

export interface RadioGroupProps extends BaseUIComponentProps<'div', RadioGroupState> {
  value?: unknown;
  defaultValue?: unknown;
  onValueChange?: (value: unknown, details: BaseUIChangeEventDetails) => void;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
}

/** Provides shared state to a series of radio buttons. Renders a `<div>`. */
export function RadioGroup(props: RadioGroupProps) {
  const field = useFieldControl();
  const direction = useDirection();
  const values = new WeakMap<HTMLElement, unknown>();
  const [value, setValue] = createControllableSignal<unknown>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? null,
  });
  const disabled = () => !!props.disabled || !!field?.disabled();

  const select = (next: unknown, event: Event) => {
    if (disabled() || props.readOnly || next === value()) return;
    const details = createChangeEventDetails(REASONS.none, event);
    props.onValueChange?.(next, details);
    if (details.isCanceled) return;
    setValue(next);
    field?.markDirty(next);
  };

  const composite = (createComposite({
    orientation: () => 'both',
    loop: () => true,
    direction,
    homeEnd: false,
    onNavigate: (_i, el, event) => select(values.get(el), event),
  }));

  // Keep the roving tab stop on the checked radio.
  createEffect(
    () => {
      const v = value();
      return composite.elements().findIndex((el) => values.get(el) === v);
    },
    (i) => {
      if (i !== -1) composite.setHighlightedIndex(i);
    },
  );

  const ctx: RadioGroupContextValue = {
    value,
    select,
    disabled,
    readOnly: () => !!props.readOnly,
    required: () => !!props.required,
    name: () => props.name ?? field?.name(),
    composite,
    registerValue: (el, v) => values.set(el, v),
    touched: () => field?.markTouched(),
  };

  const state: RadioGroupState = {
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return !!props.readOnly;
    },
    get required() {
      return !!props.required;
    },
    get touched() {
      return !!field?.state.touched;
    },
    get dirty() {
      return !!field?.state.dirty;
    },
    get valid() {
      return field?.state.valid ?? null;
    },
    get filled() {
      return value() != null;
    },
    get focused() {
      return !!field?.state.focused;
    },
  };

  return (
    <RadioGroupContext value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: fieldValidityMapping,
        omit: ['value', 'defaultValue', 'onValueChange', 'disabled', 'readOnly', 'required', 'name'],
        internal: [
          fieldControlProps(field),
          {
            role: 'radiogroup',
            get 'aria-required'() {
              return props.required || undefined;
            },
            get 'aria-disabled'() {
              return disabled() || undefined;
            },
            get 'aria-readonly'() {
              return props.readOnly || undefined;
            },
            get 'aria-labelledby'() {
              return field?.labelId();
            },
            onKeyDown: composite.onKeyDown,
            onFocusIn: () => field?.setFocused(true),
            onFocusOut: (e: FocusEvent) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) {
                field?.setFocused(false);
                field?.markTouched();
              }
            },
          },
        ],
      })}
    </RadioGroupContext>
  );
}
