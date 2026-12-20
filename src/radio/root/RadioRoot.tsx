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
// - Solid-only: without a `render` prop (and with a non-native button), the root and the hidden
//   input are rendered with each attribute bound directly and the user's other props spread
//   separately (see `utils/directProps.ts` and `CheckboxRoot`). Inside a group, the root takes
//   `useCompositeItem`'s props itself instead of rendering a `CompositeItem`.
import {
  createEffect,
  createRenderEffect,
  isStatic,
  omit,
  onCleanup,
  onSettled,
  untrack,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs, useMergedRefsN } from '../../base-utils/useMergedRefs';
import {
  visuallyHiddenInput,
  visuallyHiddenInputCss,
  visuallyHiddenInputPinned,
  visuallyHiddenInputPinnedCss,
} from '../../base-utils/visuallyHidden';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { createLiveProps } from '../../base-utils/createLiveProps';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NonNativeButtonProps,
} from '../../internals/types';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useCompositeItem } from '../../internals/composite/item/useCompositeItem';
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
import { makeEventPreventable, mergeProps } from '../../merge-props';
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
  const getElementProps = () =>
    omit(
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

  // Solid: outside a group `registerInputRef` is a no-op, so the effect is not created.
  if (groupContext) {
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
  }

  // The group's tab stop is chosen on mount, so it has to follow later changes.
  // Solid: without a composite root there is no tab stop to sync, so the effect is not created.
  if (syncTabStop) {
    createEffect(
      () => [checked(), disabled()] as const,
      () => {
        syncTabStop();
      },
    );
  }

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

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } =
    useButton({
      get disabled() {
        return disabled();
      },
      get native() {
        return nativeButton();
      },
      composite: false,
    });

  let lastClickEvent: MouseEvent | null = null;
  // Solid: upstream's input `onChange` and `onClick`, shared by both render paths.
  const handleInputChange = (event: InputEvent<Event>) => {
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
  };
  const handleInputClick = (event: MouseEvent) => {
    // Solid: remembered for `onChange` (see there).
    lastClickEvent = event;
    // Clicks dispatched on the input from the root's `onClick` and `onFocus` are an
    // implementation detail and must not reach ancestors.
    event.stopPropagation();
  };
  const handleInputFocus = () => {
    radioRef.current?.focus();
  };

  const getInputProps = () => mergeProps<HTMLProps>(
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
      onChange: handleInputChange,
      onClick: handleInputClick,
      onFocus: handleInputFocus,
    },
  );

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: RadioRootState = {
    get touched() {
      return fieldState.touched;
    },
    get dirty() {
      return fieldState.dirty;
    },
    get valid() {
      return fieldState.valid;
    },
    get filled() {
      return fieldState.filled;
    },
    get focused() {
      return fieldState.focused;
    },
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
  };

  const isRadioGroup = groupContext !== undefined;

  const refs = [radioRef, buttonRef];
  const getProps = () => [
    rootProps,
    getElementProps(),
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
          props={getProps()}
          stateAttributesMapping={stateAttributesMapping}
        />
      ) : (
        useRenderElement('span', componentProps, {
          state,
          ref: refs,
          props: getProps(),
          stateAttributesMapping,
        })
      ),
    );

  // Solid-only: see the header. The merged path is kept for a `render` prop, `nativeButton`,
  // props passed through a spread and a prop that sets an attribute the root also sets.
  const otherKeys = getOtherPropKeys(componentProps, ROOT_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    !untrack(nativeButton);

  if (!fastPath) {
    const inputProps = getInputProps();
    return (
      <RadioRootContext value={state}>
        {renderElement()}
        <input {...inputProps} />
      </RadioRootContext>
    );
  }

  const describedProps = validation
    ? validation.getValidationProps(disabled, getDescriptionProps(componentProps as HTMLProps))
    : getDescriptionProps(componentProps as HTMLProps);
  const userHandler = (key: string) => (componentProps as Record<string, any>)[key];

  // Solid: the elements are created as the provider's children, so their children resolve the
  // context.
  const renderFastPath = () => {
    // Inside a group, upstream renders a `CompositeItem`, whose props and ref come first.
    const composite = isRadioGroup ? useCompositeItem({}) : undefined;
    const compositeProps = composite?.compositeProps as
      | { tabindex: number; onFocus: () => void; onMouseMove: () => void }
      | undefined;

    // The user's handler first, then the root's, then the composite item's, each skipped once a
    // handler calls `preventBaseUIHandler()`, as `mergeProps` chains them.
    const chain =
      (key: string, ...handlers: Array<((event: any) => void) | undefined>) =>
      (event: BaseUIEvent<any>) => {
        makeEventPreventable(event);
        userHandler(key)?.(event);
        for (const handler of handlers) {
          if (event.baseUIHandlerPrevented) {
            return;
          }
          handler?.(event);
        }
      };
    const buttonHandlers = getButtonEventHandlers({
      onClick: chain('onClick', handleClick),
      onKeyDown: chain('onKeyDown', handleKeyDown),
      onMouseDown: (event) => userHandler('onMouseDown')?.(event),
      onKeyUp: (event) => userHandler('onKeyUp')?.(event),
      onPointerDown: (event) => userHandler('onPointerDown')?.(event),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers, so its
    // `onKeyDown` runs first.
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<KeyboardEvent>);
      focusableWhenDisabledProps.onKeyDown(event);
      if (!event.baseUIHandlerPrevented) {
        buttonHandlers.onKeyDown(event);
      }
    };
    const onFocus = chain('onFocus', handleFocus, compositeProps?.onFocus);
    const onBlur = chain('onBlur', handleBlur);
    const onMouseMove = chain('onMouseMove', compositeProps?.onMouseMove);
    // The root's (and the composite item's) `tabindex` win over the button's.
    const tabIndex = () =>
      disabledGroup()
        ? -1
        : compositeProps
          ? compositeProps.tabindex
          : focusableWhenDisabledProps.tabindex;
    const rootRef = useMergedRefsN<HTMLElement>([
      untrack(() => componentProps.ref) as RefProp<HTMLElement>,
      composite?.compositeRef,
      radioRef,
      buttonRef,
    ]);
    const valid = () => state.valid;

    const root = (
      <span
        id={id()}
        role="radio"
        aria-checked={checked() ? 'true' : 'false'}
        aria-labelledby={ariaLabelledBy()}
        aria-describedby={describedProps['aria-describedby']}
        aria-invalid={ariaValue(describedProps['aria-invalid'])}
        aria-disabled={ariaValue(focusableWhenDisabledProps['aria-disabled'])}
        tabindex={tabIndex()}
        data-composite-item-active={checked() ? '' : undefined}
        data-checked={checked() ? '' : undefined}
        data-unchecked={checked() ? undefined : ''}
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
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
        onFocus={onFocus}
        onBlur={onBlur}
        onMouseMove={onMouseMove}
      >
        {componentProps.children}
      </span>
    ) as HTMLSpanElement;
    spreadOtherProps(root, componentProps, otherKeys, ROOT_DIRECT_PROPS);

    const input = (
      <input
        type="radio"
        tabindex={-1}
        aria-hidden="true"
        form={groupContext?.form}
        id={inputId()}
        name={groupContext?.name}
        style={groupContext?.name ? visuallyHiddenInputCss : visuallyHiddenInputPinnedCss}
        disabled={disabled()}
        checked={checked()}
        required={required()}
        readonly={readOnly()}
        ref={mergedInputRef!}
        onInvalid={handleHiddenInputInvalid}
        onChange={handleInputChange}
        onClick={handleInputClick}
        onFocus={handleInputFocus}
      />
    ) as HTMLInputElement;
    if (!isStatic(componentProps, 'value') || untrack(() => componentProps.value) !== undefined) {
      createRenderEffect(
        () =>
          componentProps.value !== undefined ? serializeValue(componentProps.value) : undefined,
        (nextValue) => {
          if (nextValue === undefined) {
            input.removeAttribute('value');
          } else {
            input.value = nextValue;
          }
        },
      );
    }

    return [root, input];
  };

  return <RadioRootContext value={state}>{untrack(renderFastPath)}</RadioRootContext>;
}

const ROOT_DIRECT_PROPS = createDirectProps(
  // The props the root reads itself.
  [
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
    'ref',
    'children',
    // Chained with the root's, the composite item's and the button's handlers, as the merged
    // path does.
    'onClick',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
    'onMouseDown',
    'onFocus',
    'onBlur',
    'onMouseMove',
    // Merged into the bound value by `getDescriptionProps`/`getValidationProps`.
    'aria-describedby',
    'aria-invalid',
  ],
  // The attributes the root binds itself.
  [
    'role',
    'aria-checked',
    'aria-disabled',
    'tabindex',
    'tabIndex',
    ACTIVE_COMPOSITE_ITEM,
    'data-checked',
    'data-unchecked',
    'data-disabled',
    'data-readonly',
    'data-required',
    'data-valid',
    'data-invalid',
    'data-touched',
    'data-dirty',
    'data-filled',
    'data-focused',
  ],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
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
