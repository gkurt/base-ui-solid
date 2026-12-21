// Port of packages/react/src/progress/root/ProgressRoot.tsx
// Solid: the derived values are one memo; the context value and the state are objects with
// getters. The element renders inside the provider so the children resolve the context.
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { createMemo, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { visuallyHidden } from '../../base-utils/visuallyHidden';
import { clamp } from '../../base-utils/clamp';
import { signal } from '../../base-utils/signal';
import { formatRangeValue } from '../../utils/formatRangeValue';
import { valueToPercent } from '../../utils/valueToPercent';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFormatLocale } from '../../utils/useFormatLocale';
import { ProgressRootContext } from './ProgressRootContext';
import { progressStateAttributesMapping } from './stateAttributesMapping';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';

/**
 * Groups all parts of the progress bar and provides the task completion status to screen readers.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Progress](https://base-ui.com/react/components/progress)
 */
export function ProgressRoot(componentProps: ProgressRoot.Props): JSX.Element {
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
  const formatLocale = useFormatLocale(() => componentProps.locale);

  // `value === null` (or any non-finite value) keeps Progress indeterminate. Otherwise compute a
  // single clamped value and normalized percentage so completion status, `aria-valuenow`, the
  // formatted text, the default `aria-valuetext`, and the indicator width all stay in sync for any
  // `min`/`max` (not just the default 0–100).
  const derived = createMemo(() => {
    const value = componentProps.value;
    let status: ProgressStatus = 'indeterminate';
    let percentageValue: number | null = null;
    let clampedValue: number | null = null;
    let formattedValue = '';
    // Derived alongside `status` so the indeterminate condition is not restated anywhere else.
    let defaultAriaValueText = 'indeterminate progress';

    if (value != null && Number.isFinite(value)) {
      const rawPercentage = valueToPercent(value, min(), max());
      percentageValue = clamp(Number.isNaN(rawPercentage) ? 0 : rawPercentage, 0, 100);
      clampedValue = clamp(value, min(), max());
      status = clampedValue === max() ? 'complete' : 'progressing';
      // Format the clamped value so visible and accessible text stay in sync with `aria-valuenow` and
      // the indicator fill. The raw value remains available as the second `getAriaValueText` argument.
      formattedValue = formatRangeValue(
        clampedValue,
        percentageValue,
        formatLocale(),
        componentProps.format,
      );
      defaultAriaValueText = formattedValue;
    }

    return { status, percentageValue, clampedValue, formattedValue, defaultAriaValueText };
  });

  const ariaValueText = () => {
    const getAriaValueText = componentProps.getAriaValueText;
    return getAriaValueText
      ? getAriaValueText(derived().formattedValue, componentProps.value)
      : derived().defaultAriaValueText;
  };

  const state: ProgressRootState = {
    get status() {
      return derived().status;
    },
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
      return derived().clampedValue ?? undefined;
    },
    get 'aria-valuetext'() {
      return ariaValueText();
    },
    role: 'progressbar',
  } as HTMLProps;

  const contextValue: ProgressRootContext = {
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
    state,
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
      const status = () => state.status;
      const element = (
        <div
          role="progressbar"
          aria-labelledby={labelId()}
          aria-valuemax={max()}
          aria-valuemin={min()}
          aria-valuenow={derived().clampedValue ?? undefined}
          aria-valuetext={ariaValueText()}
          data-progressing={status() === 'progressing' ? '' : undefined}
          data-complete={status() === 'complete' ? '' : undefined}
          data-indeterminate={status() === 'indeterminate' ? '' : undefined}
          class={resolveClassName(componentProps.class as any, state)}
          style={resolveStyle(componentProps.style as any, state)}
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
    return <ProgressRootContext value={contextValue}>{renderFastPath()}</ProgressRootContext>;
  }

  // Solid: rendered inside the provider, so the children (built here) resolve the context.
  const renderElement = () =>
    useRenderElement('div', componentProps, {
      state,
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
      stateAttributesMapping: progressStateAttributesMapping,
    });

  return <ProgressRootContext value={contextValue}>{renderElement()}</ProgressRootContext>;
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
  [
    'role',
    'aria-labelledby',
    'aria-valuemax',
    'aria-valuemin',
    'aria-valuenow',
    'aria-valuetext',
    'data-progressing',
    'data-complete',
    'data-indeterminate',
  ],
);

export type ProgressStatus = 'indeterminate' | 'progressing' | 'complete';

export interface ProgressRootState {
  /**
   * The current status.
   */
  status: ProgressStatus;
}

export interface ProgressRootProps extends BaseUIComponentProps<'div', ProgressRootState> {
  /**
   * A string value that provides a user-friendly name for `aria-valuenow`, the current value of the progress bar.
   */
  'aria-valuetext'?: string | undefined;
  /**
   * Options to format the value.
   */
  format?: Intl.NumberFormatOptions | undefined;
  /**
   * Accepts a function which returns a string value that provides a human-readable text alternative for the current value of the progress bar.
   */
  getAriaValueText?: ((formattedValue: string, value: number | null) => string) | undefined;
  /**
   * The locale used by `Intl.NumberFormat` when formatting the value.
   * Defaults to the user's runtime locale.
   * When server rendering, `en-US` is used until hydration.
   */
  locale?: Intl.LocalesArgument | undefined;
  /**
   * The maximum value.
   * @default 100
   */
  max?: number | undefined;
  /**
   * The minimum value.
   * @default 0
   */
  min?: number | undefined;
  /**
   * The current value. The component is indeterminate when value is `null`.
   */
  value: number | null;
}

export namespace ProgressRoot {
  export type State = ProgressRootState;
  export type Props = ProgressRootProps;
}
