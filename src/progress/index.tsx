import type { JSX } from '@solidjs/web';
import { createBaseUIId, createStrictContext, renderElement, signal, type BaseUIComponentProps } from '../utils';

export type ProgressStatus = 'indeterminate' | 'progressing' | 'complete';
export interface ProgressRootState {
  status: ProgressStatus;
}

export const progressStatusMapping = {
  status: (s: ProgressStatus) => ({ [`data-${s}`]: '' }),
};

/** Shared by Progress and Meter: formats a value with Intl.NumberFormat (percent by default). */
export function formatRangeValue(
  value: number | null,
  percentage: number,
  locale?: Intl.LocalesArgument,
  format?: Intl.NumberFormatOptions,
) {
  if (value == null) return '';
  if (!format) return new Intl.NumberFormat(locale, { style: 'percent' }).format(percentage / 100);
  return new Intl.NumberFormat(locale, format).format(value);
}

interface ProgressContextValue {
  value: () => number | null;
  percentage: () => number;
  formattedValue: () => string;
  setLabelId(id: string | undefined): void;
  state: ProgressRootState;
}
const [ProgressProvider, useProgress] = createStrictContext<ProgressContextValue>('Progress.Root');

export interface ProgressRootProps extends BaseUIComponentProps<'div', ProgressRootState> {
  /** Current value; `null` means indeterminate. */
  value: number | null;
  min?: number;
  max?: number;
  format?: Intl.NumberFormatOptions;
  locale?: Intl.LocalesArgument;
  getAriaValueText?: (formattedValue: string | null, value: number | null) => string;
}

function ProgressRoot(props: ProgressRootProps) {
  const [labelId, setLabelId] = signal<string>();
  const min = () => props.min ?? 0;
  const max = () => props.max ?? 100;
  const value = () =>
    props.value == null || !Number.isFinite(props.value) ? null : Math.min(max(), Math.max(min(), props.value));
  const percentage = () => {
    const v = value();
    return v == null ? NaN : ((v - min()) / (max() - min())) * 100;
  };
  const formattedValue = () => formatRangeValue(value(), percentage(), props.locale, props.format);
  const state: ProgressRootState = {
    get status() {
      const v = value();
      return v == null ? 'indeterminate' : v === max() ? 'complete' : 'progressing';
    },
  };
  return (
    <ProgressProvider value={{ value, percentage, formattedValue, setLabelId, state }}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: progressStatusMapping,
        omit: ['value', 'min', 'max', 'format', 'locale', 'getAriaValueText'],
        internal: {
          role: 'progressbar',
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
            return value() ?? undefined;
          },
          get 'aria-valuetext'() {
            if (props.getAriaValueText) return props.getAriaValueText(formattedValue() || null, value());
            return value() == null ? 'indeterminate progress' : formattedValue();
          },
        },
      })}
    </ProgressProvider>
  );
}

function ProgressTrack(props: BaseUIComponentProps<'div', ProgressRootState>) {
  const ctx = useProgress();
  return renderElement({ tag: 'div', props, state: ctx.state, stateAttributesMapping: progressStatusMapping });
}

function ProgressIndicator(props: BaseUIComponentProps<'div', ProgressRootState>) {
  const ctx = useProgress();
  return renderElement({
    tag: 'div',
    props,
    state: ctx.state,
    stateAttributesMapping: progressStatusMapping,
    internal: {
      get style(): JSX.CSSProperties | undefined {
        const p = ctx.percentage();
        if (!Number.isFinite(p)) return undefined;
        return { 'inset-inline-start': '0', height: 'inherit', width: `${p}%` };
      },
    },
  });
}

export interface ProgressValueProps extends Omit<BaseUIComponentProps<'span', ProgressRootState>, 'children'> {
  children?: JSX.Element | ((formattedValue: string | null, value: number | null) => JSX.Element);
}

function ProgressValue(props: ProgressValueProps) {
  const ctx = useProgress();
  return renderElement({
    tag: 'span',
    props,
    state: ctx.state,
    stateAttributesMapping: progressStatusMapping,
    omit: ['children'],
    internal: {
      'aria-hidden': 'true',
      get children() {
        const c = props.children;
        if (typeof c === 'function' && c.length > 0)
          return (c as any)(ctx.value() == null ? null : ctx.formattedValue(), ctx.value());
        return c ?? ctx.formattedValue();
      },
    },
  });
}

function ProgressLabel(props: BaseUIComponentProps<'span', ProgressRootState>) {
  const ctx = useProgress();
  const id = createBaseUIId('progress-label');
  ctx.setLabelId((props.id as string) ?? id);
  return renderElement({
    tag: 'span',
    props,
    state: ctx.state,
    stateAttributesMapping: progressStatusMapping,
    internal: { id, role: 'presentation' },
  });
}

export const Progress = {
  Root: ProgressRoot,
  Track: ProgressTrack,
  Indicator: ProgressIndicator,
  Value: ProgressValue,
  Label: ProgressLabel,
};
