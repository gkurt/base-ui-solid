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

  /** Applies a change coming from the hidden input (the single source of user changes). */
  const commit = (next: boolean, event: Event) => {
    const details = createChangeEventDetails(REASONS.none, event);
    props.onCheckedChange?.(next, details);
    if (!details.isCanceled) {
      setChecked(next);
      field?.markDirty(next);
    }
    // Re-sync the native input with the (possibly controlled or canceled) state. Writes only
    // land after a flush in Solid 2.0, so resync once the update has been applied.
    queueMicrotask(() => {
      if (input) input.checked = checked();
    });
  };

  // Lazy so children (e.g. Switch.Thumb) are created inside the context provider below.
  const root = () => renderElement({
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
        onClick(event: MouseEvent) {
          if (disabled() || props.readOnly) return;
          // Like Base UI: cancel the click's default (so a wrapping <label> doesn't also
          // activate the input) and forward it to the hidden input, which owns the change.
          event.preventDefault();
          input?.click();
        },
        onBlur: () => field?.markTouched(),
        onFocus: () => field?.setFocused(true),
        onFocusOut: () => field?.setFocused(false),
      },
    ],
  });

  return (
    <SwitchContext value={state}>
      {root()}
      <input
        ref={(el) => {
          input = el;
          props.inputRef?.(el);
        }}
        type="checkbox"
        tabindex={-1}
        aria-hidden="true"
        style={visuallyHidden}
        checked={checked()}
        disabled={disabled()}
        required={props.required}
        name={props.name ?? field?.name()}
        value={props.value ?? 'on'}
        form={props.form}
        onClick={(e) => {
          // The forwarded click must not bubble: ancestors already saw the original one.
          e.stopPropagation();
          if (props.readOnly) e.preventDefault();
        }}
        onChange={(e) => commit(e.currentTarget.checked, e)}
      />
    </SwitchContext>
  );
}

export interface SwitchThumbProps extends BaseUIComponentProps<'span', SwitchRootState> {}

/** The movable part of the switch that indicates whether it's on or off. Renders a `<span>`. */
function SwitchThumb(props: SwitchThumbProps) {
  const state = useContext(SwitchContext)!;
  return renderElement({ tag: 'span', props, state, stateAttributesMapping: checkedMapping });
}

export const Switch = { Root: SwitchRoot, Thumb: SwitchThumb };
