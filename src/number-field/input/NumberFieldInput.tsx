// Port of packages/react/src/number-field/input/NumberFieldInput.tsx
// Solid:
// - Context values and state are read lazily (getters); handlers read them when they fire.
// - React's `onChange` on a text input becomes `onInput` (Solid binds native events), and
//   `event.nativeEvent` is the event itself.
// - React's controlled input restores the rendered value after a rejected change. Solid has no
//   controlled inputs, so a rejected change restores the DOM value by hand.
// - The paste caret restore runs from an effect on the input value (upstream: a layout effect
//   after every render).
// - Attribute names follow Solid (`inputmode`, `autocomplete`, `autocorrect`, `spellcheck`,
//   `readonly`).
// - Solid-only: without a `render` prop the input is rendered with its attributes bound directly
//   and the user's other props spread separately (see `utils/directProps.ts`).
import { createEffect, isStatic, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { makeEventPreventable } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { warn } from '../../base-utils/warn';
import { formatNumber } from '../../base-utils/formatNumber';
import { useNumberFieldRootContext } from '../root/NumberFieldRootContext';
import type { BaseUIComponentProps, BaseUIEvent, HTMLProps } from '../../internals/types';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useRegisterFieldControl } from '../../internals/field-register-control/useRegisterFieldControl';
import { useFormContext } from '../../internals/form-context/FormContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import {
  getNumberLocaleDetails,
  isNumeralChar,
  parseNumber,
  ANY_MINUS_DETECT_RE,
  SIGN_RE,
  FORMAT_CONTROL_DETECT_RE,
} from '../utils/parse';
import type { NumberFieldRootState } from '../root/NumberFieldRoot';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  createChangeEventDetails,
  createGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import { useValueChanged } from '../../internals/useValueChanged';
import { REASONS } from '../../internals/reasons';
import { hasNumberFormatRoundingOptions, removeFloatingPointErrors } from '../utils/validate';

type InputEventWithTarget<E extends Event> = E & { currentTarget: HTMLInputElement };

const NAVIGATE_KEYS = new Set([
  'Backspace',
  'Delete',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
  'Enter',
  'Escape',
]);

/**
 * The native input control in the number field.
 * Renders an `<input>` element.
 *
 * Documentation: [Base UI Number Field](https://base-ui.com/react/components/number-field)
 */
