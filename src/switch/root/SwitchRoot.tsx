// Port of packages/react/src/switch/root/SwitchRoot.tsx
// Solid:
// - props are read lazily (getters); the component's `ref` stays in the element props, which
//   `useRenderElement` attaches first, as upstream's `[forwardedRef, switchRef, buttonRef]`.
// - the element is rendered as the provider's child so its children resolve the context
//   (PORTING.md).
// - the hidden input handles the change from its native `click`, as React's checkbox `onChange`
//   does (the event carries the modifier keys). Solid has no controlled inputs: `checked`
//   is only written to the element when the state changes, so the handler puts the element back
//   to the current state and lets the state write apply the new one. A change the consumer
//   cancels, or a controlled `checked` it doesn't update, leaves the input as it was, as React's
//   controlled input does.
// - refs are never called with `null`: the input refs are released on cleanup.
import { createEffect, merge, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { visuallyHiddenInput, visuallyHiddenInputPinned } from '../../base-utils/visuallyHidden';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps, NonNativeButtonProps } from '../../internals/types';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useButton } from '../../internals/use-button';
import { SwitchRootContext } from './SwitchRootContext';
import { stateAttributesMapping } from '../stateAttributesMapping';
import { dispatchClickWithModifiers } from '../../utils/dispatchClickWithModifiers';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useRegisterFieldControl } from '../../internals/field-register-control/useRegisterFieldControl';
import { useFormContext } from '../../internals/form-context/FormContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { useAriaLabelledBy } from '../../internals/labelable-provider/useAriaLabelledBy';
import { resolveRenderedAriaLabel } from '../../internals/resolveRenderedAriaLabel';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { useValueChanged } from '../../internals/useValueChanged';
import { handleHiddenInputInvalid } from '../../internals/handleHiddenInputInvalid';
import { mergeProps } from '../../merge-props';

type InputEvent<E extends Event> = E & { currentTarget: HTMLInputElement };
type RefProp<T> = ((instance: T) => void) | { current: T | null } | undefined;

/**
 * Represents the switch itself.
 * Renders a `<span>` element and a hidden `<input>` beside.
 *
 * Documentation: [Base UI Switch](https://base-ui.com/react/components/switch)
 */
