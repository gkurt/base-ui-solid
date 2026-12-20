// Port of packages/react/src/checkbox/root/CheckboxRoot.tsx
// Solid:
// - props are read lazily (getters); the component's `ref` stays in the element props, which
//   `useRenderElement` attaches last here as upstream's `[buttonRef, controlRef, forwardedRef]`.
// - the element is rendered as the provider's child so its children resolve the context
//   (PORTING.md).
// - the group's parent/child props are a memo over the group state (upstream recomputes them each
//   render); their `onCheckedChange` closes over the values of the last computation, as upstream's
//   closes over the render's.
// - `parent` is read once, when the input ref is merged (upstream re-merges it when it changes).
// - the hidden input handles the change from its native `click`, as React's checkbox `onChange`
//   does (the event carries the modifier keys). Solid has no controlled inputs: `checked`
//   is only written to the element when the state changes, so the handler puts the element back
//   to the current state and lets the state write apply the new one. A change the consumer
//   cancels, or a controlled `checked` it doesn't update, leaves the input as it was, as React's
//   controlled input does.
// - React-only: reading the rendered element's `id` from its props. Render callbacks are expected
//   to use the `id` they are passed (see `internals/resolveRenderedId.ts`), so it is the root id.
// - refs are never called with `null`: the input registration is released on cleanup.
import { createEffect, createMemo, isStatic, merge, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useControlled } from '../../base-utils/useControlled';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { visuallyHiddenInput, visuallyHiddenInputPinned } from '../../base-utils/visuallyHidden';
import { ownerWindow } from '../../base-utils/owner';
import { getDefaultFormSubmitter } from '../../base-utils/getDefaultFormSubmitter';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { getCheckboxStateAttributesMapping } from '../utils/getCheckboxStateAttributesMapping';
import { dispatchClickWithModifiers } from '../../utils/dispatchClickWithModifiers';
import { useRenderElement } from '../../internals/useRenderElement';
import { useBaseUiId } from '../../internals/useBaseUiId';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NonNativeButtonProps,
} from '../../internals/types';
import { mergeProps } from '../../merge-props';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useButton } from '../../internals/use-button/useButton';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useRegisterFieldControl } from '../../internals/field-register-control/useRegisterFieldControl';
import { useFieldItemContext } from '../../field/item/FieldItemContext';
import { useFormContext } from '../../internals/form-context/FormContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { useAriaLabelledBy } from '../../internals/labelable-provider/useAriaLabelledBy';
import { resolveRenderedAriaLabel } from '../../internals/resolveRenderedAriaLabel';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { useCheckboxGroupContext } from '../../checkbox-group/CheckboxGroupContext';
import { CheckboxRootContext } from './CheckboxRootContext';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { useValueChanged } from '../../internals/useValueChanged';
import { handleHiddenInputInvalid } from '../../internals/handleHiddenInputInvalid';

type InputEvent<E extends Event> = E & { currentTarget: HTMLInputElement };
type RefProp<T> = ((instance: T) => void) | { current: T | null } | undefined;

export const PARENT_CHECKBOX = 'data-parent';

/**
 * Represents the checkbox itself.
 * Renders a `<span>` element and a hidden `<input>` beside.
 *
 * Documentation: [Base UI Checkbox](https://base-ui.com/react/components/checkbox)
 */
