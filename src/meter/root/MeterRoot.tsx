// Port of packages/react/src/meter/root/MeterRoot.tsx
// Solid: the derived values are one memo; the context value is an object with getters. The
// element renders inside the provider so the children resolve the context.
import { createMemo, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { visuallyHidden } from '../../base-utils/visuallyHidden';
import { clamp } from '../../base-utils/clamp';
import { signal } from '../../base-utils/signal';
import { MeterRootContext } from './MeterRootContext';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { formatRangeValue } from '../../utils/formatRangeValue';
import { valueToPercent } from '../../utils/valueToPercent';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFormatLocale } from '../../utils/useFormatLocale';

/**
 * Groups all parts of the meter and provides the value for screen readers.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Meter](https://base-ui.com/react/components/meter)
 */
export function MeterRoot(componentProps: MeterRoot.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'format',
    'getAriaValueText',
    'locale',
    'max',
    'min',
    'value',
    'render',
    'class',
    'children',
    'style',
  );
  const max = () => componentProps.max ?? 100;
  const min = () => componentProps.min ?? 0;

  const [labelId, setLabelId] = signal<string | undefined>();
  const formatLocale = () => useFormatLocale(componentProps.locale);

  const derived = createMemo(() => {
    const valueProp = componentProps.value;
    // `clamp` handles infinity, but NaN needs an explicit fallback before normalizing range outputs.
    const rawPercentage = valueToPercent(valueProp, min(), max());
    const percentageValue = clamp(Number.isNaN(rawPercentage) ? 0 : rawPercentage, 0, 100);
    const clampedValue = clamp(Number.isNaN(valueProp) ? min() : valueProp, min(), max());

    // Format the clamped value so visible and accessible text stay in sync with `aria-valuenow` and
    // the indicator fill. The raw value remains available as the second `getAriaValueText` argument.
    const formattedValue = formatRangeValue(
      clampedValue,
      percentageValue,
      formatLocale(),
      componentProps.format,
    );
    return { percentageValue, clampedValue, formattedValue };
  });

  const defaultProps: HTMLProps = {
    get 'aria-labelledby'() {
      return labelId();
    },
    get 'aria-valuemax'() {
      return max();
    },
    get 'aria-valuemin'() {
      return min();
    },
    get 'aria-valuenow'() {
      return derived().clampedValue;
    },
    get 'aria-valuetext'() {
      const getAriaValueText = componentProps.getAriaValueText;
      return getAriaValueText
        ? getAriaValueText(derived().formattedValue, componentProps.value)
        : derived().formattedValue;
    },
    role: 'meter',
  } as HTMLProps;

  const contextValue: MeterRootContext = {
    get clampedValue() {
      return derived().clampedValue;
    },
    get format() {
      return componentProps.format;
    },
    get locale() {
      return componentProps.locale;
    },
    get percentageValue() {
      return derived().percentageValue;
    },
    setLabelId,
    get value() {
      return componentProps.value;
    },
  };

  // Solid: rendered inside the provider, so the children (built here) resolve the context.
  const renderElement = () =>
    useRenderElement('div', componentProps, {
      props: [
        defaultProps,
        {
          children: (
            <>
              {componentProps.children}
              <span role="presentation" style={visuallyHidden}>
                {/* force NVDA to read the label https://github.com/mui/base-ui/issues/4184 */}x
              </span>
            </>
          ),
        },
        elementProps,
      ],
    });

  return <MeterRootContext value={contextValue}>{renderElement()}</MeterRootContext>;
}

export interface MeterRootState {}

export interface MeterRootProps extends BaseUIComponentProps<'div', MeterRootState> {
  /**
   * A string value that provides a user-friendly name for `aria-valuenow`, the current value of the meter.
   */
  'aria-valuetext'?: string | undefined;
  /**
   * Options to format the value.
   */
  format?: Intl.NumberFormatOptions | undefined;
  /**
   * A function that returns a string value that provides a human-readable text alternative for `aria-valuenow`, the current value of the meter.
   */
  getAriaValueText?: ((formattedValue: string, value: number) => string) | undefined;
  /**
   * The locale used by `Intl.NumberFormat` when formatting the value.
   * Defaults to the user's runtime locale.
   * When server rendering, `en-US` is used until hydration.
   */
  locale?: Intl.LocalesArgument | undefined;
  /**
   * The maximum value
   * @default 100
   */
  max?: number | undefined;
  /**
   * The minimum value
   * @default 0
   */
  min?: number | undefined;
  /**
   * The current value.
   */
  value: number;
}

export namespace MeterRoot {
  export type State = MeterRootState;
  export type Props = MeterRootProps;
}