export function SwitchRoot(componentProps: SwitchRoot.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'checked',
    'class',
    'defaultChecked',
    'aria-labelledby',
    'form',
    'id',
    'inputRef',
    'name',
    'nativeButton',
    'onCheckedChange',
    'readOnly',
    'required',
    'disabled',
    'render',
    'uncheckedValue',
    'value',
    'style',
  );

  const nativeButton = () => componentProps.nativeButton ?? false;
  const readOnly = () => componentProps.readOnly ?? false;
  const required = () => componentProps.required ?? false;

  const { clearErrors } = useFormContext();
  const fieldRootContext = useFieldRootContext();
  const { setTouched, setDirty, validation } = fieldRootContext;
  const labelableContext = useLabelableContext();

  const disabled = () => fieldRootContext.disabled || (componentProps.disabled ?? false);
  const name = () => fieldRootContext.name ?? componentProps.name;

  const inputRef = { current: null as HTMLInputElement | null };
  const handleInputRef = useMergedRefs<HTMLInputElement>(
    inputRef,
    untrack(() => componentProps.inputRef) as RefProp<HTMLInputElement>,
    validation.inputRef,
  );

  const switchRef = { current: null as HTMLElement | null };
  const setFocused = useSetFieldFocused(disabled, switchRef);

  const id = useBaseUiId();

  const controlId = useLabelableId({
    get id() {
      return componentProps.id;
    },
  });
  const hiddenInputId = () => (nativeButton() ? undefined : controlId());

  const [checked, setCheckedState] = useControlled({
    controlled: () => componentProps.checked,
    default: Boolean(untrack(() => componentProps.defaultChecked)),
    name: 'Switch',
    state: 'checked',
  });

  useRegisterFieldControl(
    switchRef,
    id,
    checked,
    undefined,
    () => !disabled(),
    () => componentProps.name,
  );

  // Solid: the filled state is a source FieldRoot reads (upstream: `setFilled` from an effect).
  onCleanup(fieldRootContext.registerFilledSource(checked));

  useValueChanged(checked, () => {
    // Solid: runs in an effect callback, so the latest values are read untracked.
    const currentChecked = untrack(checked);
    clearErrors(untrack(name));
    setDirty(currentChecked !== untrack(() => fieldRootContext.validityData.initialValue));

    validation.change(currentChecked);
  });

  // Solid: refs are never called with `null`, so the element refs are released on cleanup.
  onCleanup(() => {
    if (validation.inputRef.current === inputRef.current) {
      validation.inputRef.current = null;
    }
    inputRef.current = null;
    switchRef.current = null;
  });

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return nativeButton();
    },
  });
  const ariaLabelledBy = useAriaLabelledBy(
    () => componentProps['aria-labelledby'],
    () => labelableContext.labelId,
    inputRef,
    () => !nativeButton(),
    hiddenInputId,
    () => resolveRenderedAriaLabel(componentProps as { 'aria-label'?: string | undefined }),
  );

  const rootProps = {
    get id() {
      return nativeButton() ? controlId() : id();
    },
    role: 'switch',
    get 'aria-checked'() {
      return checked();
    },
    get 'aria-readonly'() {
      return readOnly() || undefined;
    },
    get 'aria-required'() {
      return required() || undefined;
    },
    get 'aria-labelledby'() {
      return ariaLabelledBy();
    },
    onFocus() {
      setFocused(true);
    },
    onBlur() {
      const element = inputRef.current;
      if (!element || untrack(disabled)) {
        return;
      }

      setTouched(true);
      setFocused(false);

      if (untrack(() => fieldRootContext.validationMode) === 'onBlur') {
        validation.commit(element.checked);
      }
    },
    onClick(event: MouseEvent) {
      if (untrack(readOnly) || untrack(disabled)) {
        return;
      }

      event.preventDefault();

      const input = inputRef.current;
      if (!input) {
        return;
      }

      dispatchClickWithModifiers(input, event);
    },
  };

  // Solid: upstream's input `onChange`. React's checkbox `onChange` listens to the native `click`
  // (which carries the modifier keys of `dispatchClickWithModifiers`), not to `change`, so the
  // input's `onClick` calls it.
  const handleInputChange = (event: InputEvent<MouseEvent>) => {
    const input = event.currentTarget;
    const nextChecked = input.checked;
    // Solid: put the element back to the current state (see the header).
    input.checked = untrack(checked);

    // Workaround for https://github.com/react/react/issues/9023
    if (event.defaultPrevented) {
      return;
    }

    if (untrack(readOnly)) {
      event.preventDefault();
      return;
    }

    const eventDetails = createChangeEventDetails(REASONS.none, event);

    componentProps.onCheckedChange?.(nextChecked, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    setCheckedState(nextChecked);
  };

  const inputProps = mergeProps<HTMLProps>(
    validation.getValidationProps(disabled),
    {
      get checked() {
        return checked();
      },
      get disabled() {
        return disabled();
      },
      get form() {
        return componentProps.form;
      },
      get id() {
        return hiddenInputId();
      },
      get name() {
        return name();
      },
      get required() {
        return required();
      },
      get style() {
        return name() ? visuallyHiddenInput : visuallyHiddenInputPinned;
      },
      onInvalid: handleHiddenInputInvalid,
      tabindex: -1,
      type: 'checkbox',
      'aria-hidden': true,
      ref: handleInputRef,
      onClick(event: InputEvent<MouseEvent>) {
        // The click dispatched from the root's `onClick` is an implementation detail
        // and must not reach ancestors, which already receive the original click.
        event.stopPropagation();
        // Solid: see `handleInputChange`.
        handleInputChange(event);
      },
      onFocus() {
        switchRef.current?.focus();
      },
    },
    // React <19 sets an empty value if `undefined` is passed explicitly
    // To avoid this, we only set the value if it's defined
    createLiveProps(() =>
      componentProps.value !== undefined ? { value: componentProps.value } : EMPTY_OBJECT,
    ),
  );

  const state: SwitchRootState = merge(fieldRootContext.state, {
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
  }) as SwitchRootState;

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() =>
      useRenderElement('span', componentProps, {
        state,
        ref: [switchRef, buttonRef],
        props: [
          rootProps,
          elementProps,
          getButtonProps,
          // Solid: `getValidationProps` copies the props it receives into a memo, which would
          // re-create `children` whenever a prop changes, so they skip the copy.
          (props: HTMLProps) =>
            mergeProps(validation.getValidationProps(disabled, omit(props, 'children')), {
              get children() {
                return props.children;
              },
            }),
        ],
        stateAttributesMapping,
      }),
    );

  return (
    <SwitchRootContext value={state}>
      {renderElement()}
      <Show when={!checked() && name() && componentProps.uncheckedValue !== undefined}>
        <input
          type="hidden"
          form={componentProps.form}
          name={name()}
          value={componentProps.uncheckedValue}
          disabled={disabled()}
        />
      </Show>
      <input {...inputProps} />
    </SwitchRootContext>
  );
}

