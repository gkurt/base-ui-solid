import { signal } from '../base-utils/signal';
import { createEffect, onCleanup, untrack, type Accessor } from 'solid-js';
import {
  clamp,
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  createStrictContext,
  renderElement,
  REASONS,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
} from '../_prototype';
import { fieldValidityMapping, useFieldControl, type FieldRootState } from '../field/context';
import { fieldControlProps } from '../field';
import { roundValueToStep } from '../slider';

export interface NumberFieldRootState extends FieldRootState {
  value: number | null;
  inputValue: string;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
  scrubbing: boolean;
}

const nf = {
  value: () => null,
  inputValue: () => null,
  ...fieldValidityMapping,
};

interface NumberFieldContextValue {
  state: NumberFieldRootState;
  value: Accessor<number | null>;
  inputValue: Accessor<string>;
  setInputValue(v: string): void;
  setValue(v: number | null, event: Event | undefined, reason: string): void;
  increment(amount: number, event: Event | undefined, reason: string): void;
  commit(event: Event | undefined): void;
  format(v: number | null): string;
  parse(text: string): number | null;
  step(event?: { shiftKey?: boolean; altKey?: boolean }): number;
  canIncrement: Accessor<boolean>;
  canDecrement: Accessor<boolean>;
  setScrubbing(v: boolean): void;
  inputId: Accessor<string>;
  inputEl: { current?: HTMLInputElement };
  name: Accessor<string | undefined>;
  min: Accessor<number | undefined>;
  max: Accessor<number | undefined>;
}
const [Provider, useNumberField] = createStrictContext<NumberFieldContextValue>('NumberField.Root');

export interface NumberFieldRootProps extends Omit<BaseUIComponentProps<'div', NumberFieldRootState>, 'onChange'> {
  value?: number | null;
  defaultValue?: number | null;
  onValueChange?: (value: number | null, details: BaseUIChangeEventDetails) => void;
  onValueCommitted?: (value: number | null, details: BaseUIChangeEventDetails) => void;
  min?: number;
  max?: number;
  step?: number;
  smallStep?: number;
  largeStep?: number;
  format?: Intl.NumberFormatOptions;
  locale?: Intl.LocalesArgument;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  /** Snap incremented values to multiples of `step` (relative to `min`). */
  snapOnStep?: boolean;
}

function getSeparators(locale: Intl.LocalesArgument) {
  const parts = new Intl.NumberFormat(locale as string | undefined).formatToParts(12345.6);
  return {
    group: parts.find((p) => p.type === 'group')?.value ?? ',',
    decimal: parts.find((p) => p.type === 'decimal')?.value ?? '.',
  };
}

/** Groups all parts of the number field and manages its state. Renders a `<div>`. */
function NumberFieldRoot(props: NumberFieldRootProps) {
  const field = useFieldControl();
  const [value, setOwnValue] = createControllableSignal<number | null>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? null,
  });
  const [scrubbing, setScrubbing] = signal(false);
  const disabled = () => !!props.disabled || !!field?.disabled();
  const inputId = () => field?.controlId() ?? fallbackId;
  const fallbackId = createBaseUIId('number-field-input');

  const formatter = () => new Intl.NumberFormat(props.locale as string | undefined, props.format);
  const format = (v: number | null) => (v == null ? '' : formatter().format(v));
  // Seed only; the effect below keeps the text in sync with the value.
  const [inputValue, setInputValue] = signal(untrack(() => format(value())));

  // Reflect external value changes in the text unless the user is mid-edit.
  createEffect(
    () => format(value()),
    (text) => {
      if (document.activeElement !== ctx.inputEl.current) setInputValue(text);
    },
  );

  const parse = (text: string): number | null => {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    const { group, decimal } = getSeparators(props.locale);
    let normalized = trimmed.split(group).join('').replace(decimal, '.').replace(/[^\d.\-+eE]/g, '');
    if (normalized === '' || normalized === '-' || normalized === '.') return NaN;
    let n = Number(normalized);
    if (props.format?.style === 'percent' && trimmed.includes('%')) n /= 100;
    return n;
  };

  // Last value written this tick: Solid 2.0 writes are visible after a flush, so handlers that
  // set and then step/commit in the same event must not re-read the signal.
  let pending: { v: number | null } | undefined;
  const current = () => (pending ? pending.v : value());

  const setValue = (next: number | null, event: Event | undefined, reason: string) => {
    if (next != null) {
      if (Number.isNaN(next)) return;
      next = clamp(next, props.min ?? -Infinity, props.max ?? Infinity);
    }
    if (next === current()) return;
    const details = createChangeEventDetails(reason, event);
    props.onValueChange?.(next, details);
    if (details.isCanceled) return;
    setOwnValue(next);
    pending = { v: next };
    queueMicrotask(() => (pending = undefined));
    field?.markDirty(next);
  };

  const ctx: NumberFieldContextValue = {
    state: undefined as any,
    value,
    inputValue,
    setInputValue,
    setValue,
    increment(amount, event, reason) {
      if (disabled() || props.readOnly) return;
      const cur = current();
      const base = cur ?? (amount > 0 ? props.min ?? 0 : props.max ?? 0);
      let next = cur == null ? base : base + amount;
      if (props.snapOnStep) next = roundValueToStep(next, Math.abs(amount), props.min ?? 0);
      // Avoid floating point noise like 0.30000000000000004.
      next = Number(next.toFixed(12));
      setValue(next, event, reason);
      setInputValue(format(clamp(next, props.min ?? -Infinity, props.max ?? Infinity)));
    },
    commit(event) {
      setInputValue(format(current()));
      props.onValueCommitted?.(current(), createChangeEventDetails(REASONS.none, event));
    },
    format,
    parse,
    step(e) {
      if (e?.altKey) return props.smallStep ?? 0.1;
      if (e?.shiftKey) return props.largeStep ?? 10;
      return props.step ?? 1;
    },
    canIncrement: () => !disabled() && !props.readOnly && (props.max == null || (value() ?? -Infinity) < props.max),
    canDecrement: () => !disabled() && !props.readOnly && (props.min == null || (value() ?? Infinity) > props.min),
    setScrubbing,
    inputId,
    inputEl: {},
    name: () => props.name ?? field?.name(),
    min: () => props.min,
    max: () => props.max,
  };

  const state: NumberFieldRootState = {
    get value() {
      return value();
    },
    get inputValue() {
      return inputValue();
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return !!props.readOnly;
    },
    get required() {
      return !!props.required;
    },
    get scrubbing() {
      return scrubbing();
    },
    get touched() {
      return !!field?.state.touched;
    },
    get dirty() {
      return !!field?.state.dirty;
    },
    get valid() {
      return field?.state.valid ?? null;
    },
    get filled() {
      return value() != null;
    },
    get focused() {
      return !!field?.state.focused;
    },
  };
  ctx.state = state;

  return (
    <Provider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: nf,
        omit: [
          'value', 'defaultValue', 'onValueChange', 'onValueCommitted', 'min', 'max', 'step', 'smallStep',
          'largeStep', 'format', 'locale', 'disabled', 'readOnly', 'required', 'name', 'snapOnStep',
        ],
      })}
    </Provider>
  );
}

