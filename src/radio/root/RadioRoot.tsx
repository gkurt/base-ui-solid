// Port of packages/react/src/radio/root/RadioRoot.tsx
// Solid:
// - props and the group context are read lazily (getters); the component's `ref` stays in the
//   element props, which attach first, as upstream's `[forwardedRef, radioRef, buttonRef]`.
// - the group context is fixed at setup, so the branch between the plain element and the
//   `CompositeItem` is decided once (upstream: `enabled: !isRadioGroup`). The element is rendered
//   as the provider's child so its children resolve the context (PORTING.md).
// - the hidden input binds the native `change` event. Solid has no controlled inputs: `checked`
//   is only written to the element when the state changes, so the handler puts the element back
//   to the current state and lets the state write apply the new one (a canceled change leaves it
//   as it was, as React's controlled input does).
// - refs are never called with `null`: the merged input ref is detached on cleanup, which runs
//   the registrations' cleanups as React's unmount does.
import { createEffect, merge, omit, onCleanup, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { visuallyHiddenInput, visuallyHiddenInputPinned } from '../../base-utils/visuallyHidden';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { createLiveProps } from '../../base-utils/createLiveProps';
import type { BaseUIComponentProps, HTMLProps, NonNativeButtonProps } from '../../internals/types';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { NOOP } from '../../internals/noop';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';
import { dispatchClickWithModifiers } from '../../utils/dispatchClickWithModifiers';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useRenderElement } from '../../internals/useRenderElement';
import { useButton } from '../../internals/use-button';
import { ACTIVE_COMPOSITE_ITEM } from '../../internals/composite/constants';
import { CompositeItem } from '../../internals/composite/item/CompositeItem';
import { useCompositeRootContext } from '../../internals/composite/root/CompositeRootContext';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useFieldItemContext } from '../../field/item/FieldItemContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { useAriaLabelledBy } from '../../internals/labelable-provider/useAriaLabelledBy';
import { resolveRenderedAriaLabel } from '../../internals/resolveRenderedAriaLabel';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { useRadioGroupContext } from '../../radio-group/RadioGroupContext';
import { serializeValue } from '../../internals/serializeValue';
import { handleHiddenInputInvalid } from '../../internals/handleHiddenInputInvalid';
import { mergeProps } from '../../merge-props';
import { RadioRootContext } from './RadioRootContext';

type InputEvent<E extends Event> = E & { currentTarget: HTMLInputElement };
type RefProp<T> = ((instance: T) => void) | { current: T | null } | undefined;

/**
 * Represents the radio button itself.
 * Renders a `<span>` element and a hidden `<input>` beside.
 *
 * Documentation: [Base UI Radio](https://base-ui.com/react/components/radio-group)
 */
