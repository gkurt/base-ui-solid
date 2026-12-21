// Port of packages/react/src/number-field/root/NumberFieldRoot.tsx
// Solid:
// - Props are read lazily; `state` and the context value are objects with getters, and the
//   element renders inside the provider so the parts resolve the context.
// - `useValueAsRef(value)` becomes a `{ current }` object synced from an effect, as upstream's
//   layout effect does (parts also write it, so it can't be a getter).
// - `formatOptionsRef` reads the `format` prop when accessed.
// - `useForcedRerendering` becomes a version signal that the input-value sync effect tracks.
// - The iOS `inputMode` is derived instead of relayed through an effect.
// - The hidden input's React `onChange` becomes `onInput` (Solid binds native events).
// - Solid-only: without a `render` prop the root element is rendered with its attributes bound
//   directly (see `utils/directProps.ts`), and the hidden input binds its own props and only
//   reads the validation attributes from `getValidationProps`.
import { createEffect, isStatic, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { useControlled } from '../../base-utils/useControlled';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import {
  visuallyHiddenInputCss,
  visuallyHiddenInputPinnedCss,
} from '../../base-utils/visuallyHidden';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { ownerDocument } from '../../base-utils/owner';
import { platform } from '../../base-utils/platform';
import { formatNumber } from '../../base-utils/formatNumber';
import { activeElement } from '../../base-utils/shadowDom';
import { signal } from '../../base-utils/signal';
import type { InputMode } from './NumberFieldRootContext';
import { NumberFieldRootContext } from './NumberFieldRootContext';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useFormContext } from '../../internals/form-context/FormContext';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import type { BaseUIComponentProps } from '../../internals/types';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import { toValidatedNumber } from '../utils/validate';
import type {
  EventWithOptionalKeyState,
  ChangeEventCustomProperties,
  IncrementValueParameters,
  ValueChangeResult,
} from '../utils/types';
import {
  createChangeEventDetails,
  createGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import type {
  BaseUIChangeEventDetails,
  BaseUIGenericEventDetails,
  ReasonToEvent,
} from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { handleHiddenInputInvalid } from '../../internals/handleHiddenInputInvalid';

/**
 * Groups all parts of the number field and manages its state.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Number Field](https://base-ui.com/react/components/number-field)
 */
export function NumberFieldRoot(componentProps: NumberFieldRoot.Props): JSX.Element {
  const getElementProps = () =>
    omit(
      componentProps,
      'id',
      'min',
      'max',
      'smallStep',
      'step',
      'largeStep',
      'required',
      'disabled',
      'readOnly',
      'form',
      'name',
      'defaultValue',
      'value',
      'onValueChange',
      'onValueCommitted',
      'allowWheelScrub',
      'snapOnStep',
      'allowOutOfRange',
      'format',
      'locale',
      'render',
      'class',
      'inputRef',
      'style',
    );
  const smallStep = () => componentProps.smallStep ?? 0.1;
  const stepProp = () => componentProps.step ?? 1;
  const largeStep = () => componentProps.largeStep ?? 10;
  const required = () => componentProps.required ?? false;
  const disabledProp = () => componentProps.disabled ?? false;
  const readOnly = () => componentProps.readOnly ?? false;
  const allowWheelScrub = () => componentProps.allowWheelScrub ?? false;
  const snapOnStep = () => componentProps.snapOnStep ?? false;
  const allowOutOfRange = () => componentProps.allowOutOfRange ?? false;

  const fieldRootContext = useFieldRootContext();
  const { setDirty, validation } = fieldRootContext;
  const { clearErrors } = useFormContext();

  const disabled = () => (fieldRootContext.disabled ?? false) || disabledProp();
  const name = () => fieldRootContext.name ?? componentProps.name;
  const step = () => {
    const value = stepProp();
    return value === 'any' ? 1 : value;
  };

  const [isScrubbing, setIsScrubbing] = signal(false);

  const minWithDefault = () => componentProps.min ?? Number.MIN_SAFE_INTEGER;
  const maxWithDefault = () => componentProps.max ?? Number.MAX_SAFE_INTEGER;

  const inputRef = { current: null as HTMLInputElement | null };
  // Solid: the hidden input element, for the `value` attribute sync below.
  let hiddenInputElement: HTMLInputElement | null = null;
  const hiddenInputRef = useMergedRefs<HTMLInputElement>(
    untrack(() => componentProps.inputRef),
    validation.inputRef,
    (element: HTMLInputElement | null) => {
      hiddenInputElement = element;
    },
  );
  // Solid: React calls the ref with `null` on unmount, which clears `validation.inputRef`
  // (outside a Field, the module-level default every control shares). Solid never does.
  onCleanup(() => {
    (hiddenInputRef as ((instance: HTMLInputElement | null) => void) | null)?.(null);
  });

  const id = useLabelableId({
    get id() {
      return componentProps.id;
    },
  });

  const [value, setValueUnwrapped] = useControlled<number | null>({
    controlled: () => componentProps.value,
    default: untrack(() => componentProps.defaultValue ?? null),
    name: 'NumberField',
    state: 'value',
  });

  // Solid: `useValueAsRef` -> a ref synced when the value changes.
  const valueRef = { current: untrack(value) };
  createEffect(value, (nextValue) => {
    valueRef.current = nextValue;
  });

  // Solid: React DOM keeps a controlled input's `value` attribute (`defaultValue`) in sync with
  // its value; Solid only writes the property. The hidden number input has no `min` by default,
  // so its step base is the `value` attribute: without it a value like 54.5 reports
  // `stepMismatch` against the default `step={1}` and blocks form submission
  // (NumberFieldRoot.test.tsx "should not include formatting in the submitted value").
  createEffect(value, (nextValue) => {
    if (hiddenInputElement) {
      hiddenInputElement.defaultValue = nextValue == null ? '' : String(nextValue);
    }
  });

  // Solid: the filled state is a source FieldRoot reads (upstream: `setFilled` from an effect).
  onCleanup(fieldRootContext.registerFilledSource(() => value() !== null));

  // Solid: `useForcedRerendering` -> a version signal the input-value sync effect tracks.
  const [renderVersion, setRenderVersion] = signal(0);
  const forceRender = () => setRenderVersion((v) => v + 1);

  // Solid: `useValueAsRef(format)` -> reads the prop when accessed.
  const formatOptionsRef = {
    get current() {
      return untrack(() => componentProps.format);
    },
  };

  const hasPendingCommitRef = { current: false };

  const onValueCommitted = (
    nextValue: number | null,
    eventDetails: NumberFieldRoot.CommitEventDetails,
  ) => {
    hasPendingCommitRef.current = false;
    componentProps.onValueCommitted?.(nextValue, eventDetails);
  };

  const allowInputSyncRef = { current: true as boolean | null };
  // The number the unsaved typed text parsed to when it was typed. Parsing the text again later
  // could read it differently, since `locale` and `format` may have changed since.
  const draftValueRef = { current: null as number | null };

  // During SSR, the value is formatted on the server, whose locale may differ from the client's
  // locale. This causes a hydration mismatch, which we manually suppress. This is preferable to
  // rendering an empty input field and then updating it with the formatted value, as the user
  // can still see the value prior to hydration, even if it's not formatted correctly.
  const [inputValue, setInputValue] = signal(
    untrack(() => formatNumber(value(), componentProps.locale, componentProps.format)),
  );

  // Solid: upstream relays this through a layout effect on `minWithDefault`; it is derived here.
  // iOS numeric software keyboard doesn't have a minus key, so we need to use the default
  // keyboard to let the user input a negative number. It doesn't have a decimal key for
  // "numeric" input mode either, but "decimal" is better than the "text" input if possible
  // to use.
  const inputMode = (): InputMode => {
    if (!platform.os.ios) {
      return 'numeric';
    }
    return minWithDefault() >= 0 ? 'decimal' : 'text';
  };

  const allowNegative = () => minWithDefault() < 0 || allowOutOfRange();

  const getStepAmount = (event?: EventWithOptionalKeyState) => {
    if (event?.altKey) {
      return smallStep();
    }
    if (event?.shiftKey) {
      return largeStep();
    }
    return step();
  };

  // Solid: handlers can run inside effect apply phases (e.g. the wheel listener is registered by
  // one), so the reactive reads are untracked.
  const setValue = (
    unvalidatedValue: number | null,
    details: NumberFieldRoot.ChangeEventDetails,
    signedStep?: number,
    steps?: number,
  ): ValueChangeResult =>
    untrack(() => {
      const eventWithOptionalKeyState = details.event as EventWithOptionalKeyState;
      const currentValue = value();
      const locale = componentProps.locale;
      const format = componentProps.format;

      // Direct text entry (typing, pasting, clearing, autofill) behaves natively; step-based
      // interactions (keyboard arrows, buttons, wheel, scrub) do not. All direct-entry reasons
      // (`input-change`, `input-clear`, `input-blur`, `input-paste`) share the `input-` prefix.
      const isInputReason = details.reason.startsWith('input-') || details.reason === REASONS.none;

      // Only allow out-of-range values for direct text entry. Step-based interactions still clamp.
      const shouldClampValue = !allowOutOfRange() || !isInputReason;

      const validatedValue = toValidatedNumber(
        unvalidatedValue,
        signedStep,
        minWithDefault(),
        maxWithDefault(),
        snapOnStep() ? (componentProps.min ?? 0) : undefined,
        formatOptionsRef.current,
        eventWithOptionalKeyState?.altKey ?? false,
        shouldClampValue,
        steps,
      );

      // Notify about a change even when the numeric value is unchanged for input reasons: the
      // typed text may clamp/snap to the current value, or differ while validation normalizes
      // it back to the existing value.
      const shouldFireChange =
        validatedValue !== currentValue ||
        (isInputReason &&
          (unvalidatedValue !== currentValue || allowInputSyncRef.current === false));

      if (shouldFireChange) {
        componentProps.onValueChange?.(validatedValue, details);

        if (details.isCanceled) {
          // Report a vetoed change as not applied, so callers don't commit a value never stored.
          return { value: valueRef.current, changed: false, canceled: true };
        }

        setValueUnwrapped(validatedValue);
        setDirty(validatedValue !== fieldRootContext.validityData.initialValue);
        hasPendingCommitRef.current = true;
      }

      // Keep the visible input in sync immediately when programmatic changes occur
      // (increment/decrement, wheel, etc). During direct typing we don't want
      // to overwrite the user-provided text until blur, so we gate on
      // `allowInputSyncRef`.
      if (allowInputSyncRef.current) {
        setInputValue(formatNumber(validatedValue, locale, format));
      }

      // Formatting can change even if the numeric value hasn't, so ensure a re-render when needed.
      forceRender();

      return { value: validatedValue, changed: shouldFireChange };
    });

  const incrementValue = ({
    direction,
    event,
    reason,
    steps = 1,
  }: IncrementValueParameters): ValueChangeResult => {
    // Every step starts from the visible text when it holds unsaved edits, then the stepped
    // value replaces that text. Parsing the synced display instead would lose precision that
    // formatting rounded away, so synced text steps from the stored value.
    const draftValue = allowInputSyncRef.current ? null : draftValueRef.current;
    allowInputSyncRef.current = true;
    const prevValue = draftValue ?? valueRef.current;
    const nativeEvent = event as ReasonToEvent<IncrementValueParameters['reason']> | undefined;

    if (typeof prevValue !== 'number') {
      // Seed an empty field with 0; `setValue` clamps it to the in-range value nearest 0
      // (e.g. `max` for a negative range). No `direction`: the seed isn't a step, so it must
      // not be directionally snapped.
      return setValue(0, createChangeEventDetails(reason, nativeEvent));
    }

    return setValue(
      prevValue,
      createChangeEventDetails(reason, nativeEvent, undefined, { direction }),
      getStepAmount(event as EventWithOptionalKeyState) * direction,
      steps,
    );
  };

  // We need to update the input value when the external `value` prop changes. This ends up acting
  // as a single source of truth to update the input value, bypassing the need to manually set it in
  // each event handler.
  // Solid: upstream runs this after every render; here it runs when the value, the formatting or
  // the forced-render version changes. The text is formatted in the compute phase, so reads of the
  // `format` options (which may be a store) are tracked.
  createEffect(
    () => {
      renderVersion();
      return formatNumber(value(), componentProps.locale, componentProps.format);
    },
    function syncFormattedInputValueOnValueChange(nextInputValue) {
      // This ensures the value is only updated on blur rather than every keystroke, but still
      // allows the input value to be updated when the value is changed externally.
      if (!allowInputSyncRef.current) {
        return;
      }

      if (nextInputValue !== untrack(inputValue)) {
        setInputValue(nextInputValue);
      }
    },
  );

  // Programmatic focus leaves the caret at the start (Chrome/Firefox) or selects the whole value
  // (Safari). Store the caret at the end before focusing: every engine restores the stored
  // selection on `focus()`, and a selection the consumer sets in `onFocus` still wins. Keyboard
  // and pointer focus keep the browser's native selection behavior.
  const focusInput = () => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    const length = input.value.length;
    input.setSelectionRange(length, length);
    input.focus();
  };

  // Attach a native (non-passive) `wheel` listener to the input to prevent page scrolling.
  createEffect(
    () => [disabled(), readOnly(), allowWheelScrub()] as const,
    function registerElementWheelListener([isDisabled, isReadOnly, isWheelScrubAllowed]) {
      const element = inputRef.current;
      if (isDisabled || isReadOnly || !isWheelScrubAllowed || !element) {
        return undefined;
      }

      function handleWheel(event: WheelEvent) {
        if (
          // Allow pinch-zooming.
          event.ctrlKey ||
          activeElement(ownerDocument(inputRef.current)) !== inputRef.current
        ) {
          return;
        }

        // Some browsers deliver shift + wheel on the horizontal axis, so there the horizontal
        // delta is the intended vertical one. Touchpads emit sub-pixel noise on the cross axis,
        // so compare the axes rather than requiring an exact zero.
        const isHorizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
        const delta = event.shiftKey && isHorizontal ? event.deltaX : event.deltaY;

        // Ignore horizontal gestures so the page can scroll instead of scrubbing. Shift is exempt:
        // its gesture is horizontal wherever the browser swaps the axis.
        if (delta === 0 || (!event.shiftKey && isHorizontal)) {
          return;
        }

        // Prevent the default behavior to avoid scrolling the page.
        event.preventDefault();

        // Each wheel turn is a discrete, final change, so commit it immediately like keyboard
        // steps (gated on an actual change so boundary no-ops don't commit).
        const result = incrementValue({
          direction: delta > 0 ? -1 : 1,
          event,
          reason: REASONS.wheel,
        });
        if (result.changed) {
          onValueCommitted(result.value, createGenericEventDetails(REASONS.wheel, event));
        }
      }

      return addEventListener(element, 'wheel', handleWheel);
    },
  );

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: NumberFieldRootState = {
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
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return readOnly();
    },
    get required() {
      return required();
    },
    get value() {
      return value();
    },
    get inputValue() {
      return inputValue();
    },
    get scrubbing() {
      return isScrubbing();
    },
  };

  const contextValue: NumberFieldRootContext = {
    inputRef,
    focusInput,
    get minWithDefault() {
      return minWithDefault();
    },
    get maxWithDefault() {
      return maxWithDefault();
    },
    get id() {
      return id();
    },
    get form() {
      return componentProps.form;
    },
    setValue,
    incrementValue,
    getStepAmount,
    allowInputSyncRef,
    draftValueRef,
    formatOptionsRef,
    valueRef,
    hasPendingCommitRef,
    get name() {
      return name();
    },
    get nameProp() {
      return componentProps.name;
    },
    get inputMode() {
      return inputMode();
    },
    get allowNegative() {
      return allowNegative();
    },
    get min() {
      return componentProps.min;
    },
    get max() {
      return componentProps.max;
    },
    setInputValue,
    get locale() {
      return componentProps.locale;
    },
    setIsScrubbing,
    state,
    onValueCommitted,
  };

  // Solid: `getValidationProps` returns live props, so it is called once. The hidden input binds
  // its own props and handlers directly and reads only the validation attributes from it.
  const hiddenInputValidationProps = validation.getValidationProps(disabled);

  const handleHiddenInput = (event: InputEvent & { currentTarget: HTMLInputElement }) => {
    // Workaround for https://github.com/react/react/issues/9023
    if (event.defaultPrevented || disabled() || readOnly()) {
      return;
    }

    // Handle browser autofill.
    const nextValue = event.currentTarget.valueAsNumber;
    const parsedValue = Number.isNaN(nextValue) ? null : nextValue;

    // `setValue` updates the dirty flag from the stored (clamped) value, so validate with
    // that same value rather than the raw autofilled one. A canceled change validates the
    // value the field kept.
    const result = setValue(parsedValue, createChangeEventDetails(REASONS.none, event));
    clearErrors(name());
    validation.change(result.value ?? parsedValue);
  };

  // Solid-only: without a `render` prop, the element is rendered with each attribute bound
  // directly and the user's other props spread separately (see `utils/directProps.ts`).
  const otherKeys = getOtherPropKeys(componentProps, ROOT_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  // Solid: called from the provider's children, so the element's children resolve the context.
  const renderElement = () =>
    untrack(() => {
      if (!fastPath) {
        return useRenderElement('div', componentProps, {
          state,
          props: getElementProps(),
          stateAttributesMapping,
        });
      }

      const ref = useMergedRefs<HTMLDivElement>(
        untrack(() => componentProps.ref) as any,
        undefined,
      );
      const element = (
        <div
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
        >
          {componentProps.children}
        </div>
      ) as HTMLDivElement;
      spreadOtherProps(element, componentProps, otherKeys!, ROOT_DIRECT_PROPS);
      return element;
    });

  return (
    <NumberFieldRootContext value={contextValue}>
      {renderElement()}
      <input
        ref={hiddenInputRef ?? undefined}
        type="number"
        form={componentProps.form}
        name={name()}
        value={value() ?? ''}
        min={componentProps.min}
        max={componentProps.max}
        // stepMismatch validation is broken unless an explicit `min` is added.
        // See https://github.com/react/react/issues/12334.
        step={stepProp()}
        disabled={disabled()}
        readonly={readOnly()}
        required={required()}
        aria-hidden="true"
        tabindex={-1}
        style={name() ? visuallyHiddenInputCss : visuallyHiddenInputPinnedCss}
        aria-describedby={hiddenInputValidationProps['aria-describedby']}
        aria-invalid={ariaValue(hiddenInputValidationProps['aria-invalid'])}
        onInvalid={handleHiddenInputInvalid}
        onFocus={focusInput}
        onInput={handleHiddenInput}
      />
    </NumberFieldRootContext>
  );
}

