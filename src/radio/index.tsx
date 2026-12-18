import { createContext, Show, useContext } from 'solid-js';
import { buttonProps, renderElement, visuallyHidden, type BaseUIComponentProps } from '../utils';
import { useRadioGroupContext } from '../radio-group/context';

export interface RadioRootState {
  checked: boolean;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
}

const radioMapping = {
  checked: (v: boolean) => (v ? { 'data-checked': '' } : { 'data-unchecked': '' }),
};

const RadioContext = createContext<RadioRootState | null>(null);

export interface RadioRootProps extends Omit<BaseUIComponentProps<'span', RadioRootState>, 'value'> {
  /** The unique identifying value of the radio in a group. */
  value: unknown;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  nativeButton?: boolean;
  inputRef?: (el: HTMLInputElement) => void;
}

/** Represents the radio button itself. Renders a `<span>` and a hidden `<input>` beside it. */
function RadioRoot(props: RadioRootProps) {
  const group = useRadioGroupContext();
  const item = group?.composite.item();
  const el = () => item?.el();
  const checked = () => group?.value() === props.value;
  const disabled = () => !!props.disabled || !!group?.disabled();
  const readOnly = () => !!props.readOnly || !!group?.readOnly();
  const required = () => !!props.required || !!group?.required();

  const state: RadioRootState = {
    get checked() {
      return checked();
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return readOnly();
    },
    get required() {
      return required();
    },
  };

  const select = (event: Event) => {
    if (disabled() || readOnly()) return;
    group?.select(props.value, event);
  };

  const root = () => renderElement({
    tag: 'span',
    props,
    state,
    stateAttributesMapping: radioMapping,
    omit: ['value', 'disabled', 'readOnly', 'required', 'nativeButton', 'inputRef'],
    ref: (e: HTMLElement) => {
      item?.ref(e);
      group?.registerValue(e, props.value);
    },
    internal: [
      buttonProps({ disabled, native: () => !!props.nativeButton }),
      group?.composite.itemProps(el),
      {
        role: 'radio',
        // The checked radio is the group's tab stop (Base UI semantics). Computed here rather
        // than via the composite's highlight, whose DOM ordering settles a microtask later.
        get tabindex() {
          if (!group) return undefined;
          if (group.value() != null) return checked() ? 0 : -1;
          return group.composite.itemProps(el).tabindex;
        },
        get 'aria-checked'() {
          return checked();
        },
        get 'aria-readonly'() {
          return readOnly() || undefined;
        },
        get 'aria-required'() {
          return required() || undefined;
        },
        onClick: select,
        // Arrow-key focus also selects (handled by the group); plain focus doesn't.
      },
    ],
  });

  return (
    <RadioContext value={state}>
      {root()}
      <input
        ref={props.inputRef}
        type="radio"
        tabindex={-1}
        aria-hidden="true"
        style={visuallyHidden}
        checked={checked()}
        disabled={disabled()}
        required={required()}
        name={group?.name()}
        value={String(props.value)}
        onChange={(e) => {
          if (e.currentTarget.checked && !checked()) select(e);
        }}
      />
    </RadioContext>
  );
}

export interface RadioIndicatorProps extends BaseUIComponentProps<'span', RadioRootState> {
  keepMounted?: boolean;
}

/** Indicates whether the radio button is selected. Renders a `<span>`. */
function RadioIndicator(props: RadioIndicatorProps) {
  const state = useContext(RadioContext)!;
  return (
    <Show when={props.keepMounted || state.checked}>
      {renderElement({ tag: 'span', props, state, stateAttributesMapping: radioMapping, omit: ['keepMounted'] })}
    </Show>
  );
}

export const Radio = { Root: RadioRoot, Indicator: RadioIndicator };
