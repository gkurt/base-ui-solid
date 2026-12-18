import { signal } from '../utils/signal';
import { onCleanup, Show, type Accessor, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  clamp,
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  createStrictContext,
  renderElement,
  REASONS,
  useDirection,
  visuallyHidden,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Orientation,
} from '../utils';
import { fieldValidityMapping, useFieldControl, type FieldRootState } from '../field/context';

export interface SliderRootState extends FieldRootState {
  activeThumbIndex: number;
  disabled: boolean;
  dragging: boolean;
  max: number;
  min: number;
  minStepsBetweenValues: number;
  orientation: Orientation;
  step: number;
  values: readonly number[];
}

const nullMapping = () => null;
const sliderMapping = {
  activeThumbIndex: nullMapping,
  max: nullMapping,
  min: nullMapping,
  minStepsBetweenValues: nullMapping,
  step: nullMapping,
  values: nullMapping,
  ...fieldValidityMapping,
};

type SliderValue = number | readonly number[];

interface SliderContextValue {
  state: SliderRootState;
  values: Accessor<readonly number[]>;
  percent(value: number): number;
  setThumbValue(index: number, value: number, event: Event, reason: string): void;
  commit(event: Event): void;
  setActive(i: number): void;
  setDragging(d: boolean): void;
  valueFromPointer(event: PointerEvent, el: HTMLElement): number;
  closestThumb(value: number): number;
  format(value: number): string;
  registerThumb(): number;
  labelId: Accessor<string | undefined>;
  setLabelId(id: string | undefined): void;
  name: Accessor<string | undefined>;
  largeStep: Accessor<number>;
  rtl: Accessor<boolean>;
  thumbEls: HTMLElement[];
}
const [SliderProvider, useSlider] = createStrictContext<SliderContextValue>('Slider.Root');

const decimals = (n: number) => {
  const s = String(n);
  const i = s.indexOf('.');
  return i === -1 ? 0 : s.length - i - 1;
};

export function roundValueToStep(value: number, step: number, min: number) {
  const n = Math.round((value - min) / step) * step + min;
  return Number(n.toFixed(decimals(step)));
}

export interface SliderRootProps<Value extends SliderValue = SliderValue>
  extends Omit<BaseUIComponentProps<'div', SliderRootState>, 'onChange'> {
  value?: Value;
  defaultValue?: Value;
  onValueChange?: (value: Value, details: BaseUIChangeEventDetails) => void;
  /** Fires when the user finishes an interaction (pointer up or key press). */
  onValueCommitted?: (value: Value, details: BaseUIChangeEventDetails) => void;
  min?: number;
  max?: number;
  step?: number;
  largeStep?: number;
  minStepsBetweenValues?: number;
  orientation?: Orientation;
  disabled?: boolean;
  name?: string;
  form?: string;
  format?: Intl.NumberFormatOptions;
  locale?: Intl.LocalesArgument;
}

