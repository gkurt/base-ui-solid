// Port of packages/react/src/otp-field/input/OTPFieldInput.tsx
// Solid:
// - Context values and state are read lazily (getters); handlers read them when they fire.
// - React's `onChange` on a text input becomes `onInput` (Solid binds native events), and
//   `event.nativeEvent` is the event itself.
// - React's controlled input restores the rendered value after a change it doesn't apply (a
//   rejected character, a canceled change). Solid has no controlled inputs, so the slot writes the
//   value it will render back after each input event (`restoreRenderedValue`).
// - Attribute names follow Solid (`inputmode`, `autocomplete`, `autocorrect`, `spellcheck`,
//   `enterkeyhint`, `maxlength`, `tabindex`, `readonly`); ARIA booleans are strings.
// - `ref` is a prop (kept in the element props, so it attaches first, as upstream's
//   `forwardedRef`).
// - React-only: `SafeReact.captureOwnerStack` (no owner stacks in Solid).
import { createEffect, merge, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { warn } from '../../base-utils/warn';
import { platform } from '../../base-utils/platform';
import { signal } from '../../base-utils/signal';
import { stopEvent } from '../../utils/popups/event';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import type { BaseUIComponentProps } from '../../internals/types';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useRenderElement } from '../../internals/useRenderElement';
import { REASONS } from '../../internals/reasons';
import { useOTPFieldRootContext } from '../root/OTPFieldRootContext';
import type { OTPFieldRootState } from '../root/OTPFieldRoot';
import { inputStateAttributesMapping } from '../utils/stateAttributesMapping';
import { removeOTPCharacter, replaceOTPValue } from '../utils/otp';

type InputEventWithTarget<E extends Event> = E & { currentTarget: HTMLInputElement };

/**
 * An individual OTP character input.
 * Renders an `<input>` element.
 *
 * Documentation: [Base UI OTP Field](https://base-ui.com/react/components/otp-field)
 */
