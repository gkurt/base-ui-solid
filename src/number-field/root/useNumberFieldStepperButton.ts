// Port of packages/react/src/number-field/root/useNumberFieldStepperButton.ts
// Solid: props and context values are read lazily; handlers receive native events (upstream's
// `event.nativeEvent` is the event itself). The style object uses CSS property names. The
// component's `ref` stays in its element props (no `forwardedRef` parameter).
import { merge, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps, HTMLProps, NativeButtonProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useButton } from '../../internals/use-button';
import { isTouchLikePointerType, usePressAndHold } from '../../internals/usePressAndHold';
import { parseNumber } from '../utils/parse';
import {
  createChangeEventDetails,
  createGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import type { NumberFieldRoot, NumberFieldRootState } from './NumberFieldRoot';
import { REASONS } from '../../internals/reasons';
import { useNumberFieldRootContext } from './NumberFieldRootContext';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';

const SELECT_NONE_STYLE: JSX.CSSProperties = {
  '-webkit-user-select': 'none',
  'user-select': 'none',
};

type StepperButtonProps = NativeButtonProps & BaseUIComponentProps<'button', NumberFieldRootState>;

/**
 * Shared implementation for the increment and decrement stepper buttons. They differ only in the
 * direction they step and the boundary (`max` vs `min`) at which they become disabled.
 */
export function useNumberFieldStepperButton(
  componentProps: StepperButtonProps,
  isIncrement: boolean,
): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'disabled',
    'nativeButton',
    'style',
  );
  // Solid: `disabled` is typed as a boolean attribute, where `''` also means `true`.
  const disabledProp = () =>
    (componentProps.disabled as unknown) === '' || (componentProps.disabled ?? false);

  const rootContext = useNumberFieldRootContext();
  const {
    allowInputSyncRef,
    formatOptionsRef,
    incrementValue,
    inputRef,
    focusInput,
    setValue,
    state,
    valueRef,
    lastChangedValueRef,
    onValueCommitted,
  } = rootContext;
  const readOnly = () => state.readOnly;

  const isAtBoundary = () => {
    const value = state.value;
    return (
      value != null &&
      (isIncrement ? value >= rootContext.maxWithDefault : value <= rootContext.minWithDefault)
    );
  };
  const disabled = () => disabledProp() || state.disabled || isAtBoundary();

  const direction = isIncrement ? 1 : -1;
  const pressReason: NumberFieldRoot.ChangeEventReason = isIncrement
    ? REASONS.incrementPress
    : REASONS.decrementPress;

  function commitValue(nativeEvent: MouseEvent) {
    const shouldCommitInputValue = !allowInputSyncRef.current;
    allowInputSyncRef.current = true;

    if (!shouldCommitInputValue) {
      // The input is already synced, so step from the authoritative numeric value rather than
      // re-parsing the rounded display text. Refresh the commit ref to the current value so a
      // subsequent canceled step can't commit a stale `lastChangedValueRef` left over from an
      // earlier change (the `setValue` that used to refresh it is now skipped on this path).
      lastChangedValueRef.current = valueRef.current;
      return;
    }

    // The input is dirty but not yet blurred, so the value won't have been committed.
    const parsedValue = parseNumber(state.inputValue, rootContext.locale, formatOptionsRef.current);

    if (parsedValue !== null) {
      // Sync the dirty typed value with no direction so it isn't directionally snapped
      // (`snapOnStep`) before the real increment/decrement runs, which would otherwise emit a
      // spurious intermediate value.
      const details = createChangeEventDetails(pressReason, nativeEvent);
      setValue(parsedValue, details);

      // Only sync the ref base when the commit wasn't canceled, so a subsequent increment in the
      // same interaction steps from the value actually applied.
      if (!details.isCanceled) {
        valueRef.current = parsedValue;
      }
    }
  }

  const { pointerHandlers, shouldSkipClick } = usePressAndHold({
    get disabled() {
      return disabled() || readOnly();
    },
    elementRef: inputRef,
    tick: (triggerEvent) => incrementValue({ direction, event: triggerEvent, reason: pressReason }),
    onStop(nativeEvent: PointerEvent) {
      // `onStop` fires on every release; fall back to the current value when no tick changed it.
      // Step interactions never commit `null`, so the `??` can't mask a legitimate null commit.
      const committed = lastChangedValueRef.current ?? valueRef.current;
      onValueCommitted(committed, createGenericEventDetails(pressReason, nativeEvent));
    },
  });

  const props: HTMLProps = {
    get disabled() {
      return disabled();
    },
    'aria-label': isIncrement ? 'Increase' : 'Decrease',
    get 'aria-controls'() {
      return rootContext.id;
    },
    // Keyboard users shouldn't have access to the buttons, since they can use the input element
    // to change the value. On the other hand, `aria-hidden` is not applied because touch screen
    // readers should be able to use the buttons.
    tabindex: -1,
    style: SELECT_NONE_STYLE,
    ...pointerHandlers,
    onClick(event: MouseEvent) {
      if (event.defaultPrevented || disabled() || readOnly() || shouldSkipClick(event)) {
        return;
      }

      commitValue(event);

      const prev = valueRef.current;

      incrementValue({ direction, event, reason: pressReason });

      const committed = lastChangedValueRef.current ?? valueRef.current;
      if (committed !== prev) {
        onValueCommitted(committed, createGenericEventDetails(pressReason, event));
      }
    },
    onPointerDown(event: PointerEvent) {
      if (event.defaultPrevented || readOnly() || event.button || disabled()) {
        return;
      }

      // Sync dirty input value before starting the hold sequence.
      commitValue(event);
      // Treat `lastChangedValueRef` as a per-hold result slot. If the first tick is a no-op or is
      // canceled, `onStop` should fall back to the current value, not a previous interaction.
      lastChangedValueRef.current = null;

      if (!isTouchLikePointerType(event.pointerType)) {
        // Focus the input so the user can continue with keyboard interactions.
        focusInput();
      }

      pointerHandlers.onPointerDown(event);
    },
  } as HTMLProps;

  const { getButtonProps, buttonRef } = useButton({
    // Read-only steppers are exposed as unavailable through button disabled semantics, while
    // `data-readonly` (from `state`) is preserved for styling. `aria-readonly` isn't valid on the
    // `button` role, so it's intentionally not set.
    get disabled() {
      return disabled() || readOnly();
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
    focusableWhenDisabled: true,
  });

  const buttonState: NumberFieldRootState = merge(state, {
    get disabled() {
      return disabled();
    },
  }) as NumberFieldRootState;

  return useRenderElement<NumberFieldRootState, HTMLElement, 'button'>('button', componentProps, {
    ref: [buttonRef],
    state: buttonState,
    props: [props, elementProps, getButtonProps],
    stateAttributesMapping,
  });
}