export function NumberFieldInput(componentProps: NumberFieldInput.Props): JSX.Element {
  const rootContext = useNumberFieldRootContext();
  const {
    allowInputSyncRef,
    formatOptionsRef,
    incrementValue,
    setValue,
    state,
    setInputValue,
    inputRef,
    onValueCommitted,
    lastChangedValueRef,
    hasPendingCommitRef,
    valueRef,
  } = rootContext;
  const disabled = () => state.disabled;
  const readOnly = () => state.readOnly;
  const keySet = () => (rootContext.allowNegative ? 'signedKeys' : 'keys');

  const { clearErrors } = useFormContext();
  const fieldRootContext = useFieldRootContext();
  const { setTouched, shouldValidateOnChange, validation } = fieldRootContext;
  const labelableContext = useLabelableContext();

  const setFocused = useSetFieldFocused(disabled, inputRef);

  // Solid: refs are never called with `null`, so the element ref is released on cleanup.
  onCleanup(() => {
    inputRef.current = null;
  });

  const blockRevalidationRef = { current: false };
  const pendingCaretRef = { current: null as number | null };

  useRegisterFieldControl(
    inputRef,
    () => rootContext.id,
    () => state.value,
    undefined,
    () => !disabled(),
    () => rootContext.nameProp,
  );

  // After a paste splices text into the controlled value, the browser would otherwise drop the
  // caret at the end of the new value. Restore it just after the inserted text.
  createEffect(
    () => state.inputValue,
    () => {
      if (pendingCaretRef.current != null) {
        const caret = pendingCaretRef.current;
        pendingCaretRef.current = null;
        inputRef.current?.setSelectionRange(caret, caret);
      }
    },
  );

  useValueChanged(
    () => state.value,
    () => {
      // Solid: runs in an effect callback, so the latest values are read untracked.
      untrack(() => {
        clearErrors(rootContext.name);

        if (blockRevalidationRef.current && !shouldValidateOnChange()) {
          blockRevalidationRef.current = false;
          return;
        }

        validation.change(state.value);
      });
    },
  );

  const inputProps: HTMLProps = {
    get id() {
      return rootContext.id;
    },
    get form() {
      return rootContext.form;
    },
    get required() {
      return state.required;
    },
    get disabled() {
      return disabled();
    },
    get readonly() {
      return readOnly();
    },
    get inputmode() {
      return rootContext.inputMode;
    },
    get value() {
      return state.inputValue;
    },
    type: 'text',
    autocomplete: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    'aria-roledescription': 'Number field',
    get 'aria-invalid'() {
      return !disabled() && fieldRootContext.invalid ? 'true' : undefined;
    },
    get 'aria-labelledby'() {
      return labelableContext.labelId;
    },
    onFocus(event: InputEventWithTarget<FocusEvent>) {
      // Read-only inputs are still focusable; only the value-changing handlers stay gated on it.
      if (event.defaultPrevented || disabled()) {
        return;
      }

      setFocused(true);
    },
    onBlur(event: InputEventWithTarget<FocusEvent>) {
      if (event.defaultPrevented || disabled()) {
        return;
      }

      setTouched(true);
      setFocused(false);

      if (readOnly()) {
        return;
      }

      const inputValue = state.inputValue;
      const value = state.value;
      const locale = rootContext.locale;
      const validationMode = fieldRootContext.validationMode;
      const hadManualInput = !allowInputSyncRef.current;
      const hadPendingProgrammaticChange = hasPendingCommitRef.current;

      allowInputSyncRef.current = true;

      if (inputValue.trim() === '') {
        const clearDetails = createChangeEventDetails(REASONS.inputClear, event);
        setValue(null, clearDetails);
        // Respect a canceled clear, mirroring the non-empty blur path below.
        if (clearDetails.isCanceled) {
          return;
        }
        if (validationMode === 'onBlur') {
          validation.commit(null);
        }
        // Don't report a commit when blurring an already-empty field that the user never
        // interacted with: nothing was cleared and no programmatic change is pending.
        if (hadManualInput || hadPendingProgrammaticChange || value !== null) {
          onValueCommitted(null, createGenericEventDetails(REASONS.inputClear, event));
        }
        return;
      }

      const formatOptions = formatOptionsRef.current;

      // Without a manual edit, the visible text is purely formatted display, so keep the
      // authoritative numeric value rather than re-parsing it: rounded text discards precision,
      // and compact text (`1.2K`) can't be reversed (e.g. focus/blur with no edits, or blur after
      // a programmatic change).
      let committed = hadManualInput ? parseNumber(inputValue, locale, formatOptions) : value;
      if (hadManualInput && committed === null) {
        return;
      }

      // Explicit rounding options apply to the committed value, whether typed or external. Avoid
      // applying Intl's default precision unless the format opts into rounding.
      if (committed !== null && hasNumberFormatRoundingOptions(formatOptions)) {
        committed = removeFloatingPointErrors(committed, formatOptions);
      }

      const nextEventDetails = createGenericEventDetails(REASONS.inputBlur, event);
      // A `NaN` value never equals itself, so don't treat it as changed on every blur
      const shouldUpdateValue = value !== committed && !Number.isNaN(committed);

      // Use the stored value after `setValue` clamps it.
      let committedValue = committed;
      if (shouldUpdateValue) {
        const changeDetails = createChangeEventDetails(REASONS.inputBlur, event);
        blockRevalidationRef.current = true;
        setValue(committed, changeDetails);
        if (changeDetails.isCanceled) {
          blockRevalidationRef.current = false;
          return;
        }
        committedValue = lastChangedValueRef.current;
        // If validation normalized back to the current value, `useValueChanged` won't fire to
        // reset the flag, so reset it here or the next external change won't revalidate.
        if (committedValue === value) {
          blockRevalidationRef.current = false;
        }
      }
      if (validationMode === 'onBlur') {
        validation.commit(committedValue);
      }
      if (hadManualInput || shouldUpdateValue || hadPendingProgrammaticChange) {
        onValueCommitted(committedValue, nextEventDetails);
      }

      // Normalize only the displayed text
      const canonicalText = formatNumber(committedValue, locale, formatOptions);
      if (inputValue !== canonicalText) {
        setInputValue(canonicalText);
      }
    },
    onInput(event: InputEventWithTarget<InputEvent>) {
      // Workaround for https://github.com/react/react/issues/9023
      if (event.defaultPrevented) {
        // Solid: restore the rendered text, as React's controlled input does.
        event.currentTarget.value = state.inputValue;
        return;
      }

      const targetValue = event.currentTarget.value;
      const locale = rootContext.locale;

      if (targetValue.trim() === '') {
        allowInputSyncRef.current = false;
        setInputValue(targetValue);
        setValue(null, createChangeEventDetails(REASONS.inputClear, event));
        return;
      }

      // Update the input text immediately and only fire onValueChange if the typed value is
      // currently parseable into a number. This preserves good UX for IME
      // composition/partial input while still providing live numeric updates when possible.
      const details = getNumberLocaleDetails(locale, formatOptionsRef.current);
      const allowedKeys = details[keySet()];
      const isValidCharacterString = Array.from(targetValue).every(
        (ch) =>
          isNumeralChar(ch) ||
          ANY_MINUS_DETECT_RE.test(ch) ||
          allowedKeys.includes(ch) ||
          // Bidi/format controls are stripped by `parseNumber`; don't let them reject the string
          // (RTL locales insert them around exponent/currency signs, e.g. scientific notation).
          FORMAT_CONTROL_DETECT_RE.test(ch),
      );

      // A rejected change leaves the synced text in place, so it doesn't count as a manual edit
      if (!isValidCharacterString) {
        // Solid: restore the rendered text, as React's controlled input does.
        event.currentTarget.value = state.inputValue;
        return;
      }

      allowInputSyncRef.current = false;
      const parsedValue = parseNumber(targetValue, locale, formatOptionsRef.current);

      setInputValue(targetValue);

      if (parsedValue !== null) {
        setValue(parsedValue, createChangeEventDetails(REASONS.inputChange, event));
      }
    },
    onKeyDown(event: InputEventWithTarget<KeyboardEvent>) {
      if (event.defaultPrevented || readOnly() || disabled()) {
        return;
      }

      const nativeEvent = event;
      const inputValue = state.inputValue;
      const locale = rootContext.locale;
      const min = rootContext.min;
      const max = rootContext.max;

      // Snapshot the dirty state without clearing it: navigation/allowed keys (ArrowLeft, Tab,
      // Enter, Escape, …) return early without changing the value, so marking the input synced
      // here would wrongly discard dirty-input authority. Only the value-changing branches below
      // mark it synced.
      const hadManualInput = !allowInputSyncRef.current;

      const details = getNumberLocaleDetails(locale, formatOptionsRef.current);
      const allowedKeys = details[keySet()];
      let isAllowedNonNumericKey = event.key.length === 1 && allowedKeys.includes(event.key);

      const { decimal, currency, percentSign } = details;
      const { selectionStart, selectionEnd } = event.currentTarget;

      // A sign or formatting symbol can replace the existing one in the selection.
      const key = event.key;
      if (
        isAllowedNonNumericKey &&
        (SIGN_RE.test(key) || [decimal, currency, percentSign].includes(key))
      ) {
        const index = SIGN_RE.test(key) ? inputValue.search(SIGN_RE) : inputValue.indexOf(key);
        isAllowedNonNumericKey =
          index < 0 ||
          (selectionStart != null &&
            selectionEnd != null &&
            selectionStart <= index &&
            index < selectionEnd);
      }

      // Alt+ArrowUp/ArrowDown selects smallStep, so don't treat it as a bypass modifier.
      const isStepKey = event.key === 'ArrowUp' || event.key === 'ArrowDown';

      if (
        // Allow composition events (e.g., pinyin)
        // event.nativeEvent.isComposing does not work in Safari:
        // https://bugs.webkit.org/show_bug.cgi?id=165004
        event.which === 229 ||
        (event.altKey && !isStepKey) ||
        event.ctrlKey ||
        event.metaKey ||
        isAllowedNonNumericKey ||
        isNumeralChar(event.key) ||
        NAVIGATE_KEYS.has(event.key)
      ) {
        return;
      }

      // Home/End jump to the corresponding bound, but only when that bound is defined.
      let boundaryValue: number | null = null;
      if (event.key === 'Home' && min != null) {
        boundaryValue = min;
      } else if (event.key === 'End' && max != null) {
        boundaryValue = max;
      }

      // Let the browser handle multi-character keys we don't act on (PageUp, Insert, F-keys,
      // Home/End without min/max); invalid single characters are still blocked below.
      if (event.key.length > 1 && !isStepKey && boundaryValue === null) {
        return;
      }

      // Step from the authoritative numeric value unless the input has unsaved manual edits.
      // When the text is already synced, parsing the rounded display would collapse precision,
      // so pass no `currentValue` and let `incrementValue` fall back to the numeric state
      // (mirrors the button path).
      const currentValue = hadManualInput
        ? parseNumber(inputValue, locale, formatOptionsRef.current)
        : null;

      // Prevent insertion of text or caret from moving.
      event.preventDefault();
      event.stopPropagation();

      const commitDetails = createGenericEventDetails(REASONS.keyboard, nativeEvent);

      let changed = false;
      if (isStepKey || boundaryValue !== null) {
        allowInputSyncRef.current = true;
      }
      if (isStepKey) {
        // When stepping from the synced numeric state, refresh the commit ref to the current
        // value so a canceled step can't commit a stale `lastChangedValueRef` left over from an
        // earlier change (mirrors the button path).
        if (!hadManualInput) {
          lastChangedValueRef.current = valueRef.current;
        }

        changed = incrementValue({
          direction: event.key === 'ArrowUp' ? 1 : -1,
          currentValue,
          event: nativeEvent,
          reason: REASONS.keyboard,
        });
      } else if (boundaryValue !== null) {
        changed = setValue(boundaryValue, createChangeEventDetails(REASONS.keyboard, nativeEvent));
      }

      // `changed` is only true when `setValue` applied the change, which records the stored
      // (clamped/snapped) value, so commit that rather than the pre-validation input.
      if (changed) {
        onValueCommitted(lastChangedValueRef.current, commitDetails);
      }
    },
    onPaste(event: InputEventWithTarget<ClipboardEvent>) {
      if (event.defaultPrevented || readOnly() || disabled()) {
        return;
      }

      let pastedData = '';

      try {
        pastedData = event.clipboardData?.getData('text/plain') ?? '';
      } catch {
        /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
        if (process.env.NODE_ENV !== 'production') {
          // React-only: SafeReact.captureOwnerStack (no owner stacks in Solid).
          warn('<NumberField.Input> could not read clipboard text during paste handling.', '');
        }

        return;
      }

      // Prevent `onChange` from being called.
      event.preventDefault();

      // Insert the pasted text at the caret/selection instead of replacing the entire value,
      // matching native input behavior (e.g. pasting "5" into "123|" yields "1235").
      // The component renders `type="text"`, which always reports a selection range. Overriding
      // `type` with a selection-less one (`email`, `number`) is unsupported either way: the caret
      // restore above throws on those, so there is no working behavior to preserve here.
      const inputValue = state.inputValue;
      const input = event.currentTarget;
      const selectionStart = input.selectionStart!;
      const selectionEnd = input.selectionEnd!;
      const nextText =
        inputValue.slice(0, selectionStart) + pastedData + inputValue.slice(selectionEnd);

      const parsedValue = parseNumber(nextText, rootContext.locale, formatOptionsRef.current);

      if (parsedValue !== null) {
        allowInputSyncRef.current = false;
        pendingCaretRef.current = selectionStart + pastedData.length;
        setValue(parsedValue, createChangeEventDetails(REASONS.inputPaste, event));
        setInputValue(nextText);
      }
    },
  } as HTMLProps;

  const otherKeys = getOtherPropKeys(componentProps, INPUT_DIRECT_PROPS);
  if (
    otherKeys === undefined ||
    !isStatic(componentProps, 'render') ||
    untrack(() => componentProps.render) !== undefined
  ) {
    const elementProps = omit(componentProps, 'render', 'class', 'style');

    return useRenderElement('input', componentProps, {
      ref: [inputRef],
      state,
      props: [
        inputProps,
        elementProps,
        (props: HTMLProps) => validation.getValidationProps(disabled, props),
      ],
      stateAttributesMapping,
    });
  }

  const userProps = componentProps as Record<string, any>;
  // The user's handler runs first and can skip the input's with `preventBaseUIHandler()`, as
  // `mergeProps` chains them.
  const chained = (key: string) => {
    const internal = (inputProps as Record<string, any>)[key] as (event: Event) => void;
    return (event: BaseUIEvent<any>) => {
      makeEventPreventable(event);
      userProps[key]?.(event);
      if (!event.baseUIHandlerPrevented) {
        internal(event);
      }
    };
  };
  // The user's `aria-describedby` and `aria-invalid` go through `getValidationProps`, which
  // combines them with the field's, as on the merged path.
  const validationProps = validation.getValidationProps(disabled, {
    get 'aria-describedby'() {
      return userProps['aria-describedby'];
    },
    get 'aria-invalid'() {
      return 'aria-invalid' in componentProps ? userProps['aria-invalid'] : inputProps['aria-invalid'];
    },
  });
  const ref = useMergedRefs<HTMLInputElement>(untrack(() => componentProps.ref) as any, inputRef);

  const element = (
    <input
      id={rootContext.id}
      form={rootContext.form}
      required={state.required}
      disabled={disabled()}
      readonly={readOnly()}
      inputmode={rootContext.inputMode}
      value={state.inputValue}
      type="text"
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      aria-roledescription={
        'aria-roledescription' in componentProps
          ? componentProps['aria-roledescription']
          : 'Number field'
      }
      aria-invalid={ariaValue(validationProps['aria-invalid'])}
      aria-describedby={validationProps['aria-describedby']}
      aria-labelledby={labelableContext.labelId}
      data-disabled={state.disabled ? '' : undefined}
      data-readonly={state.readOnly ? '' : undefined}
      data-required={state.required ? '' : undefined}
      data-scrubbing={state.scrubbing ? '' : undefined}
      data-valid={state.valid === true ? '' : undefined}
      data-invalid={state.valid === false ? '' : undefined}
      data-touched={state.touched ? '' : undefined}
      data-dirty={state.dirty ? '' : undefined}
      data-filled={state.filled ? '' : undefined}
      data-focused={state.focused ? '' : undefined}
      class={resolveClassName(componentProps.class as any, state)}
      style={resolveStyle(componentProps.style as any, state)}
      ref={ref ?? undefined}
      onFocus={chained('onFocus')}
      onBlur={chained('onBlur')}
      onInput={chained('onInput')}
      onKeyDown={chained('onKeyDown')}
      onPaste={chained('onPaste')}
    />
  ) as HTMLInputElement;
  spreadOtherProps(element, componentProps, otherKeys, INPUT_DIRECT_PROPS);
  return element;
}

