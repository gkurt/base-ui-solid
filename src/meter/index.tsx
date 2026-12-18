import type { JSX } from '@solidjs/web';
import { createBaseUIId, createStrictContext, renderElement, signal, type BaseUIComponentProps } from '../utils';
import { formatRangeValue } from '../progress';

export interface MeterRootState {}

interface MeterContextValue {
  value: () => number;
  percentage: () => number;
  formattedValue: () => string;
  setLabelId(id: string | undefined): void;
  state: MeterRootState;
}
const [MeterProvider, useMeter] = createStrictContext<MeterContextValue>('Meter.Root');

export interface MeterRootProps extends BaseUIComponentProps<'div', MeterRootState> {
  value: number;
  min?: number;
  max?: number;
  format?: Intl.NumberFormatOptions;
  locale?: Intl.LocalesArgument;
  getAriaValueText?: (formattedValue: string, value: number) => string;
}

/** Graphical display of a numeric value within a range. Renders a `<div>`. */
function MeterRoot(props: MeterRootProps) {
  const [labelId, setLabelId] = signal<string>();
  const min = () => props.min ?? 0;
  const max = () => props.max ?? 100;
  const value = () => Math.min(max(), Math.max(min(), props.value));
  const percentage = () => ((value() - min()) / (max() - min())) * 100;
  const formattedValue = () => formatRangeValue(value(), percentage(), props.locale, props.format);
  const state: MeterRootState = {};
  return (
    <MeterProvider value={{ value, percentage, formattedValue, setLabelId, state }}>
      {renderElement({
        tag: 'div',
        props,
        state,
        omit: ['value', 'min', 'max', 'format', 'locale', 'getAriaValueText'],
        internal: {
          role: 'meter',
          get 'aria-labelledby'() {
            return labelId();
          },
          get 'aria-valuemin'() {
            return min();
          },
          get 'aria-valuemax'() {
            return max();
          },
          get 'aria-valuenow'() {
            return value();
          },
          get 'aria-valuetext'() {
            return props.getAriaValueText ? props.getAriaValueText(formattedValue(), value()) : formattedValue();
          },
        },
      })}
    </MeterProvider>
  );
}

function MeterTrack(props: BaseUIComponentProps<'div', MeterRootState>) {
  const ctx = useMeter();
  return renderElement({ tag: 'div', props, state: ctx.state });
}

function MeterIndicator(props: BaseUIComponentProps<'div', MeterRootState>) {
  const ctx = useMeter();
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    internal: {
      get style(): JSX.CSSProperties {
        return { 'inset-inline-start': '0', height: 'inherit', width: `${ctx.percentage()}%` };
      },
    },
  });
}

export interface MeterValueProps extends Omit<BaseUIComponentProps<'span', MeterRootState>, 'children'> {
  children?: JSX.Element | ((formattedValue: string, value: number) => JSX.Element);
}

function MeterValue(props: MeterValueProps) {
  const ctx = useMeter();
  return renderElement({
    tag: 'span',
    props,
    state: ctx.state,
    omit: ['children'],
    internal: {
      'aria-hidden': 'true',
      get children() {
        const c = props.children;
        if (typeof c === 'function' && c.length > 0) return (c as any)(ctx.formattedValue(), ctx.value());
        return c ?? ctx.formattedValue();
      },
    },
  });
}

function MeterLabel(props: BaseUIComponentProps<'span', MeterRootState>) {
  const ctx = useMeter();
  const id = createBaseUIId('meter-label');
  ctx.setLabelId((props.id as string) ?? id);
  return renderElement({ tag: 'span', props, state: ctx.state, internal: { id, role: 'presentation' } });
}

export const Meter = {
  Root: MeterRoot,
  Track: MeterTrack,
  Indicator: MeterIndicator,
  Value: MeterValue,
  Label: MeterLabel,
};