export function RadioRoot<Value>(componentProps: RadioRoot.Props<Value>): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'disabled',
    'readOnly',
    'required',
    'aria-labelledby',
    'value',
    'inputRef',
    'nativeButton',
    'id',
    'style',
  );

  const nativeButton = () => componentProps.nativeButton ?? false;

  const groupContext = useRadioGroupContext();
  const compositeRootContext = useCompositeRootContext(true);
  const syncTabStop = groupContext ? compositeRootContext?.syncTabStop : undefined;

  const validation = groupContext?.validation;
  const setCheckedValue = groupContext?.setCheckedValue ?? NOOP;
  const setTouched = groupContext?.setTouched ?? NOOP;
  const registerInputRef = groupContext?.registerInputRef ?? NOOP;
  const disabledGroup = () => groupContext?.disabled;
  const touched = () => groupContext?.touched ?? false;

  const fieldRootContext = useFieldRootContext();
  const { setTouched: setFieldTouched, setFilled } = fieldRootContext;
  const fieldItemContext = useFieldItemContext();
  const labelableContext = useLabelableContext();
  const { getDescriptionProps } = labelableContext;

  const disabled = () =>
    (fieldRootContext.disabled ||
      fieldItemContext.disabled ||
      disabledGroup() ||
      componentProps.disabled) ??
    false;
  const readOnly = () => (groupContext?.readOnly || componentProps.readOnly) ?? false;
  const required = () => (groupContext?.required || componentProps.required) ?? false;

  const checked = () =>
    groupContext ? groupContext.checkedValue === componentProps.value : componentProps.value === '';

  const radioRef = { current: null as HTMLElement | null };
  const setFieldFocused = useSetFieldFocused(disabled, radioRef);
  const inputRef = { current: null as HTMLInputElement | null };

  const registerFieldInput = validation?.registerInput;
  const registerInput = (element: HTMLInputElement) =>
    registerFieldInput?.(element, { controlRef: radioRef, value: undefined });
  // Solid: `registerInputRef` reads the input's `disabled` and `checked`, which Solid applies after
  // the element's refs (React applies props first). It is registered from the effect below instead,
  // which runs once the attributes are applied, and the cleanup it returns runs on unmount (upstream:
  // the ref cleanup).
  const mergedInputRef = useMergedRefs<HTMLInputElement>(
    untrack(() => componentProps.inputRef) as RefProp<HTMLInputElement>,
    inputRef,
    registerInput,
  );
  let unregisterInputRef: void | (() => void);
  // Solid: detach the input on unmount (see the header).
  onCleanup(() => {
    unregisterInputRef?.();
    unregisterInputRef = undefined;
    (mergedInputRef as ((instance: HTMLInputElement | null) => void) | null)?.(null);
    radioRef.current = null;
  });

  onSettled(() => {
    if (inputRef.current?.checked) {
      setFilled(true);
    }
  });

  createEffect(
    () => [checked(), disabled()] as const,
    ([currentChecked, currentDisabled]) => {
      if (inputRef.current) {
        const cleanup = registerInputRef(
          currentDisabled && currentChecked ? null : inputRef.current,
        );
        // Solid: keep the cleanup for unmount (see `mergedInputRef`).
        if (cleanup) {
          unregisterInputRef = cleanup;
        }
      }
    },
  );

  // The group's tab stop is chosen on mount, so it has to follow later changes.
  createEffect(
    () => [checked(), disabled()] as const,
    () => {
      syncTabStop?.();
    },
  );

  const id = useBaseUiId();
  const inputId = useLabelableId({
    get id() {
      return componentProps.id;
    },
  });
  const hiddenInputId = () => (nativeButton() ? undefined : inputId());
  const ariaLabelledBy = useAriaLabelledBy(
    () => componentProps['aria-labelledby'],
    () => labelableContext.labelId,
    inputRef,
    () => !nativeButton(),
    hiddenInputId,
    () => resolveRenderedAriaLabel(componentProps as { 'aria-label'?: string | undefined }),
  );

  const rootProps = createLiveProps(() => ({
    role: 'radio',
    'aria-checked': checked(),
    'aria-labelledby': ariaLabelledBy(),
    [ACTIVE_COMPOSITE_ITEM as string]: checked() ? '' : undefined,
    id: nativeButton() ? inputId() : id(),
    // Only a fully disabled group leaves the tab order. A single disabled radio
    // keeps the composite tab index.
    ...(disabledGroup() && { tabindex: -1 }),
    onKeyDown: handleKeyDown,
    onClick: handleClick,
    onFocus: handleFocus,
    onBlur: handleBlur,
  }));

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      // Radio only activates with Space. Preventing the keydown's default
      // stops useButton from turning Enter into a click.
      event.preventDefault();
    }
  }

  function handleClick(event: MouseEvent) {
    if (event.defaultPrevented || untrack(disabled) || untrack(readOnly)) {
      return;
    }

    event.preventDefault();

    const input = inputRef.current;
    if (!input) {
      return;
    }

    dispatchClickWithModifiers(input, event);
  }

  function handleFocus(event: FocusEvent) {
    setFieldFocused(true);

    if (event.defaultPrevented || untrack(disabled) || untrack(readOnly) || !untrack(touched)) {
      return;
    }

    inputRef.current?.click();

    setTouched(false);
  }

  function handleBlur() {
    // A grouped radio's exit is cleared by the group's `contains`-guarded blur handler, so
    // radio-to-radio moves inside the group don't churn the focused state.
    if (!groupContext) {
      setFieldFocused(false);
    }
  }

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return nativeButton();
    },
    composite: false,
  });

  let lastClickEvent: MouseEvent | null = null;
  const inputProps = mergeProps<HTMLProps>(
    {
      type: 'radio',
      ref: mergedInputRef,
      get form() {
        return groupContext?.form;
      },
      get id() {
        return hiddenInputId();
      },
      get name() {
        return groupContext?.name;
      },
      tabindex: -1,
      get style() {
        return groupContext?.name ? visuallyHiddenInput : visuallyHiddenInputPinned;
      },
      onInvalid: handleHiddenInputInvalid,
      'aria-hidden': true,
    },
    createLiveProps(() =>
      componentProps.value !== undefined
        ? { value: serializeValue(componentProps.value) }
        : EMPTY_OBJECT,
    ),
    {
      get disabled() {
        return disabled();
      },
      get checked() {
        return checked();
      },
      get required() {
        return required();
      },
      get readonly() {
        return readOnly();
      },
      onChange(event: InputEvent<Event>) {
        // Solid: put the element back to the current state (see the header).
        event.currentTarget.checked = untrack(checked);
        const clickEvent = lastClickEvent;
        lastClickEvent = null;

        // Workaround for https://github.com/react/react/issues/9023
        if (event.defaultPrevented) {
          return;
        }

        const value = untrack(() => componentProps.value);
        if (untrack(disabled) || untrack(readOnly) || value === undefined) {
          return;
        }

        // Solid: React's `onChange` for radios is driven by the `click` event, so its native event
        // is the click (with its modifier keys). Use the click that toggled the input.
        const nativeEvent = clickEvent ?? event;
        const details = createChangeEventDetails(REASONS.none, nativeEvent);

        setCheckedValue(value, details);

        if (details.isCanceled) {
          return;
        }

        setFieldTouched(true);
      },
      onClick(event: MouseEvent) {
        // Solid: remembered for `onChange` (see there).
        lastClickEvent = event;
        // Clicks dispatched on the input from the root's `onClick` and `onFocus` are an
        // implementation detail and must not reach ancestors.
        event.stopPropagation();
      },
      onFocus() {
        radioRef.current?.focus();
      },
    },
  );

  const state: RadioRootState = merge(fieldRootContext.state, {
    get required() {
      return required();
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return readOnly();
    },
    get checked() {
      return checked();
    },
  }) as RadioRootState;

  const isRadioGroup = groupContext !== undefined;

  const refs = [radioRef, buttonRef];
  const props = [
    rootProps,
    elementProps,
    getButtonProps,
    getDescriptionProps,
    validation
      ? // Solid: `getValidationProps` copies the props it receives into a memo, which would
        // re-create `children` whenever a prop changes, so they skip the copy.
        (validationProps: HTMLProps) =>
          mergeProps(validation.getValidationProps(disabled, omit(validationProps, 'children')), {
            get children() {
              return validationProps.children;
            },
          })
      : EMPTY_OBJECT,
  ];

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() =>
      isRadioGroup ? (
        <CompositeItem
          tag="span"
          render={componentProps.render}
          class={componentProps.class}
          style={componentProps.style}
          state={state}
          refs={refs}
          props={props}
          stateAttributesMapping={stateAttributesMapping}
        />
      ) : (
        useRenderElement('span', componentProps, {
          state,
          ref: refs,
          props,
          stateAttributesMapping,
        })
      ),
    );

  return (
    <RadioRootContext value={state}>
      {renderElement()}
      <input {...inputProps} />
    </RadioRootContext>
  );
}

