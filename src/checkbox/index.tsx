import { createContext, createRenderEffect, Show, useContext } from 'solid-js';
import {
  buttonProps,
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  renderElement,
  REASONS,
  visuallyHidden,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
} from '../utils';
import { fieldValidityMapping, useFieldControl, type FieldRootState } from '../field/context';
import { fieldControlProps } from '../field';
import { useCheckboxGroupContext } from '../checkbox-group/context';

export interface CheckboxRootState extends FieldRootState {
  checked: boolean;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
  indeterminate: boolean;
}

export const checkboxMapping = {
  checked: (v: boolean, s: { indeterminate: boolean }) =>
    s.indeterminate ? null : v ? { 'data-checked': '' } : { 'data-unchecked': '' },
  ...fieldValidityMapping,
};

const CheckboxContext = createContext<CheckboxRootState>();

export interface CheckboxRootProps extends Omit<BaseUIComponentProps<'span', CheckboxRootState>, 'onChange'> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean, details: BaseUIChangeEventDetails) => void;
  indeterminate?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  /** Value submitted with the form, and the item's identity inside a CheckboxGroup. */
  value?: string;
  form?: string;
  /** Marks this checkbox as the "select all" parent of a CheckboxGroup with `allValues`. */
  parent?: boolean;
  nativeButton?: boolean;
  inputRef?: (el: HTMLInputElement) => void;
}

/** The checkbox itself. Renders a `<span>` and a hidden `<input>` beside it. */
function CheckboxRoot(props: CheckboxRootProps) {
  const field = useFieldControl();
  const group = useCheckboxGroupContext();
  const id = createBaseUIId('checkbox');
  const [ownChecked, setOwnChecked] = createControllableSignal({
    value: () => props.checked,
    defaultValue: () => props.defaultChecked ?? false,
  });

  const inGroup = () => !!group && (props.parent || props.value != null);
  const checked = () => {
    if (group && props.parent) {
      const all = group.allValues() ?? [];
      return all.length > 0 && all.every((v) => group.value().includes(v));
    }
    if (group && props.value != null) return group.value().includes(props.value);
    return ownChecked();
  };
  const indeterminate = () => {
    if (group && props.parent) {
      const all = group.allValues() ?? [];
      const n = all.filter((v) => group.value().includes(v)).length;
      return n > 0 && n < all.length;
    }
    return !!props.indeterminate;
  };
  const disabled = () => !!props.disabled || !!field?.disabled() || !!group?.disabled();

  const state: CheckboxRootState = {
    get checked() {
      return checked();
    },
    get indeterminate() {
      return indeterminate();
    },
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
      return checked();
    },
    get focused() {
      return !!field?.state.focused;
    },
  };

  let input: HTMLInputElement | undefined;

  const toggle = (event: Event) => {
    if (disabled() || props.readOnly) return;
    const next = indeterminate() && props.parent ? true : !checked();
    const details = createChangeEventDetails(REASONS.none, event);
    props.onCheckedChange?.(next, details);
    if (details.isCanceled) return;
    if (group && props.parent) group.setAll(next, event);
    else if (group && props.value != null) group.setItem(props.value, next, event);
    else setOwnChecked(next);
    field?.markDirty(next);
  };

  const root = () => renderElement({
    tag: 'span',
    props,
    state,
    stateAttributesMapping: checkboxMapping,
    omit: [
      'checked', 'defaultChecked', 'onCheckedChange', 'indeterminate', 'disabled', 'readOnly', 'required',
      'name', 'value', 'form', 'parent', 'nativeButton', 'inputRef',
    ],
    internal: [
      buttonProps({ disabled, native: () => !!props.nativeButton }),
      fieldControlProps(field),
      {
        role: 'checkbox',
        get id() {
          return inGroup() ? id : (field?.controlId() ?? id);
        },
        get 'aria-checked'() {
          return indeterminate() ? 'mixed' : checked();
        },
        get 'aria-readonly'() {
          return props.readOnly || undefined;
        },
        get 'aria-required'() {
          return props.required || undefined;
        },
        get 'aria-labelledby'() {
          return inGroup() ? undefined : field?.labelId();
        },
        get 'data-indeterminate'() {
          return indeterminate() ? '' : undefined;
        },
        onClick: toggle,
        onFocus: () => field?.setFocused(true),
        onBlur: () => {
          field?.setFocused(false);
          field?.markTouched();
        },
      },
    ],
  });

  return (
    <CheckboxContext.Provider value={state}>
      {root()}
      <input
        ref={(el) => {
          input = el;
          createRenderEffect(() => (el.indeterminate = indeterminate()));
          props.inputRef?.(el);
          if (!inGroup()) field?.registerControl(el, () => el.checked);
        }}
        type="checkbox"
        tabIndex={-1}
        aria-hidden="true"
        style={visuallyHidden}
        checked={checked()}
        disabled={disabled()}
        required={props.required}
        name={props.parent ? undefined : (props.name ?? (inGroup() ? field?.name() : field?.name()))}
        value={props.value ?? 'on'}
        form={props.form}
        onChange={(e) => {
          if (e.currentTarget.checked !== checked()) toggle(e);
          if (input) input.checked = checked();
        }}
      />
    </CheckboxContext.Provider>
  );
}

export interface CheckboxIndicatorProps extends BaseUIComponentProps<'span', CheckboxRootState> {
  /** Keep the indicator in the DOM while unchecked. */
  keepMounted?: boolean;
}

/** Indicates whether the checkbox is ticked. Renders a `<span>`. */
function CheckboxIndicator(props: CheckboxIndicatorProps) {
  const state = useContext(CheckboxContext)!;
  return (
    <Show when={props.keepMounted || state.checked || state.indeterminate}>
      {renderElement({
        tag: 'span',
        props,
        state,
        omit: ['keepMounted'],
        stateAttributesMapping: checkboxMapping,
        internal: {
          get 'data-indeterminate'() {
            return state.indeterminate ? '' : undefined;
          },
        },
      })}
    </Show>
  );
}

export const Checkbox = { Root: CheckboxRoot, Indicator: CheckboxIndicator };