export function CheckboxRoot(componentProps: CheckboxRoot.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'checked',
    'class',
    'defaultChecked',
    'aria-labelledby',
    'disabled',
    'form',
    'id',
    'indeterminate',
    'inputRef',
    'name',
    'onCheckedChange',
    'parent',
    'readOnly',
    'render',
    'required',
    'uncheckedValue',
    'value',
    'nativeButton',
    'style',
    'ref',
  );

  const indeterminate = () => componentProps.indeterminate ?? false;
  const parent = () => componentProps.parent ?? false;
  const readOnly = () => componentProps.readOnly ?? false;
  const required = () => componentProps.required ?? false;
  const nativeButton = () => componentProps.nativeButton ?? false;

  const { clearErrors } = useFormContext();
  const fieldRootContext = useFieldRootContext();
  const { setDirty, setTouched, validation: localValidation } = fieldRootContext;
  const fieldItemContext = useFieldItemContext();
  const labelableContext = useLabelableContext();
  const { registerControlId, getDescriptionProps } = labelableContext;

  const groupContext = useCheckboxGroupContext();
  const parentContext = () =>
    groupContext?.allValues === undefined ? undefined : groupContext.parent;
  const isGroupedWithParent = () => parentContext() !== undefined;

  const disabled = () =>
    (fieldRootContext.disabled ||
      fieldItemContext.disabled ||
      groupContext?.disabled ||
      componentProps.disabled) ??
    false;
  const name = () => fieldRootContext.name ?? componentProps.name;
  const value = () => componentProps.value ?? name();

  const id = useBaseUiId();

  // A `CheckboxGroup` is the field's control and takes its name from `aria-labelledby`, so the
  // checkboxes sharing its labelable scope must not claim the field's control id: they would all
  // render that one id and collide. A `Field.Item` opens a scope the checkbox does own.
  const ownsControlId = groupContext?.registerControlId !== registerControlId;

  // `|| undefined` rather than `??`: an empty `id` falls back to the scope's control id.
  const controlId = useLabelableId({
    get id() {
      return componentProps.id || undefined;
    },
    enabled: ownsControlId,
  });

  const rootId = () => (nativeButton() ? controlId() : id());

  const groupProps = createMemo(
    (): Partial<Omit<CheckboxRoot.Props, 'class'>> & { 'aria-controls'?: string | undefined } => {
      const currentParentContext = parentContext();
      if (currentParentContext !== undefined) {
        if (parent()) {
          return currentParentContext.getParentProps(indeterminate());
        }
        const currentValue = value();
        if (currentValue !== undefined) {
          return currentParentContext.getChildProps(currentValue);
        }
      }
      return EMPTY_OBJECT;
    },
  );

  const groupChecked = () => groupProps().checked ?? componentProps.checked;
  const groupIndeterminate = () => groupProps().indeterminate ?? indeterminate();
  const otherGroupProps = createLiveProps(() => {
    const {
      checked: _checked,
      indeterminate: _indeterminate,
      onCheckedChange: _onCheckedChange,
      ...other
    } = groupProps();
    return other;
  });

  const controlRef = { current: null as HTMLElement | null };
  const setFocused = useSetFieldFocused(disabled, controlRef);

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return nativeButton();
    },
  });

  const validation = groupContext?.validation ?? localValidation;

  const [checked, setCheckedState] = useControlled({
    controlled: () => {
      const currentValue = value();
      const groupValue = groupContext?.value;
      return currentValue !== undefined && groupValue !== undefined && !parent()
        ? groupValue.includes(currentValue)
        : groupChecked();
    },
    default: untrack(() => componentProps.defaultChecked) ?? false,
    name: 'Checkbox',
    state: 'checked',
  });

  const computedChecked = () => (isGroupedWithParent() ? Boolean(groupChecked()) : checked());
  const computedIndeterminate = () =>
    isGroupedWithParent() ? groupIndeterminate() || indeterminate() : indeterminate();

  useRegisterFieldControl(
    controlRef,
    id,
    checked,
    undefined,
    () => !groupContext && !disabled(),
    () => componentProps.name,
  );

  const inputRef = { current: null as HTMLInputElement | null };
  const registerFieldInput = validation.registerInput;
  const registeredInputValue = () => (groupContext ? value() : undefined);
  // Solid: upstream re-creates this ref callback when `registeredInputValue` changes, so React
  // re-runs it. Here an effect re-registers, and the registration is released on cleanup.
  let unregisterInput: void | (() => void);
  const registerInput = (element: HTMLInputElement) => {
    unregisterInput?.();
    unregisterInput = registerFieldInput(element, {
      controlRef,
      value: untrack(registeredInputValue),
    });
  };
  createEffect(
    registeredInputValue,
    () => {
      if (inputRef.current && !untrack(parent)) {
        registerInput(inputRef.current);
      }
    },
    { defer: true },
  );
  onCleanup(() => {
    unregisterInput?.();
    unregisterInput = undefined;
  });
  const mergedInputRef = useMergedRefs<HTMLInputElement>(
    untrack(() => componentProps.inputRef) as RefProp<HTMLInputElement>,
    inputRef,
    untrack(parent) ? undefined : registerInput,
  );
  const ariaLabelledBy = useAriaLabelledBy(
    () => componentProps['aria-labelledby'],
    () => labelableContext.labelId,
    inputRef,
    () => !nativeButton(),
    controlId,
    () => resolveRenderedAriaLabel(componentProps as { 'aria-label'?: string | undefined }),
  );

  createEffect(
    () => [checked(), computedIndeterminate()] as const,
    ([, currentIndeterminate]) => {
      if (inputRef.current) {
        // Re-assert on `checked` changes too: clicking the input natively resets `indeterminate`.
        inputRef.current.indeterminate = currentIndeterminate;
      }
    },
  );

  // Inside a group, the group derives the filled state from its value.
  // Solid: the filled state is a source FieldRoot reads (upstream: `setFilled` from an effect).
  if (!groupContext) {
    onCleanup(fieldRootContext.registerFilledSource(checked));
  }

  useValueChanged(checked, () => {
    if (groupContext) {
      return;
    }

    // Solid: runs in an effect callback, so the latest values are read untracked.
    const currentChecked = untrack(checked);
    clearErrors(untrack(name));
    setDirty(currentChecked !== untrack(() => fieldRootContext.validityData.initialValue));

    validation.change(currentChecked);
  });

  // Solid: upstream's input `onChange`. React's checkbox `onChange` listens to the native `click`
  // (which carries the modifier keys of `dispatchClickWithModifiers`), not to `change`, so the
  // input's `onClick` calls it.
  const handleInputChange = (event: InputEvent<MouseEvent>) => {
    const input = event.currentTarget;
    const nextChecked = input.checked;
    // Solid: put the element back to the current state (see the header).
    input.checked = untrack(checked);
    input.indeterminate = untrack(computedIndeterminate);

    // Workaround for https://github.com/react/react/issues/9023
    if (event.defaultPrevented) {
      return;
    }

    if (untrack(readOnly)) {
      event.preventDefault();
      return;
    }

    const details = createChangeEventDetails(REASONS.none, event);

    componentProps.onCheckedChange?.(nextChecked, details);

    if (details.isCanceled) {
      return;
    }

    untrack(groupProps).onCheckedChange?.(nextChecked, details);

    if (details.isCanceled) {
      return;
    }

    setCheckedState(nextChecked);

    const currentValue = untrack(value);
    if (
      currentValue !== undefined &&
      groupContext !== undefined &&
      !untrack(parent) &&
      !untrack(isGroupedWithParent)
    ) {
      const groupValue = untrack(() => groupContext.value);
      const nextGroupValue = nextChecked
        ? [...groupValue, currentValue]
        : groupValue.filter((item) => item !== currentValue);

      groupContext.setValue(nextGroupValue, details);
    }
  };

  const getInputProps = () => mergeProps<HTMLProps>(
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
      // parent checkboxes unset `name` to be excluded from form submission
      get name() {
        return parent() ? undefined : name();
      },
      // Set `id` to stop Chrome warning about an unassociated input.
      // When using a native button, the `id` is applied to the button instead.
      get id() {
        return nativeButton() ? undefined : controlId();
      },
      get required() {
        return required();
      },
      ref: mergedInputRef,
      get style() {
        return name() ? visuallyHiddenInput : visuallyHiddenInputPinned;
      },
      onInvalid: handleHiddenInputInvalid,
      tabindex: -1,
      type: 'checkbox',
      'aria-hidden': true,
      onClick(event: InputEvent<MouseEvent>) {
        // The click dispatched from the root's `onClick` is an implementation detail
        // and must not reach ancestors, which already receive the original click.
        event.stopPropagation();
        // Solid: see `handleInputChange`.
        handleInputChange(event);
      },
      onFocus() {
        controlRef.current?.focus();
      },
    },
    // React <19 sets an empty value if `undefined` is passed explicitly
    // To avoid this, we only set the value if it's defined
    createLiveProps(() =>
      componentProps.value !== undefined
        ? { value: (groupContext ? checked() && componentProps.value : componentProps.value) || '' }
        : EMPTY_OBJECT,
    ),
    getDescriptionProps,
    (props: HTMLProps) => validation.getValidationProps(disabled, props),
  );

  createEffect(
    () => [parentContext(), disabled(), value()] as const,
    ([currentParentContext, currentDisabled, currentValue]) => {
      if (!currentParentContext || currentValue === undefined) {
        return undefined;
      }

      const disabledStates = currentParentContext.disabledStatesRef.current;
      disabledStates.set(currentValue, currentDisabled);

      return () => {
        disabledStates.delete(currentValue);
      };
    },
  );

  const state: CheckboxRootState = merge(fieldRootContext.state, {
    get checked() {
      return computedChecked();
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
    get indeterminate() {
      return computedIndeterminate();
    },
  }) as CheckboxRootState;

  const stateAttributesMapping = getCheckboxStateAttributesMapping(state);

  // Solid: the rendered id (see the header).
  const renderedId = rootId;
  createEffect(
    () => [parentContext()?.registerChildId, parent(), value(), renderedId()] as const,
    ([registerChildId, isParent, currentValue, currentRenderedId]) => {
      if (!registerChildId || isParent || currentValue === undefined || !currentRenderedId) {
        return undefined;
      }

      return registerChildId(currentValue, currentRenderedId);
    },
  );

  const rootProps = {
    get id() {
      return rootId();
    },
    role: 'checkbox',
    get 'aria-checked'() {
      return computedIndeterminate() ? 'mixed' : computedChecked();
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
    get [PARENT_CHECKBOX]() {
      return parent() ? '' : undefined;
    },
    onFocus() {
      setFocused(true);
    },
    onBlur() {
      const inputEl = inputRef.current;
      if (!inputEl) {
        return;
      }

      setTouched(true);
      setFocused(false);

      if (untrack(() => fieldRootContext.validationMode) === 'onBlur') {
        validation.commit(groupContext ? untrack(() => groupContext.value) : inputEl.checked);
      }
    },
    onKeyDown(event: BaseUIEvent<KeyboardEvent>) {
      if (event.key !== 'Enter') {
        return;
      }

      // Let consumer `preventDefault()` handlers opt out while defensively stopping
      // any remaining Base UI Enter handling from treating the checkbox as a button.
      event.preventBaseUIHandler();

      if (event.defaultPrevented) {
        return;
      }

      const formToSubmit = inputRef.current?.form ?? null;
      const currentTarget = event.currentTarget as Element;
      const originalPreventDefault = event.preventDefault;
      let preventDefaultCalledAfterPropagation = false;

      // Solid: native events have no synthetic counterpart whose `defaultPrevented` could stay
      // unset, so ancestors see the event as prevented. A `preventDefault()` call from them during
      // propagation is still detected and opts out of the submission.
      event.preventDefault = () => {
        preventDefaultCalledAfterPropagation = true;
        originalPreventDefault.call(event);
      };

      // Enter should not activate/toggle the checkbox. Cancel the native button behavior
      // without setting React's synthetic `defaultPrevented`, so ancestor React handlers
      // can still opt out by calling `preventDefault()` during propagation.
      originalPreventDefault.call(event);

      ownerWindow(currentTarget).queueMicrotask(() => {
        event.preventDefault = originalPreventDefault;

        if (!preventDefaultCalledAfterPropagation) {
          getDefaultFormSubmitter(formToSubmit)?.click();
        }
      });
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

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() =>
      useRenderElement('span', componentProps, {
        state,
        ref: [buttonRef, controlRef, componentProps.ref as ((instance: HTMLElement) => void) | undefined],
        props: [
          rootProps,
          elementProps,
          otherGroupProps,
          getButtonProps,
          getDescriptionProps,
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

  // Solid-only (prototype): the common case renders its elements with each prop bound directly.
  // Upstream merges the element's props from several layers on every render; Solid's `spread`
  // instead walks those layers key by key on mount (proxies over proxies), which made mounting a
  // checkbox about 2.5x slower than React. Every value still comes from the same hooks and
  // getters as the merged path; only how they reach the element differs. The merged path is kept
  // for the cases this one doesn't cover: a `render` prop, `nativeButton`, and a checkbox wired
  // to a parent checkbox (whose group props are dynamic).
  const fastPath =
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    !untrack(nativeButton) &&
    untrack(parentContext) === undefined;

  if (!fastPath) {
    const inputProps = getInputProps();
    return (
      <CheckboxRootContext value={state}>
        {renderElement()}
        {renderUncheckedInput()}
        <input {...inputProps} />
      </CheckboxRootContext>
    );
  }

  const userProps = omit(
    componentProps,
    'checked',
    'class',
    'defaultChecked',
    'aria-labelledby',
    'disabled',
    'form',
    'id',
    'indeterminate',
    'inputRef',
    'name',
    'onCheckedChange',
    'parent',
    'readOnly',
    'render',
    'required',
    'uncheckedValue',
    'value',
    'nativeButton',
    'style',
    'ref',
    // Chained below with the root's and the button's handlers, as the merged path does.
    'onClick',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
    'onMouseDown',
    'onFocus',
    'onBlur',
    'aria-describedby',
    'aria-invalid',
  );
  // The root's and the user's handlers, chained (the user's first), wrapped by the button's.
  const buttonProps = getButtonProps(
    mergeProps<HTMLProps>(
      {
        onFocus: rootProps.onFocus,
        onBlur: rootProps.onBlur,
        onKeyDown: rootProps.onKeyDown,
        onClick: rootProps.onClick,
      },
      componentProps as HTMLProps,
    ),
  );
  const describedProps = validation.getValidationProps(disabled, getDescriptionProps(componentProps as HTMLProps));
  const inputDescribedProps = validation.getValidationProps(disabled, getDescriptionProps({}));
  const rootRef = useMergedRefs<HTMLElement>(
    buttonRef,
    controlRef,
    untrack(() => componentProps.ref) as RefProp<HTMLElement>,
  );
  const valueProps = createLiveProps(() =>
    componentProps.value !== undefined
      ? { value: (groupContext ? checked() && componentProps.value : componentProps.value) || '' }
      : EMPTY_OBJECT,
  );
  const valid = () => state.valid;

  return (
    <CheckboxRootContext value={state}>
      <span
        id={rootId()}
        role="checkbox"
        aria-checked={computedIndeterminate() ? 'mixed' : computedChecked() ? 'true' : 'false'}
        aria-readonly={readOnly() ? 'true' : undefined}
        aria-required={required() ? 'true' : undefined}
        aria-labelledby={ariaLabelledBy()}
        aria-describedby={describedProps['aria-describedby']}
        aria-invalid={ariaValue(describedProps['aria-invalid'])}
        aria-disabled={ariaValue(buttonProps['aria-disabled'])}
        tabindex={buttonProps.tabindex}
        data-parent={parent() ? '' : undefined}
        data-checked={!computedIndeterminate() && computedChecked() ? '' : undefined}
        data-unchecked={!computedIndeterminate() && !computedChecked() ? '' : undefined}
        data-indeterminate={computedIndeterminate() ? '' : undefined}
        data-disabled={disabled() ? '' : undefined}
        data-readonly={readOnly() ? '' : undefined}
        data-required={required() ? '' : undefined}
        data-valid={valid() === true ? '' : undefined}
        data-invalid={valid() === false ? '' : undefined}
        data-touched={state.touched ? '' : undefined}
        data-dirty={state.dirty ? '' : undefined}
        data-filled={state.filled ? '' : undefined}
        data-focused={state.focused ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={rootRef!}
        onClick={buttonProps.onClick}
        onMouseDown={buttonProps.onMouseDown}
        onKeyDown={buttonProps.onKeyDown}
        onKeyUp={buttonProps.onKeyUp}
        onPointerDown={buttonProps.onPointerDown}
        onFocus={buttonProps.onFocus}
        onBlur={buttonProps.onBlur}
        {...(userProps as JSX.HTMLAttributes<HTMLSpanElement>)}
      />
      {renderUncheckedInput()}
      <input
        type="checkbox"
        tabindex={-1}
        aria-hidden="true"
        checked={checked()}
        disabled={disabled()}
        form={componentProps.form}
        // parent checkboxes unset `name` to be excluded from form submission
        name={parent() ? undefined : name()}
        // Set `id` to stop Chrome warning about an unassociated input.
        id={controlId()}
        required={required()}
        style={name() ? visuallyHiddenInput : visuallyHiddenInputPinned}
        aria-describedby={inputDescribedProps['aria-describedby']}
        aria-invalid={ariaValue(inputDescribedProps['aria-invalid'])}
        ref={mergedInputRef!}
        onInvalid={handleHiddenInputInvalid}
        onClick={(event: InputEvent<MouseEvent>) => {
          // The click dispatched from the root's `onClick` is an implementation detail
          // and must not reach ancestors, which already receive the original click.
          event.stopPropagation();
          // Solid: see `handleInputChange`.
          handleInputChange(event);
        }}
        onFocus={() => {
          controlRef.current?.focus();
        }}
        {...valueProps}
      />
    </CheckboxRootContext>
  );

  function renderUncheckedInput() {
    return (
      <Show
        when={
          !checked() &&
          !groupContext &&
          name() &&
          !parent() &&
          componentProps.uncheckedValue !== undefined
        }
      >
        <input
          type="hidden"
          form={componentProps.form}
          name={name()}
          value={componentProps.uncheckedValue}
          disabled={disabled()}
        />
      </Show>
    );
  }
}

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

export interface CheckboxRootState extends FieldRootState {
  /**
   * Whether the checkbox is currently ticked.
   */
  checked: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the user should be unable to tick or untick the checkbox.
   */
  readOnly: boolean;
  /**
   * Whether the user must tick the checkbox before submitting a form.
   */
  required: boolean;
  /**
   * Whether the checkbox is in a mixed state: neither ticked, nor unticked.
   */
  indeterminate: boolean;
}

export interface CheckboxRootProps
  extends
    NonNativeButtonProps,
    Omit<
      BaseUIComponentProps<'span', CheckboxRootState>,
      'onChange' | 'value' | 'id' | 'aria-labelledby'
    > {
  /**
   * The id of the input element.
   */
  id?: string | undefined;
  /**
   * Solid: narrowed from the JSX attribute type.
   */
  'aria-labelledby'?: string | undefined;
  /**
   * Identifies the field when a form is submitted.
   * @default undefined
   */
  name?: string | undefined;
  /**
   * Identifies the form that owns the hidden input.
   * Useful when the checkbox is rendered outside the form.
   */
  form?: string | undefined;
  /**
   * Whether the checkbox is currently ticked.
   *
   * To render an uncontrolled checkbox, use the `defaultChecked` prop instead.
   * @default undefined
   */
  checked?: boolean | undefined;
  /**
   * Whether the checkbox is initially ticked.
   *
   * To render a controlled checkbox, use the `checked` prop instead.
   * @default false
   */
  defaultChecked?: boolean | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Event handler called when the checkbox is ticked or unticked.
   */
  onCheckedChange?:
    ((checked: boolean, eventDetails: CheckboxRootChangeEventDetails) => void) | undefined;
  /**
   * Whether the user should be unable to tick or untick the checkbox.
   * @default false
   */
  readOnly?: boolean | undefined;
  /**
   * Whether the user must tick the checkbox before submitting a form.
   * @default false
   */
  required?: boolean | undefined;
  /**
   * Whether the checkbox is in a mixed state: neither ticked, nor unticked.
   * @default false
   */
  indeterminate?: boolean | undefined;
  /**
   * A ref to access the hidden `<input>` element.
   */
  inputRef?:
    | ((instance: HTMLInputElement) => void)
    | { current: HTMLInputElement | null }
    | undefined;
  /**
   * Whether the checkbox controls a group of child checkboxes.
   *
   * Must be used in a [Checkbox Group](https://base-ui.com/react/components/checkbox-group).
   * @default false
   */
  parent?: boolean | undefined;
  /**
   * The value submitted with the form when the checkbox is unchecked.
   * By default, unchecked checkboxes do not submit any value, matching native checkbox behavior.
   */
  uncheckedValue?: string | undefined;
  /**
   * The checkbox's value. Identifies it within a [Checkbox Group](https://base-ui.com/react/components/checkbox-group), falling back to `name` when omitted.
   * When submitting a form, a checked box submits `value`; with no `value`, it submits the native "on".
   */
  value?: string | undefined;
}

export type CheckboxRootChangeEventReason = typeof REASONS.none;
export type CheckboxRootChangeEventDetails =
  BaseUIChangeEventDetails<CheckboxRoot.ChangeEventReason>;

export namespace CheckboxRoot {
  export type State = CheckboxRootState;
  export type Props = CheckboxRootProps;
  export type ChangeEventReason = CheckboxRootChangeEventReason;
  export type ChangeEventDetails = CheckboxRootChangeEventDetails;
}
