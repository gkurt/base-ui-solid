import { createContext, useContext } from 'solid-js';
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
import { useFieldControl } from '../field/context';

export interface SwitchRootState {
  checked: boolean;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
}

export const checkedMapping = {
  checked: (v: boolean) => (v ? { 'data-checked': '' } : { 'data-unchecked': '' }),
};

const SwitchContext = createContext<SwitchRootState>();

export interface SwitchRootProps extends Omit<BaseUIComponentProps<'span', SwitchRootState>, 'onChange'> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean, details: BaseUIChangeEventDetails) => void;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  value?: string;
  form?: string;
  nativeButton?: boolean;
  inputRef?: (el: HTMLInputElement) => void;
}

/** The switch itself. Renders a `<span>` and a hidden `<input>` beside it. */
function SwitchRoot(props: SwitchRootProps) {
  const field = useFieldControl();
  const [checked, setChecked] = createControllableSignal({
    value: () => props.checked,
    defaultValue: () => props.defaultChecked ?? false,
  });
  const disabled = () => !!props.disabled || !!field?.disabled();
  const id = createBaseUIId('switch');
  let input: HTMLInputElement | undefined;

  const state: SwitchRootState = {
    get checked() {
      return checked();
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
  };

  const toggle = (event: Event) => {
    if (disabled() || props.readOnly) return;
    const next = !checked();
    const details = createChangeEventDetails(REASONS.none, event);
    props.onCheckedChange?.(next, details);
    if (details.isCanceled) return;
    setChecked(next);
    field?.markDirty(next);
  };

  const root = renderElement({
    tag: 'span',
    props,
    state,
    stateAttributesMapping: checkedMapping,
    omit: [
      'checked', 'defaultChecked', 'onCheckedChange', 'disabled', 'readOnly', 'required',
      'name', 'value', 'form', 'nativeButton', 'inputRef',
    ],
    internal: [
      buttonProps({ disabled, native: () => !!props.nativeButton }),
      {
        role: 'switch',
        get id() {
          return field?.controlId() ?? id;
        },
        get 'aria-checked'() {
          return checked();
        },
        get 'aria-readonly'() {
          return props.readOnly || undefined;
        },
        get 'aria-required'() {
          return props.required || undefined;
        },
        get 'aria-labelledby'() {
          return field?.labelId();
        },
        get 'aria-describedby'() {
          return field?.describedBy();
        },
        onClick: toggle,
        onBlur: () => field?.markTouched(),
        onFocus: () => field?.setFocused(true),
        onFocusOut: () => field?.setFocused(false),
      },
    ],
  });

  return (
    <SwitchContext.Provider value={state}>
      {root}
      <input
        ref={(el) => {
          input = el;
          props.inputRef?.(el);
        }}
        type="checkbox"
        tabIndex={-1}
        aria-hidden="true"
        style={visuallyHidden}
        checked={checked()}
        disabled={disabled()}
        required={props.required}
        name={props.name ?? field?.name()}
        value={props.value ?? 'on'}
        form={props.form}
        onChange={(e) => {
          // Keep the hidden input in sync if something toggles it (e.g. a wrapping <label>).
          if (e.currentTarget.checked !== checked()) toggle(e);
          if (input) input.checked = checked();
        }}
      />
    </SwitchContext.Provider>
  );
}

export interface SwitchThumbProps extends BaseUIComponentProps<'span', SwitchRootState> {}

/** The movable part of the switch that indicates whether it's on or off. Renders a `<span>`. */
function SwitchThumb(props: SwitchThumbProps) {
  const state = useContext(SwitchContext)!;
  return renderElement({ tag: 'span', props, state, stateAttributesMapping: checkedMapping });
}

export const Switch = { Root: SwitchRoot, Thumb: SwitchThumb };