/** Groups all parts of the slider. Renders a `<div>`. */
function SliderRoot<Value extends SliderValue>(props: SliderRootProps<Value>) {
  const field = useFieldControl();
  const direction = useDirection();
  const min = () => props.min ?? 0;
  const max = () => props.max ?? 100;
  const step = () => props.step ?? 1;
  const [raw, setRaw] = createControllableSignal<SliderValue>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? min(),
  });
  const isRange = () => Array.isArray(raw());
  const values = () => {
    const r = raw();
    return Array.isArray(r) ? (r as readonly number[]) : [r as number];
  };
  const [active, setActive] = signal(-1);
  const [dragging, setDragging] = signal(false);
  const [labelId, setLabelId] = signal<string>();
  const disabled = () => !!props.disabled || !!field?.disabled();
  const orientation = () => props.orientation ?? 'horizontal';
  let thumbCount = 0;
  const thumbEls: HTMLElement[] = [];

  const output = (vals: readonly number[]) => (isRange() ? [...vals] : vals[0]) as Value;

  const formatter = () => new Intl.NumberFormat(props.locale as string | undefined, props.format);

  // Last values written by setThumbValue. Solid 2.0 writes land on the next flush, so a commit
  // in the same event handler must not re-read the `values` signal.
  let pendingValues: readonly number[] | undefined;

  const ctx: SliderContextValue = {
    state: undefined as any,
    values,
    percent: (v) => ((v - min()) / (max() - min())) * 100,
    setThumbValue(index, value, event, reason) {
      const vals = [...(pendingValues ?? values())];
      const gap = (props.minStepsBetweenValues ?? 0) * step();
      const lo = index > 0 ? vals[index - 1] + gap : min();
      const hi = index < vals.length - 1 ? vals[index + 1] - gap : max();
      const next = clamp(roundValueToStep(value, step(), min()), lo, hi);
      if (next === vals[index]) return;
      vals[index] = next;
      const details = createChangeEventDetails(reason, event);
      props.onValueChange?.(output(vals), details);
      if (details.isCanceled) return;
      setRaw(output(vals) as SliderValue);
      pendingValues = vals;
      queueMicrotask(() => (pendingValues = undefined));
      field?.markDirty(output(vals));
    },
    commit(event) {
      props.onValueCommitted?.(output(pendingValues ?? values()), createChangeEventDetails(REASONS.none, event));
    },
    setActive,
    setDragging,
    valueFromPointer(event, el) {
      const rect = el.getBoundingClientRect();
      let ratio: number;
      if (orientation() === 'vertical') ratio = rect.height ? (rect.bottom - event.clientY) / rect.height : 0;
      else {
        ratio = rect.width ? (event.clientX - rect.left) / rect.width : 0;
        if (direction() === 'rtl') ratio = 1 - ratio;
      }
      return min() + clamp(ratio, 0, 1) * (max() - min());
    },
    closestThumb(value) {
      const vals = values();
      let best = 0;
      vals.forEach((v, i) => {
        // Ties go to the later thumb when the pointer is above it, so overlapping thumbs can separate.
        if (Math.abs(v - value) < Math.abs(vals[best] - value) || (v === vals[best] && value > v)) best = i;
      });
      return best;
    },
    format: (v) => formatter().format(v),
    registerThumb: () => thumbCount++,
    labelId,
    setLabelId,
    name: () => props.name ?? field?.name(),
    largeStep: () => props.largeStep ?? 10,
    rtl: () => direction() === 'rtl',
    thumbEls,
  };

  const state: SliderRootState = {
    get activeThumbIndex() {
      return active();
    },
    get disabled() {
      return disabled();
    },
    get dragging() {
      return dragging();
    },
    get max() {
      return max();
    },
    get min() {
      return min();
    },
    get minStepsBetweenValues() {
      return props.minStepsBetweenValues ?? 0;
    },
    get orientation() {
      return orientation();
    },
    get step() {
      return step();
    },
    get values() {
      return values();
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
      return true;
    },
    get focused() {
      return !!field?.state.focused;
    },
  };
  ctx.state = state;

  return (
    <SliderProvider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: sliderMapping,
        omit: [
          'value', 'defaultValue', 'onValueChange', 'onValueCommitted', 'min', 'max', 'step', 'largeStep',
          'minStepsBetweenValues', 'orientation', 'disabled', 'name', 'form', 'format', 'locale',
        ],
        internal: {
          role: 'group',
          get 'aria-labelledby'() {
            return labelId() ?? field?.labelId();
          },
        },
      })}
    </SliderProvider>
  );
}

export interface SliderLabelProps extends BaseUIComponentProps<'div', SliderRootState> {}

/** An accessible label for the slider. Renders a `<div>`. */
function SliderLabel(props: SliderLabelProps) {
  const ctx = useSlider();
  const id = untrack(() => props.id) || createBaseUIId('slider-label');
  ctx.setLabelId(id);
  onCleanup(() => ctx.setLabelId(undefined));
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    stateAttributesMapping: sliderMapping,
    internal: {
      id,
      onClick: () => ctx.thumbEls[0]?.querySelector('input')?.focus(),
    },
  });
}

export interface SliderValueProps extends Omit<BaseUIComponentProps<'output', SliderRootState>, 'children'> {
  children?: JSX.Element | ((formattedValues: string[], values: readonly number[]) => JSX.Element);
}