const INPUT_DIRECT_PROPS = createDirectProps(
  // The props the input reads itself.
  [
    'render',
    'class',
    'style',
    'ref',
    'children',
    // Replaces the default role description, as the merged path does.
    'aria-roledescription',
    // Merged into the bound value by `getValidationProps`.
    'aria-describedby',
    'aria-invalid',
    // Chained with the input's handlers, as the merged path does.
    'onFocus',
    'onBlur',
    'onInput',
    'onKeyDown',
    'onPaste',
  ],
  // The attributes the input binds itself.
  [
    'id',
    'form',
    'required',
    'disabled',
    'readonly',
    'readOnly',
    'inputmode',
    'inputMode',
    'value',
    'type',
    'autocomplete',
    'autoComplete',
    'autocorrect',
    'autoCorrect',
    'spellcheck',
    'spellCheck',
    'aria-labelledby',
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

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

export interface NumberFieldInputState extends NumberFieldRootState {}

export interface NumberFieldInputProps extends BaseUIComponentProps<
  'input',
  NumberFieldInputState
> {
  /**
   * A user-friendly description of the input's role for assistive tech. This is a role
   * description, not an accessible name — use `Field.Label` or `aria-label` to name the control.
   * @default 'Number field'
   */
  'aria-roledescription'?: string | undefined;
}

export namespace NumberFieldInput {
  export type State = NumberFieldInputState;
  export type Props = NumberFieldInputProps;
}
