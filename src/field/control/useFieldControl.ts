// Port of packages/react/src/field/control/useFieldControl.ts
// Solid:
// - props are read lazily; the returned `state` is a getter object and `props` are live.
// - React's `onChange` on a text input fires on every keystroke; Solid binds native events, so the
//   handler is `onInput`. The `event.nativeEvent` reads become `event`.
// - `autoFocus` is the lowercase `autofocus` attribute; the control focuses itself on mount as
//   React does.
// - A controlled value the consumer rejects stays in the DOM: Solid has no controlled inputs, so
//   `value` is only written to the element when it changes. The field state still follows the
//   `value` prop, as upstream.
// - Solid-only: `props` is built when first read, and `control` exposes the pieces `props` is
//   built from, so `Field.Control` can bind them directly (see `utils/directProps.ts`).
import {
  createEffect,
  omit,
  onCleanup,
  onSettled,
  untrack,
  useContext,
  type Accessor,
} from 'solid-js';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useTimeout } from '../../base-utils/useTimeout';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useRegisterFieldControl } from '../../internals/field-register-control/useRegisterFieldControl';
import { useFormContext } from '../../internals/form-context/FormContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import type { UseRenderElementParameters } from '../../internals/useRenderElement';
import { useValueChanged } from '../../internals/useValueChanged';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { FieldControl, FieldControlState } from './FieldControl';
import { FieldControlOwnerContext } from './FieldControlOwnerContext';

type InputEventWithTarget<E extends Event> = E & { currentTarget: HTMLInputElement };

/**
 * The behavior of `Field.Control`: its id, value, dirty, filled, focused and touched state, and
 * validation. Components whose value is a plain text input, such as `PasswordField.Input`, render
 * their own element with these props so they can add their own state.
 *
 * Rendered as another control's render element, it passes the owner's props through and calls
 * its own `onValueChange`, so the Field sees one control. The owner's `value` and
 * `onValueChange` drive the Field, so set them on the owner.
 */