export interface SwitchRootState extends FieldRootState {
  /**
   * Whether the switch is currently active.
   */
  checked: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the user should be unable to activate or deactivate the switch.
   */
  readOnly: boolean;
  /**
   * Whether the user must activate the switch before submitting a form.
   */
  required: boolean;
}

export interface SwitchRootProps
  extends
    NonNativeButtonProps,
    Omit<BaseUIComponentProps<'span', SwitchRootState>, 'onChange' | 'id' | 'aria-labelledby'> {
  /**
   * The id of the hidden input element.
   *
   * When `nativeButton` is `true`, the id is applied to the root element.
   */
  id?: string | undefined;
  /**
   * Solid: narrowed from the JSX attribute type.
   */
  'aria-labelledby'?: string | undefined;
  /**
   * Whether the switch is currently active.
   *
   * To render an uncontrolled switch, use the `defaultChecked` prop instead.
   */
  checked?: boolean | undefined;
  /**
   * Whether the switch is initially active.
   *
   * To render a controlled switch, use the `checked` prop instead.
   * @default false
   */
  defaultChecked?: boolean | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * A ref to access the hidden `<input>` element.
   */
  inputRef?: ((instance: HTMLInputElement) => void) | { current: HTMLInputElement | null } | undefined;
  /**
   * Identifies the field when a form is submitted.
   */
  name?: string | undefined;
  /**
   * Identifies the form that owns the hidden input.
   * Useful when the switch is rendered outside the form.
   */
  form?: string | undefined;
  /**
   * Event handler called when the switch is activated or deactivated.
   */
  onCheckedChange?:
    ((checked: boolean, eventDetails: SwitchRoot.ChangeEventDetails) => void) | undefined;
  /**
   * Whether the user should be unable to activate or deactivate the switch.
   * @default false
   */
  readOnly?: boolean | undefined;
  /**
   * Whether the user must activate the switch before submitting a form.
   * @default false
   */
  required?: boolean | undefined;
  /**
   * The value submitted with the form when the switch is on.
   * By default, switch submits the "on" value, matching native checkbox behavior.
   */
  value?: string | undefined;
  /**
   * The value submitted with the form when the switch is off.
   * By default, unchecked switches do not submit any value, matching native checkbox behavior.
   */
  uncheckedValue?: string | undefined;
}

export type SwitchRootChangeEventReason = typeof REASONS.none;
export type SwitchRootChangeEventDetails = BaseUIChangeEventDetails<SwitchRoot.ChangeEventReason>;

export namespace SwitchRoot {
  export type State = SwitchRootState;
  export type Props = SwitchRootProps;
  export type ChangeEventReason = SwitchRootChangeEventReason;
  export type ChangeEventDetails = SwitchRootChangeEventDetails;
}