type PartProps<T extends 'div' | 'input' | 'button' | 'span'> = BaseUIComponentProps<T, NumberFieldRootState>;

/** Groups the input with the increment and decrement buttons. Renders a `<div>`. */
function NumberFieldGroup(props: PartProps<'div'>) {
  const ctx = useNumberField();
  return renderElement({ tag: 'div', props, state: ctx.state, stateAttributesMapping: nf, internal: { role: 'group' } });
}

/** The native input control. Renders an `<input>`. */
function NumberFieldInput(props: PartProps<'input'>) {
  const ctx = useNumberField();
  const field = useFieldControl();
  return renderElement({
    tag: 'input',
    props,
    state: ctx.state,
    stateAttributesMapping: nf,
    ref: (el: HTMLInputElement) => {
      ctx.inputEl.current = el;
      field?.registerControl(el, () => ctx.value());
    },
    internal: [
      fieldControlProps(field),
      {
        type: 'text',
        inputmode: 'decimal',
        autocomplete: 'off',
        autocorrect: 'off',
        spellcheck: false,
        'aria-roledescription': 'Number field',
        get id() {
          return ctx.inputId();
        },
        get name() {
          return ctx.name();
        },
        get value() {
          return ctx.inputValue();
        },
        get disabled() {
          return ctx.state.disabled || undefined;
        },
        get readOnly() {
          return ctx.state.readOnly || undefined;
        },
        get required() {
          return ctx.state.required || undefined;
        },
        get 'aria-labelledby'() {
          return field?.labelId();
        },
        onInput(event: InputEvent) {
          const text = (event.currentTarget as HTMLInputElement).value;
          ctx.setInputValue(text);
          const parsed = ctx.parse(text);
          if (parsed === null || !Number.isNaN(parsed)) ctx.setValue(parsed, event, REASONS.inputChange);
        },
        onKeyDown(event: KeyboardEvent) {
          if (ctx.state.readOnly || ctx.state.disabled) return;
          const amount = ctx.step(event);
          switch (event.key) {
            case 'ArrowUp':
              event.preventDefault();
              ctx.increment(amount, event, REASONS.keyboard);
              break;
            case 'ArrowDown':
              event.preventDefault();
              ctx.increment(-amount, event, REASONS.keyboard);
              break;
            case 'PageUp':
              event.preventDefault();
              ctx.increment(ctx.step({ shiftKey: true }), event, REASONS.keyboard);
              break;
            case 'PageDown':
              event.preventDefault();
              ctx.increment(-ctx.step({ shiftKey: true }), event, REASONS.keyboard);
              break;
            case 'Home':
              if (ctx.min() != null) {
                event.preventDefault();
                ctx.setValue(ctx.min()!, event, REASONS.keyboard);
                ctx.setInputValue(ctx.format(ctx.min()!));
              }
              break;
            case 'End':
              if (ctx.max() != null) {
                event.preventDefault();
                ctx.setValue(ctx.max()!, event, REASONS.keyboard);
                ctx.setInputValue(ctx.format(ctx.max()!));
              }
              break;
            case 'Enter':
              ctx.commit(event);
              break;
          }
        },
        onFocus: () => field?.setFocused(true),
        onBlur(event: FocusEvent) {
          field?.setFocused(false);
          field?.markTouched();
          ctx.commit(event);
        },
      },
    ],
  });
}

