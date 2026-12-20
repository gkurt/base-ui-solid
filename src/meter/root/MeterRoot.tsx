// Port of packages/react/src/meter/root/MeterRoot.tsx
// Solid: the derived values are one memo; the context value is an object with getters. The
// element renders inside the provider so the children resolve the context.
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { createMemo, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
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
  const getElementProps = () =>
    omit(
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

  const ariaValueText = () => {
    const getAriaValueText = componentProps.getAriaValueText;
    return getAriaValueText
      ? getAriaValueText(derived().formattedValue, componentProps.value)
      : derived().formattedValue;
  };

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
      return ariaValueText();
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

  // Solid-only: see the header. The merged path is kept for a `render` prop, props passed through
  // a spread, and a prop that sets an attribute bound here.
  const otherKeys = getOtherPropKeys(componentProps, ROOT_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLDivElement>(untrack(() => componentProps.ref) as any, undefined);
    // Solid: built as the provider's child, so the children resolve the context.
    const renderFastPath = () => {
      const element = (
        <div
          role="meter"
          aria-labelledby={labelId()}
          aria-valuemax={max()}
          aria-valuemin={min()}
          aria-valuenow={derived().clampedValue}
          aria-valuetext={ariaValueText()}
          class={resolveClassName(componentProps.class as any, EMPTY_OBJECT)}
          style={resolveStyle(componentProps.style as any, EMPTY_OBJECT)}
          ref={ref ?? undefined}
        >
          {componentProps.children}
          <span role="presentation" style={visuallyHidden}>
            {/* force NVDA to read the label https://github.com/mui/base-ui/issues/4184 */}x
          </span>
        </div>
      ) as HTMLDivElement;
      spreadOtherProps(element, componentProps, otherKeys, ROOT_DIRECT_PROPS);
      return element;
    };
    return <MeterRootContext value={contextValue}>{renderFastPath()}</MeterRootContext>;
  }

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
        getElementProps(),
      ],
    });

  return <MeterRootContext value={contextValue}>{renderElement()}</MeterRootContext>;
}

const ROOT_DIRECT_PROPS = createDirectProps(
  [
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
    'ref',
  ],
  ['role', 'aria-labelledby', 'aria-valuemax', 'aria-valuemin', 'aria-valuenow', 'aria-valuetext'],
);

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