export interface RadioRootState extends FieldRootState {
  /**
   * Whether the radio button is currently selected.
   */
  checked: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the user should be unable to select the radio button.
   */
  readOnly: boolean;
  /**
   * Whether the user must choose a value before submitting a form.
   */
  required: boolean;
  /**
   * Whether the radio button has been touched (when wrapped in Field.Root).
   */
  touched: boolean;
  /**
   * Whether the radio button's value has changed from its initial value (when wrapped in Field.Root).
   */
  dirty: boolean;
  /**
   * Whether the radio button is in a valid state (when wrapped in Field.Root).
   */
  valid: boolean | null;
  /**
   * Whether the radio button has a value (when wrapped in Field.Root).
   */
  filled: boolean;
  /**
   * Whether the radio button is focused (when wrapped in Field.Root).
   */
  focused: boolean;
}

export interface RadioRootProps<Value = any>
  extends
    NonNativeButtonProps,
    Omit<BaseUIComponentProps<'span', RadioRootState>, 'value' | 'id' | 'aria-labelledby'> {
  /**
   * The unique identifying value of the radio in a group.
   */
  value: Value;
  /**
   * Solid: narrowed from the JSX attribute type.
   */
  id?: string | undefined;
  /**
   * Solid: narrowed from the JSX attribute type.
   */
  'aria-labelledby'?: string | undefined;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled?: boolean | undefined;
  /**
   * Whether the user must choose a value before submitting a form.
   */
  required?: boolean | undefined;
  /**
   * Whether the user should be unable to select the radio button.
   */
  readOnly?: boolean | undefined;
  /**
   * A ref to access the hidden input element.
   */
  inputRef?:
    | ((instance: HTMLInputElement) => void)
    | { current: HTMLInputElement | null }
    | undefined;
}

export namespace RadioRoot {
  export type State = RadioRootState;
  export type Props<TValue = any> = RadioRootProps<TValue>;
}