/** Displays the current value of the slider as text. Renders an `<output>`. */
function SliderValuePart(props: SliderValueProps) {
  const ctx = useSlider();
  return renderElement({
    tag: 'output',
    props,
    state: ctx.state,
    stateAttributesMapping: sliderMapping,
    omit: ['children'],
    internal: {
      'aria-live': 'off',
      get children() {
        const formatted = ctx.values().map(ctx.format);
        const c = props.children;
        if (typeof c === 'function') return c(formatted, ctx.values());
        return c ?? formatted.join(' – ');
      },
    },
  });
}

export interface SliderControlProps extends BaseUIComponentProps<'div', SliderRootState> {}

/** The clickable, interactive part of the slider. Renders a `<div>`. */
function SliderControl(props: SliderControlProps) {
  const ctx = useSlider();
  let el!: HTMLElement;
  let thumb = -1;
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    stateAttributesMapping: sliderMapping,
    ref: (e) => (el = e),
    internal: {
      style: { position: 'relative', 'touch-action': 'none' },
      onPointerDown(event: PointerEvent) {
        if (ctx.state.disabled || event.button !== 0) return;
        event.preventDefault();
        const value = ctx.valueFromPointer(event, el);
        thumb = ctx.closestThumb(value);
        ctx.setActive(thumb);
        ctx.setDragging(true);
        ctx.setThumbValue(thumb, value, event, REASONS.trackPress);
        ctx.thumbEls[thumb]?.querySelector('input')?.focus({ preventScroll: true });
        el.setPointerCapture?.(event.pointerId);
      },
      onPointerMove(event: PointerEvent) {
        if (!ctx.state.dragging || thumb === -1) return;
        ctx.setThumbValue(thumb, ctx.valueFromPointer(event, el), event, REASONS.drag);
      },
      onPointerUp(event: PointerEvent) {
        if (!ctx.state.dragging) return;
        ctx.setDragging(false);
        thumb = -1;
        ctx.commit(event);
      },
      onLostPointerCapture() {
        ctx.setDragging(false);
      },
    },
  });
}

export interface SliderTrackProps extends BaseUIComponentProps<'div', SliderRootState> {}

/** Contains the slider indicator and represents the entire range. Renders a `<div>`. */
function SliderTrack(props: SliderTrackProps) {
  const ctx = useSlider();
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    stateAttributesMapping: sliderMapping,
    internal: { style: { position: 'relative' } },
  });
}

export interface SliderIndicatorProps extends BaseUIComponentProps<'div', SliderRootState> {}

/** Visualizes the current value of the slider. Renders a `<div>`. */
function SliderIndicator(props: SliderIndicatorProps) {
  const ctx = useSlider();
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    stateAttributesMapping: sliderMapping,
    internal: {
      get style(): JSX.CSSProperties {
        const vals = ctx.values();
        const start = vals.length > 1 ? ctx.percent(vals[0]) : 0;
        const end = ctx.percent(vals[vals.length - 1]);
        if (ctx.state.orientation === 'vertical')
          return { position: 'absolute', bottom: `${start}%`, height: `${end - start}%`, width: 'inherit' };
        return { position: 'absolute', 'inset-inline-start': `${start}%`, width: `${end - start}%`, height: 'inherit' };
      },
    },
  });
}

export interface SliderThumbState extends SliderRootState {
  index: number;
}

export interface SliderThumbProps extends BaseUIComponentProps<'div', SliderThumbState> {
  /** Which value this thumb controls (defaults to render order). */
  index?: number;
  getAriaLabel?: (index: number) => string;
  getAriaValueText?: (formattedValue: string, value: number, index: number) => string;
  inputRef?: (el: HTMLInputElement) => void;
}