export function OTPFieldInput(componentProps: OTPFieldInput.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'aria-label',
    'aria-labelledby',
    'render',
    'class',
    'style',
  );

  const context = useOTPFieldRootContext();
  const {
    focusInput,
    handleInputBlur,
    handleInputFocus,
    normalizeInput,
    setFocused: setRootFocused,
    setValue,
    state,
  } = context;

  const { ref: listItemRef, index } = useCompositeListItem({ guess: true });
  const inputRef = { current: null as HTMLInputElement | null };
  const setFocused = useSetFieldFocused(() => state.disabled, inputRef, setRootFocused);
  const direction = useDirection();

  // While an IME composition is active, Safari exposes the in-progress text through `onChange`
  // as an accumulating string (`d`, then `dd`, then `ddd`). Committing those intermediate values
  // would treat them as bulk input and fill too many slots, so the text is only buffered here
  // and committed once on `compositionend`.
  const [composingValue, setComposingValue] = signal<string | null>(null);

  const slotValue = () => state.value[index()] ?? '';
  const inputState: OTPFieldInputState = merge(state, {
    get value() {
      return slotValue();
    },
    get index() {
      return index();
    },
    get filled() {
      return slotValue() !== '';
    },
  }) as OTPFieldInputState;
  const ariaLabel = () => (index() === 0 ? undefined : componentProps['aria-label']);
  const renderedValue = () => composingValue() ?? slotValue();

  /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => [index(), componentProps['aria-label']] as const,
      ([currentIndex, externalAriaLabel]) => {
        if (currentIndex !== 0 || externalAriaLabel == null || inputRef.current?.labels?.length) {
          return;
        }

        warn(
          '<OTPField.Input> ignores `aria-label` on the first input. Use a `<label>` or `<Field.Label>` to label the OTP field.',
          // React-only: SafeReact.captureOwnerStack
          '',
        );
      },
    );
  }

  // Solid: refs are never called with `null`, so the element ref is released on cleanup.
  onCleanup(() => {
    inputRef.current = null;
  });

  // Solid: restores the value the slot renders after a change event, as React's controlled input
  // does. `committedValue` is the OTP value the event committed, if any (its signal write is not
  // visible until the next flush).
  function restoreRenderedValue(input: HTMLInputElement, committedValue?: string | null) {
    const expected =
      untrack(composingValue) ??
      (committedValue != null ? (committedValue[untrack(index)] ?? '') : untrack(slotValue));
    if (input.value !== expected) {
      input.value = expected;
    }
  }

  function commitValue(
    rawValue: string,
    reason: typeof REASONS.inputChange | typeof REASONS.inputPaste,
    event: InputEventWithTarget<Event>,
  ): string | null {
    const nextDigits = normalizeInput(rawValue, reason, event);
    const currentIndex = untrack(index);
    const value = untrack(() => state.value);
    const length = untrack(() => state.length);

    if (nextDigits === '') {
      // Typed input edits the slot in place: clear it, or restore its character when every
      // typed character was rejected. An empty or fully rejected paste changes nothing.
      if (reason === REASONS.inputChange) {
        const currentSlotValue = untrack(slotValue);
        if (rawValue === '') {
          return setValue(removeOTPCharacter(value, currentIndex), REASONS.inputClear, event);
        }
        if (currentSlotValue !== '') {
          event.currentTarget.value = currentSlotValue;
          event.currentTarget.select();
        }
      }
      return null;
    }

    return setValue(
      replaceOTPValue(
        value,
        currentIndex,
        nextDigits,
        length,
        untrack(() => context.validationType),
        untrack(() => context.normalizeValue),
      ),
      reason,
      event,
      Math.min(currentIndex + nextDigits.length, length - 1),
    );
  }

  const inputProps = {
    get id() {
      const id = context.id;
      return index() === 0 || id == null ? id : `${id}-${index() + 1}`;
    },
    get value() {
      return renderedValue();
    },
    get type() {
      return context.mask ? 'password' : 'text';
    },
    get inputmode() {
      return context.inputMode;
    },
    get autocomplete() {
      return index() === 0 ? context.autoComplete : 'off';
    },
    autocorrect: 'off',
    spellcheck: 'false',
    get enterkeyhint() {
      return index() === state.length - 1 ? 'done' : 'next';
    },
    // Only the first slot has a max length to avoid password manager bubbles appearing after later inputs.
    get maxlength() {
      return index() === 0 ? state.length : undefined;
    },
    get tabindex() {
      return context.activeIndex === index() ? 0 : -1;
    },
    get disabled() {
      return state.disabled;
    },
    get form() {
      return context.form;
    },
    get pattern() {
      return context.pattern;
    },
    get readonly() {
      return state.readOnly;
    },
    get required() {
      return state.required;
    },
    get 'aria-labelledby'() {
      return ariaLabel() == null
        ? (componentProps['aria-labelledby'] ?? context.inputAriaLabelledBy)
        : undefined;
    },
    get 'aria-invalid'() {
      return !state.disabled && context.invalid ? 'true' : undefined;
    },
    get 'aria-label'() {
      return ariaLabel();
    },
    onMouseDown(event: MouseEvent) {
      if (event.defaultPrevented || untrack(() => state.disabled)) {
        return;
      }

      event.preventDefault();
      focusInput(untrack(index));
    },
    onFocus(event: InputEventWithTarget<FocusEvent>) {
      if (event.defaultPrevented || untrack(() => state.disabled)) {
        return;
      }

      setFocused(true);
      handleInputFocus(untrack(index), event);
    },
    onBlur(event: InputEventWithTarget<FocusEvent>) {
      if (event.defaultPrevented) {
        return;
      }

      // Focus moving to a sibling slot stays inside the root; `handleInputBlur` clears the
      // focused state only when focus leaves the root, so slot-to-slot moves don't churn it.
      handleInputBlur(event);
    },
    onCompositionStart() {
      // Some Android keyboards report all text as always-composing, so Android keeps
      // committing through `onChange`.
      if (!platform.os.android) {
        setComposingValue(untrack(slotValue));
      }
    },
    onCompositionEnd(event: InputEventWithTarget<CompositionEvent>) {
      if (untrack(composingValue) == null) {
        return;
      }

      setComposingValue(null);

      let committedValue: string | null = null;
      if (!untrack(() => state.disabled) && !untrack(() => state.readOnly)) {
        committedValue = commitValue(event.currentTarget.value, REASONS.inputChange, event);
      }
      restoreRenderedValue(event.currentTarget, committedValue);
    },
    onInput(event: InputEventWithTarget<InputEvent>) {
      if (event.defaultPrevented || untrack(() => state.disabled) || untrack(() => state.readOnly)) {
        restoreRenderedValue(event.currentTarget);
        return;
      }

      if (untrack(composingValue) != null) {
        setComposingValue(event.currentTarget.value);
        return;
      }

      restoreRenderedValue(
        event.currentTarget,
        commitValue(event.currentTarget.value, REASONS.inputChange, event),
      );
    },
    onKeyDown(event: InputEventWithTarget<KeyboardEvent>) {
      // Browsers deliver real key names (such as `Backspace`) for keydowns inside a composition.
      // The IME owns editing until `compositionend`, so OTP commands must not run on them.
      if (
        event.defaultPrevented ||
        untrack(() => state.disabled) ||
        untrack(composingValue) != null
      ) {
        return;
      }

      const currentIndex = untrack(index);
      const value = untrack(() => state.value);
      const length = untrack(() => state.length);
      const currentSlotValue = untrack(slotValue);
      const lastIndex = Math.max(length - 1, 0);
      const endTargetIndex = Math.min(value.length, lastIndex);
      const hasBoundaryModifier = (event.ctrlKey || event.metaKey) && !event.altKey;
      const isRtl = untrack(direction) === 'rtl';
      let navigationIndex: number | undefined;

      // `focusInput` clamps the index to the rendered slots.
      if (event.key === (isRtl ? 'ArrowRight' : 'ArrowLeft')) {
        navigationIndex = hasBoundaryModifier ? 0 : currentIndex - 1;
      } else if (event.key === (isRtl ? 'ArrowLeft' : 'ArrowRight')) {
        navigationIndex = hasBoundaryModifier
          ? endTargetIndex
          : Math.min(lastIndex, currentIndex + 1);
      } else if (event.key === 'Home' || event.key === 'ArrowUp') {
        navigationIndex = 0;
      } else if (event.key === 'End' || event.key === 'ArrowDown') {
        navigationIndex = endTargetIndex;
      }

      if (navigationIndex != null) {
        stopEvent(event);
        focusInput(navigationIndex);
        return;
      }

      if (untrack(() => state.readOnly)) {
        return;
      }

      function setKeyboardValue(nextValue: string, targetIndex: number) {
        setValue(nextValue, REASONS.keyboard, event, targetIndex);
      }

      if (event.key === 'Backspace' && hasBoundaryModifier) {
        stopEvent(event);
        setKeyboardValue('', 0);
        return;
      }

      if (event.key === 'Delete') {
        stopEvent(event);
        setKeyboardValue(removeOTPCharacter(value, currentIndex), currentIndex);
        return;
      }

      const fullSelection =
        event.currentTarget.selectionStart === 0 &&
        event.currentTarget.selectionEnd === event.currentTarget.value.length;

      if (event.key.length === 1 && fullSelection && currentSlotValue === event.key) {
        stopEvent(event);
        if (currentIndex < length - 1) {
          focusInput(currentIndex + 1);
        }
        return;
      }

      if (event.key === 'Backspace') {
        stopEvent(event);
        const targetIndex = Math.max(0, currentIndex - 1);
        const deleteIndex = currentSlotValue === '' ? targetIndex : currentIndex;
        setKeyboardValue(removeOTPCharacter(value, deleteIndex), targetIndex);
      }
    },
    onPaste(event: InputEventWithTarget<ClipboardEvent>) {
      if (event.defaultPrevented || untrack(() => state.disabled) || untrack(() => state.readOnly)) {
        return;
      }

      let rawValue = '';

      try {
        rawValue = event.clipboardData?.getData('text/plain') ?? '';
      } catch {
        /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
        if (process.env.NODE_ENV !== 'production') {
          warn(
            '<OTPField.Input> could not read clipboard text during paste handling.',
            // React-only: SafeReact.captureOwnerStack
            '',
          );
        }

        return;
      }

      event.preventDefault();
      commitValue(rawValue, REASONS.inputPaste, event);
    },
  };

  return useRenderElement<OTPFieldInputState, HTMLInputElement, 'input'>(
    'input',
    componentProps,
    {
      ref: [listItemRef, inputRef],
      state: inputState,
      props: [inputProps, elementProps],
      stateAttributesMapping: inputStateAttributesMapping,
    },
  );
}

export interface OTPFieldInputState extends Omit<OTPFieldRootState, 'filled' | 'value'> {
  /**
   * Whether this input contains a character.
   */
  filled: boolean;
  /**
   * The input index.
   */
  index: number;
  /**
   * The character rendered in this slot.
   */
  value: string;
}

export interface OTPFieldInputProps extends BaseUIComponentProps<'input', OTPFieldInputState> {}

export namespace OTPFieldInput {
  export type State = OTPFieldInputState;
  export type Props = OTPFieldInputProps;
}