/** Press-and-hold stepping shared by Increment/Decrement. */
function stepButton(ctx: NumberFieldContextValue, direction: 1 | -1, enabled: Accessor<boolean>) {
  let delay: ReturnType<typeof setTimeout> | undefined;
  let repeat: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    clearTimeout(delay);
    clearInterval(repeat);
    delay = repeat = undefined;
  };
  onCleanup(stop);
  const reason = direction > 0 ? REASONS.increment : REASONS.decrement;
  return {
    get disabled() {
      return !enabled() || undefined;
    },
    tabindex: -1,
    get 'aria-controls'() {
      return ctx.inputId();
    },
    onPointerDown(event: PointerEvent) {
      if (event.button !== 0 || !enabled()) return;
      event.preventDefault();
      ctx.inputEl.current?.focus({ preventScroll: true });
      ctx.increment(direction * ctx.step(event), event, reason);
      stop();
      delay = setTimeout(() => {
        repeat = setInterval(() => {
          if (!enabled()) return stop();
          ctx.increment(direction * ctx.step(event), event, reason);
        }, 60);
      }, 400);
      const up = () => {
        stop();
        ctx.commit(event);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    },
    onClick(event: MouseEvent) {
      // Keyboard / assistive-tech activation (pointer presses are handled in pointerdown).
      if (event.detail === 0 && enabled()) {
        ctx.increment(direction * ctx.step(event), event, reason);
        ctx.commit(event);
      }
    },
  };
}

/** A stepper button that increases the value. Renders a `<button>`. */
function NumberFieldIncrement(props: PartProps<'button'>) {
  const ctx = useNumberField();
  return renderElement({
    tag: 'button',
    props,
    state: ctx.state,
    stateAttributesMapping: nf,
    internal: [{ 'aria-label': 'Increase' }, stepButton(ctx, 1, ctx.canIncrement)],
  });
}

/** A stepper button that decreases the value. Renders a `<button>`. */
function NumberFieldDecrement(props: PartProps<'button'>) {
  const ctx = useNumberField();
  return renderElement({
    tag: 'button',
    props,
    state: ctx.state,
    stateAttributesMapping: nf,
    internal: [{ 'aria-label': 'Decrease' }, stepButton(ctx, -1, ctx.canDecrement)],
  });
}

export interface NumberFieldScrubAreaProps extends PartProps<'span'> {
  direction?: 'horizontal' | 'vertical';
  /** Pixels of pointer movement per step (default 2). */
  pixelSensitivity?: number;
}

/** An interactive area where the user can drag to change the value. Renders a `<span>`. */
function NumberFieldScrubArea(props: NumberFieldScrubAreaProps) {
  const ctx = useNumberField();
  let accumulated = 0;
  let el!: HTMLElement;
  const onMove = (event: PointerEvent) => {
    const delta = (props.direction ?? 'horizontal') === 'vertical' ? -event.movementY : event.movementX;
    accumulated += delta;
    const sensitivity = props.pixelSensitivity ?? 2;
    const steps = Math.trunc(accumulated / sensitivity);
    if (steps !== 0) {
      accumulated -= steps * sensitivity;
      ctx.increment(steps * ctx.step(event), event, REASONS.drag);
    }
  };
  const onUp = (event: PointerEvent) => {
    ctx.setScrubbing(false);
    document.exitPointerLock?.();
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    ctx.commit(event);
  };
  onCleanup(() => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  });
  return renderElement({
    tag: 'span',
    props,
    state: ctx.state,
    stateAttributesMapping: nf,
    omit: ['direction', 'pixelSensitivity'],
    ref: (e) => (el = e),
    internal: {
      role: 'presentation',
      style: { 'touch-action': 'none', 'user-select': 'none', cursor: 'ew-resize' },
      onPointerDown(event: PointerEvent) {
        if (event.button !== 0 || ctx.state.disabled || ctx.state.readOnly) return;
        event.preventDefault();
        accumulated = 0;
        ctx.setScrubbing(true);
        ctx.inputEl.current?.focus({ preventScroll: true });
        if (event.pointerType === 'mouse') el.requestPointerLock?.()?.catch?.(() => {});
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      },
    },
  });
}

export const NumberField = {
  Root: NumberFieldRoot,
  Group: NumberFieldGroup,
  Input: NumberFieldInput,
  Increment: NumberFieldIncrement,
  Decrement: NumberFieldDecrement,
  ScrubArea: NumberFieldScrubArea,
};