/** The draggable part of the slider. Renders a `<div>` with a nested `<input type="range">`. */
function SliderThumb(props: SliderThumbProps) {
  const ctx = useSlider();
  const field = useFieldControl();
  const autoIndex = ctx.registerThumb();
  const index = () => props.index ?? autoIndex;
  const value = () => ctx.values()[index()] ?? ctx.state.min;

  // Thumb only exposes its own data attributes (index, disabled, dragging, orientation).
  const thumbState: SliderThumbState = {
    get index() {
      return index();
    },
    get disabled() {
      return ctx.state.disabled;
    },
    get dragging() {
      return ctx.state.dragging;
    },
    get orientation() {
      return ctx.state.orientation;
    },
  } as SliderThumbState;

  const onKeyDown = (event: KeyboardEvent) => {
    if (ctx.state.disabled) return;
    const s = ctx.state.step;
    const large = ctx.largeStep();
    const inc = event.shiftKey ? large : s;
    const rtl = ctx.rtl();
    let next: number | undefined;
    switch (event.key) {
      case 'ArrowUp':
        next = value() + inc;
        break;
      case 'ArrowDown':
        next = value() - inc;
        break;
      case 'ArrowRight':
        next = value() + (rtl ? -inc : inc);
        break;
      case 'ArrowLeft':
        next = value() - (rtl ? -inc : inc);
        break;
      case 'PageUp':
        next = value() + large;
        break;
      case 'PageDown':
        next = value() - large;
        break;
      case 'Home':
        next = ctx.state.min;
        break;
      case 'End':
        next = ctx.state.max;
        break;
      default:
        return;
    }
    event.preventDefault();
    ctx.setActive(index());
    ctx.setThumbValue(index(), next, event, REASONS.keyboard);
    ctx.commit(event);
  };

  return renderElement({
    tag: 'div',
    props,
    state: thumbState,
    stateAttributesMapping: { index: (i: number) => ({ 'data-index': String(i) }) },
    omit: ['index', 'getAriaLabel', 'getAriaValueText', 'inputRef', 'children'],
    ref: (el: HTMLElement) => {
      ctx.thumbEls[index()] = el;
    },
    internal: {
      get style(): JSX.CSSProperties {
        const p = ctx.percent(value());
        if (ctx.state.orientation === 'vertical')
          return { position: 'absolute', bottom: `${p}%`, transform: 'translateY(50%)', 'z-index': ctx.state.activeThumbIndex === index() ? 1 : undefined };
        return {
          position: 'absolute',
          'inset-inline-start': `${p}%`,
          transform: `translateX(${ctx.rtl() ? '50%' : '-50%'})`,
          'z-index': ctx.state.activeThumbIndex === index() ? 1 : undefined,
        };
      },
      get 'data-active'() {
        return ctx.state.activeThumbIndex === index() ? '' : undefined;
      },
      get children() {
        return (
          <>
            {props.children}
            <input
              ref={props.inputRef}
              type="range"
              style={visuallyHidden}
              min={ctx.state.min}
              max={ctx.state.max}
              step={ctx.state.step}
              value={value()}
              disabled={ctx.state.disabled}
              name={ctx.values().length > 1 ? undefined : ctx.name()}
              aria-label={props.getAriaLabel?.(index())}
              aria-labelledby={props.getAriaLabel ? undefined : ctx.labelId() ?? field?.labelId()}
              aria-orientation={ctx.state.orientation}
              aria-valuenow={value()}
              aria-valuetext={props.getAriaValueText?.(ctx.format(value()), value(), index()) ?? ctx.format(value())}
              aria-describedby={field?.describedBy()}
              onKeyDown={onKeyDown}
              onFocus={() => {
                ctx.setActive(index());
                field?.setFocused(true);
              }}
              onBlur={() => {
                ctx.setActive(-1);
                field?.setFocused(false);
                field?.markTouched();
              }}
              onChange={(e) => {
                // Native range changes (e.g. assistive tech) — mirror into state.
                ctx.setThumbValue(index(), Number(e.currentTarget.value), e, REASONS.inputChange);
              }}
            />
            <Show when={ctx.values().length > 1 && ctx.name()}>
              <input type="hidden" name={ctx.name()} value={value()} />
            </Show>
          </>
        );
      },
    },
  });
}

export const Slider = {
  Root: SliderRoot,
  Label: SliderLabel,
  Value: SliderValuePart,
  Control: SliderControl,
  Track: SliderTrack,
  Indicator: SliderIndicator,
  Thumb: SliderThumb,
};