const ROOT_DIRECT_PROPS = createDirectProps(
  // The props the root reads itself.
  [
    'id',
    'min',
    'max',
    'smallStep',
    'step',
    'largeStep',
    'required',
    'disabled',
    'readOnly',
    'form',
    'name',
    'defaultValue',
    'value',
    'onValueChange',
    'onValueCommitted',
    'allowWheelScrub',
    'snapOnStep',
    'allowOutOfRange',
    'format',
    'locale',
    'render',
    'class',
    'inputRef',
    'style',
    'ref',
    'children',
  ],
  // The state attributes the root binds itself.
  [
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

export interface NumberFieldRootProps extends Omit<
  BaseUIComponentProps<'div', NumberFieldRootState>,
  'onChange'
> {
  /**
   * The id of the input element.
   */
  id?: string | undefined;
  /**
   * The minimum value of the input element.
   */
  min?: number | undefined;
  /**
   * The maximum value of the input element.
   */
  max?: number | undefined;
  /**
   * When true, direct text entry may be outside the `min`/`max` range without clamping,
   * so native range underflow/overflow validation can occur.
   * Step-based interactions (keyboard arrows, buttons, wheel, scrub) still clamp.
   * @default false
   */
  allowOutOfRange?: boolean | undefined;
  /**
   * The small step value of the input element when incrementing while the alt key is held.
   * Snaps to multiples of this value when `snapOnStep` is enabled.
   * @default 0.1
   */
  smallStep?: number | undefined;
  /**
   * Amount to increment and decrement with the buttons and arrow keys, or to scrub with pointer movement in the scrub area.
   * To always enable step validation on form submission, specify the `min` prop explicitly in conjunction with this prop.
   * Specify `step="any"` to always disable step validation; interactive stepping then uses a base amount of `1`, while the alt and shift keys still step by `smallStep` and `largeStep`.
   * @default 1
   */
  step?: number | 'any' | undefined;
  /**
   * The large step value of the input element when incrementing while the shift key is held.
   * Snaps to multiples of this value when `snapOnStep` is enabled.
   * @default 10
   */
  largeStep?: number | undefined;
  /**
   * Whether the user must enter a value before submitting a form.
   * @default false
   */
  required?: boolean | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether the user should be unable to change the field value.
   * @default false
   */
  readOnly?: boolean | undefined;
  /**
   * Identifies the field when a form is submitted.
   */
  name?: string | undefined;
  /**
   * Identifies the form that owns the hidden input.
   * Useful when the number field is rendered outside the form.
   */
  form?: string | undefined;
  /**
   * The raw numeric value of the field.
   */
  value?: number | null | undefined;
  /**
   * The uncontrolled value of the field when it's initially rendered.
   *
   * To render a controlled number field, use the `value` prop instead.
   */
  defaultValue?: number | undefined;
  /**
   * Whether to allow the user to scrub the input value with the mouse wheel while focused and
   * hovering over the input.
   * @default false
   */
  allowWheelScrub?: boolean | undefined;
  /**
   * Whether the value should snap to the nearest step when incrementing or decrementing.
   * @default false
   */
  snapOnStep?: boolean | undefined;
  /**
   * Options to format the input value.
   */
  format?: Intl.NumberFormatOptions | undefined;
  /**
   * Callback fired when the number value changes.
   *
   * The `eventDetails.reason` indicates what triggered the change:
   * - `'input-change'` for parseable typing or programmatic text updates
   * - `'input-clear'` when the field becomes empty
   * - `'input-blur'` when formatting (and clamping, if enabled) occurs on blur
   * - `'input-paste'` for paste interactions
   * - `'keyboard'` for arrow-key/Home/End stepping (typing digits uses `'input-change'`/`'input-clear'`)
   * - `'increment-press'` / `'decrement-press'` for button presses on the increment and decrement controls
   * - `'wheel'` for wheel-based scrubbing
   * - `'scrub'` for scrub area drags
   */
  onValueChange?:
    | ((value: number | null, eventDetails: NumberFieldRoot.ChangeEventDetails) => void)
    | undefined;
  /**
   * Callback function that is fired when the value is committed.
   * It runs later than `onValueChange`, when:
   * - The input is blurred after typing a value.
   * - The pointer is released after scrubbing or pressing the increment/decrement buttons.
   *
   * It runs simultaneously with `onValueChange` when interacting with the keyboard or the
   * mouse wheel.
   *
   * **Warning**: This is a generic event not a change event.
   */
  onValueCommitted?:
    | ((value: number | null, eventDetails: NumberFieldRoot.CommitEventDetails) => void)
    | undefined;
  /**
   * The locale of the input element.
   * Defaults to the user's runtime locale.
   */
  locale?: Intl.LocalesArgument | undefined;
  /**
   * A ref to access the hidden input element.
   */
  inputRef?: ((instance: HTMLInputElement) => void) | { current: HTMLInputElement | null } | undefined;
}

export interface NumberFieldRootState extends FieldRootState {
  /**
   * The raw numeric value of the field.
   */
  value: number | null;
  /**
   * The formatted string value presented in the input element.
   */
  inputValue: string;
  /**
   * Whether the user must enter a value before submitting a form.
   */
  required: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the user should be unable to change the field value.
   */
  readOnly: boolean;
  /**
   * Whether the user is currently scrubbing the field.
   */
  scrubbing: boolean;
}

export type NumberFieldRootChangeEventReason =
  | typeof REASONS.inputChange
  | typeof REASONS.inputClear
  | typeof REASONS.inputBlur
  | typeof REASONS.inputPaste
  | typeof REASONS.keyboard
  | typeof REASONS.incrementPress
  | typeof REASONS.decrementPress
  | typeof REASONS.wheel
  | typeof REASONS.scrub
  | typeof REASONS.none;
export type NumberFieldRootChangeEventDetails = BaseUIChangeEventDetails<
  NumberFieldRootChangeEventReason,
  ChangeEventCustomProperties
>;

// `none` is kept for consistency with other components even though the number field never
// commits with it.
export type NumberFieldRootCommitEventReason =
  | typeof REASONS.inputBlur
  | typeof REASONS.inputClear
  | typeof REASONS.keyboard
  | typeof REASONS.incrementPress
  | typeof REASONS.decrementPress
  | typeof REASONS.wheel
  | typeof REASONS.scrub
  | typeof REASONS.none;
export type NumberFieldRootCommitEventDetails =
  BaseUIGenericEventDetails<NumberFieldRoot.CommitEventReason>;

export namespace NumberFieldRoot {
  export type State = NumberFieldRootState;
  export type Props = NumberFieldRootProps;
  export type ChangeEventReason = NumberFieldRootChangeEventReason;
  export type ChangeEventDetails = NumberFieldRootChangeEventDetails;
  export type CommitEventReason = NumberFieldRootCommitEventReason;
  export type CommitEventDetails = NumberFieldRootCommitEventDetails;
}