export function useFieldControl(componentProps: FieldControl.Props): UseFieldControlReturnValue {
  const getElementProps = () =>
    omit(
      componentProps,
      'render',
      'class',
      'id',
      'name',
      'value',
      'disabled',
      'onValueChange',
      'defaultValue',
      'autofocus',
      'style',
    );

  const fieldRootContext = useFieldRootContext();
  const { setTouched, setDirty, setFilled, validation } = fieldRootContext;
  const { clearErrors, elementRef: formElementRef, submitCountRef } = useFormContext();

  // Solid: the context value is fixed for the component's lifetime.
  const ownerState = useContext(FieldControlOwnerContext) ?? undefined;
  const owned = ownerState !== undefined;

  const disabled = () => fieldRootContext.disabled || (componentProps.disabled ?? false);
  const name = () => fieldRootContext.name ?? componentProps.name;

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: FieldControlState = {
    get disabled() {
      return disabled();
    },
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
  };

  const labelableContext = useLabelableContext();

  const id = useLabelableId({
    get id() {
      return componentProps.id;
    },
    enabled: !owned,
  });

  const isControlled = () => componentProps.value !== undefined;
  const initialValue = () => fieldRootContext.validityData.initialValue ?? '';
  // The DOM value is always a string, so dirty comparisons must serialize the controlled value.
  const serializedValue = () => {
    const value = componentProps.value;
    return value == null ? undefined : String(value);
  };

  const getValueFromInput = () => validation.inputRef.current?.value;

  useRegisterFieldControl(
    validation.inputRef,
    id,
    serializedValue,
    getValueFromInput,
    () => !disabled() && !owned,
    () => componentProps.name,
  );

  createEffect(
    () => [serializedValue(), componentProps.defaultValue] as const,
    ([currentSerializedValue]) => {
      if (owned) {
        return;
      }

      const currentValue = currentSerializedValue ?? validation.inputRef.current?.value;
      if (currentValue !== undefined) {
        setFilled(currentValue !== '');
      }
    },
  );

  useValueChanged(serializedValue, () => {
    // Solid: runs in an effect callback, so the latest values are read untracked.
    const currentSerializedValue = untrack(serializedValue);
    if (owned || currentSerializedValue === undefined) {
      return;
    }

    clearErrors(untrack(name));
    setDirty(currentSerializedValue !== untrack(initialValue));

    validation.change(currentSerializedValue);
  });

  const inputRef = { current: null as HTMLElement | null };
  const setFocused = useSetFieldFocused(disabled, inputRef);
  const enterValidationTimeout = useTimeout();

  // Solid: React focuses an `autoFocus` element when it mounts; Solid only sets the attribute,
  // which browsers apply on page load only. Focus it once mounted, as React does.
  onSettled(() => {
    if (untrack(() => componentProps.autofocus)) {
      inputRef.current?.focus();
    }
  });

  // Solid: refs are never called with `null`, so the element refs are released on cleanup.
  onCleanup(() => {
    if (!owned && validation.inputRef.current === inputRef.current) {
      validation.inputRef.current = null;
    }
    inputRef.current = null;
  });

  // Solid: the key set follows `isControlled`, so the props are live.
  const getBaseProps = () =>
    createLiveProps(() => ({
      id: id(),
      disabled: disabled(),
      name: name(),
      autofocus: componentProps.autofocus ?? false,
      ...(isControlled()
        ? { value: componentProps.value }
        : { defaultValue: componentProps.defaultValue }),
    }));

  if (owned) {
    return {
      state: ownerState,
      ref: inputRef,
      owned,
      get props() {
        return [
          getBaseProps(),
          {
            onInput(event: InputEventWithTarget<InputEvent>) {
              componentProps.onValueChange?.(
                event.currentTarget.value,
                createChangeEventDetails(REASONS.none, event),
              );
            },
          },
          getElementProps(),
        ] as UseFieldControlReturnValue['props'];
      },
      control: undefined,
    };
  }

  const controlProps = {
    ref: validation.inputRef,
    get 'aria-labelledby'() {
      return labelableContext.labelId;
    },
    onInput(event: InputEventWithTarget<InputEvent>) {
      const inputValue = event.currentTarget.value;
      const details = createChangeEventDetails(REASONS.none, event);
      componentProps.onValueChange?.(inputValue, details);

      // Controlled values sync from the `value` prop instead, so that a value the consumer
      // rejects or rewrites never reaches the field state.
      if (isControlled()) {
        return;
      }

      // `validation.change` reads `markedDirtyRef`, so update dirty before validating.
      setDirty(inputValue !== initialValue());
      setFilled(inputValue !== '');

      // Workaround for https://github.com/react/react/issues/9023
      if (!event.defaultPrevented && !details.isCanceled) {
        clearErrors(name());
        validation.change(inputValue);
      }
    },
    onFocus() {
      setFocused(true);
    },
    onBlur(event: InputEventWithTarget<FocusEvent>) {
      setTouched(true);
      setFocused(false);

      if (fieldRootContext.validationMode === 'onBlur') {
        const inputValue = event.currentTarget.value;
        const controlled = isControlled();
        const currentInitialValue = initialValue();
        validation.commit(inputValue);

        if (controlled) {
          // Controlled blur handlers can normalize the value before this microtask runs.
          // A rewrite back to the initial value is a programmatic reset: the field looks
          // pristine, so committing it would only surface `valueMissing` noise.
          queueMicrotask(() => {
            const nextValue = validation.inputRef.current?.value;
            if (
              nextValue !== undefined &&
              nextValue !== inputValue &&
              nextValue !== currentInitialValue
            ) {
              validation.commit(nextValue);
            }
          });
        }
      }
    },
    onKeyDown(event: InputEventWithTarget<KeyboardEvent>) {
      const input = event.currentTarget;
      if (input.tagName === 'INPUT' && event.key === 'Enter') {
        setTouched(true);
        if (input.form && input.form === formElementRef.current && !event.defaultPrevented) {
          const submitCount = submitCountRef.current;

          // Implicit submission runs after keydown. Fall back unless Form handles it first.
          enterValidationTimeout.start(0, () => {
            if (submitCountRef.current === submitCount) {
              validation.commit(input.value);
            }
          });
        } else {
          validation.commit(input.value);
        }
      }
    },
  };

  return {
    state,
    ref: inputRef,
    owned,
    get props() {
      return [
        getBaseProps(),
        controlProps,
        getElementProps(),
        (externalProps: any) => validation.getValidationProps(disabled, externalProps),
      ] as UseFieldControlReturnValue['props'];
    },
    control: {
      id,
      disabled,
      name,
      isControlled,
      props: controlProps,
    },
  };
}

export interface UseFieldControlReturnValue {
  /**
   * The control's state, to extend with the component's own state.
   */
  state: FieldControlState;
  /**
   * The ref to apply to the rendered element.
   */
  ref: { current: HTMLElement | null };
  /**
   * The props to merge onto the rendered element, in order, before any that must override them.
   */
  props: Extract<
    UseRenderElementParameters<FieldControlState, HTMLElement, 'input', undefined>['props'],
    readonly unknown[]
  >;
  /**
   * Solid-only: whether the control is the render element of another control (see
   * `FieldControlOwnerContext`).
   */
  owned: boolean;
  /**
   * Solid-only: what `props` is built from, for a component that binds its element's props
   * directly instead of merging them. `undefined` for an owned control.
   */
  control:
    | {
        id: Accessor<string>;
        disabled: Accessor<boolean>;
        name: Accessor<string | undefined>;
        isControlled: Accessor<boolean>;
        /** The control's own props: `ref`, `aria-labelledby` and the event handlers. */
        props: {
          ref: { current: HTMLInputElement | null };
          readonly 'aria-labelledby': string | undefined;
          onInput: (event: InputEventWithTarget<InputEvent>) => void;
          onFocus: () => void;
          onBlur: (event: InputEventWithTarget<FocusEvent>) => void;
          onKeyDown: (event: InputEventWithTarget<KeyboardEvent>) => void;
        };
      }
    | undefined;
}
