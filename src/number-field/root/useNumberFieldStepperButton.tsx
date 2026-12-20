// Port of packages/react/src/number-field/root/useNumberFieldStepperButton.ts
// Solid: props and context values are read lazily; handlers receive native events (upstream's
// `event.nativeEvent` is the event itself). The style object uses CSS property names. The
// component's `ref` stays in its element props (no `forwardedRef` parameter).
// Solid-only: without a `render` prop the button is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`). That JSX makes this
// file `.tsx` (upstream: `.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NativeButtonProps,
} from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { makeEventPreventable } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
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

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } =
    useButton({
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

  // Solid: a plain object of getters (cheaper than a `merge` view over the root's state).
  const buttonState: NumberFieldRootState = {
    get touched() {
      return state.touched;
    },
    get dirty() {
      return state.dirty;
    },
    get valid() {
      return state.valid;
    },
    get filled() {
      return state.filled;
    },
    get focused() {
      return state.focused;
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return state.readOnly;
    },
    get required() {
      return state.required;
    },
    get value() {
      return state.value;
    },
    get inputValue() {
      return state.inputValue;
    },
    get scrubbing() {
      return state.scrubbing;
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, STEPPER_DIRECT_PROPS);
  if (
    otherKeys === undefined ||
    !isStatic(componentProps, 'render') ||
    untrack(() => componentProps.render) !== undefined
  ) {
    const elementProps = omit(
      componentProps,
      'render',
      'class',
      'disabled',
      'nativeButton',
      'style',
    );

    return useRenderElement<NumberFieldRootState, HTMLElement, 'button'>(
      'button',
      componentProps,
      {
        ref: [buttonRef],
        state: buttonState,
        props: [props, elementProps, getButtonProps],
        stateAttributesMapping,
      },
    );
  }

  // The user's handler runs first and can skip the internal one with `preventBaseUIHandler()`,
  // as `mergeProps` chains them; the button's handlers wrap the result.
  const userProps = componentProps as Record<string, any>;
  const chained = (key: string) => {
    const internal = (props as Record<string, any>)[key] as ((event: Event) => void) | undefined;
    return (event: BaseUIEvent<any>) => {
      makeEventPreventable(event);
      userProps[key]?.(event);
      if (internal && !event.baseUIHandlerPrevented) {
        internal(event);
      }
    };
  };
  const buttonHandlers = getButtonEventHandlers({
    onClick: chained('onClick'),
    onMouseDown: chained('onMouseDown'),
    onKeyDown: chained('onKeyDown'),
    onKeyUp: chained('onKeyUp'),
    onPointerDown: chained('onPointerDown'),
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
  // Solid: read once, as `getButtonProps` does.
  const native = untrack(() => componentProps.nativeButton ?? true);
  const defaultLabel = isIncrement ? 'Increase' : 'Decrease';
  const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, buttonRef);

  const element = (
    <button
      type="button"
      role={native ? undefined : 'button'}
      disabled={disabled()}
      aria-disabled={ariaValue(focusableWhenDisabledProps['aria-disabled'])}
      aria-label={'aria-label' in componentProps ? componentProps['aria-label'] : defaultLabel}
      aria-controls={rootContext.id}
      // Keyboard users shouldn't have access to the buttons, since they can use the input
      // element to change the value (see `props` above).
      tabindex={-1}
      data-disabled={buttonState.disabled ? '' : undefined}
      data-readonly={buttonState.readOnly ? '' : undefined}
      data-required={buttonState.required ? '' : undefined}
      data-scrubbing={buttonState.scrubbing ? '' : undefined}
      data-valid={buttonState.valid === true ? '' : undefined}
      data-invalid={buttonState.valid === false ? '' : undefined}
      data-touched={buttonState.touched ? '' : undefined}
      data-dirty={buttonState.dirty ? '' : undefined}
      data-filled={buttonState.filled ? '' : undefined}
      data-focused={buttonState.focused ? '' : undefined}
      class={resolveClassName(componentProps.class as any, buttonState)}
      style={mergeSelectNoneStyle(resolveStyle(componentProps.style as any, buttonState))}
      ref={ref ?? undefined}
      onClick={buttonHandlers.onClick}
      onMouseDown={buttonHandlers.onMouseDown}
      onKeyDown={onKeyDown}
      onKeyUp={buttonHandlers.onKeyUp}
      onPointerDown={buttonHandlers.onPointerDown}
      onPointerUp={chained('onPointerUp')}
      onPointerMove={chained('onPointerMove')}
      onMouseEnter={chained('onMouseEnter')}
      onMouseLeave={chained('onMouseLeave')}
      onMouseUp={chained('onMouseUp')}
      onTouchStart={chained('onTouchStart')}
      onTouchEnd={chained('onTouchEnd')}
    >
      {componentProps.children}
    </button>
  ) as HTMLButtonElement;
  spreadOtherProps(element, componentProps, otherKeys, STEPPER_DIRECT_PROPS);
  return element;
}

const STEPPER_DIRECT_PROPS = createDirectProps(
  // The props the button reads itself.
  [
    'render',
    'class',
    'disabled',
    'nativeButton',
    'style',
    'ref',
    'children',
    // Replaces the default label, as the merged path does.
    'aria-label',
    // Chained with the button's and the press-and-hold handlers, as the merged path does.
    'onClick',
    'onMouseDown',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
    'onPointerUp',
    'onPointerMove',
    'onMouseEnter',
    'onMouseLeave',
    'onMouseUp',
    'onTouchStart',
    'onTouchEnd',
  ],
  // The attributes the button binds itself.
  [
    'type',
    'role',
    'aria-disabled',
    'aria-controls',
    'tabindex',
    'tabIndex',
    'data-disabled',
    'data-readonly',
    'data-required',
    'data-scrubbing',
    'data-valid',
    'data-invalid',
    'data-touched',
    'data-dirty',
    'data-filled',
    'data-focused',
  ],
);

/** Solid: `SELECT_NONE_STYLE` merged with the user's style, as `mergeProps` merges styles. */
function mergeSelectNoneStyle(style: JSX.CSSProperties | string | undefined) {
  if (style == null) {
    return SELECT_NONE_STYLE;
  }
  if (typeof style === 'string') {
    return `-webkit-user-select:none;user-select:none;${style}`;
  }
  return { ...SELECT_NONE_STYLE, ...style };
}

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}
