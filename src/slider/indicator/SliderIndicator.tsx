// Port of packages/react/src/slider/indicator/SliderIndicator.tsx
// Solid: the style is a getter (kebab-case properties, explicit units).
// React-only: useIsHydrating (no SSR hydration, so the indicator is never force-hidden for it).
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { mergeProps } from '../../merge-props';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import type { BaseUIComponentProps } from '../../internals/types';
import { valueToPercent } from '../../utils/valueToPercent';
import { useRenderElement } from '../../internals/useRenderElement';
import { useSliderRootContext } from '../root/SliderRootContext';
import { sliderStateAttributesMapping } from '../root/stateAttributesMapping';
import type { SliderRootState } from '../root/SliderRoot';

function getIndicatorStyles(
  vertical: boolean,
  range: boolean,
  inset: boolean,
  start: number | undefined,
  end: number | undefined,
  forceHidden: boolean,
): JSX.CSSProperties & Record<string, unknown> {
  const styles: JSX.CSSProperties & Record<string, unknown> = {
    visibility:
      forceHidden || (inset && (start === undefined || (range && end === undefined)))
        ? ('hidden' as const)
        : undefined,
    position: vertical ? 'absolute' : 'relative',
    [vertical ? 'width' : 'height']: 'inherit',
  };

  let startValue: string = `${start ?? 0}%`;
  let sizeValue: string = `${(end ?? 0) - (start ?? 0)}%`;

  if (inset) {
    styles['--start-position'] = startValue;
    startValue = 'var(--start-position)';

    if (range) {
      styles['--relative-size'] = sizeValue;
      sizeValue = 'var(--relative-size)';
    }
  }

  styles[vertical ? 'bottom' : 'inset-inline-start'] = range ? startValue : '0';
  styles[vertical ? 'height' : 'width'] = range ? sizeValue : startValue;

  return styles;
}

/**
 * Visualizes the current value of the slider.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Slider](https://base-ui.com/react/components/slider)
 */
export function SliderIndicator(componentProps: SliderIndicator.Props): JSX.Element {
  const context = useSliderRootContext();
  const { state } = context;

  // React-only: useIsHydrating.
  const isHydrating = false;

  const style = () => {
    const { max, min, orientation, values } = state;
    const inset = context.inset;
    const indicatorPosition = context.indicatorPosition;
    const vertical = orientation === 'vertical';
    const range = values.length > 1;

    return getIndicatorStyles(
      vertical,
      range,
      inset,
      inset ? indicatorPosition[0] : valueToPercent(values[0], min, max),
      inset ? indicatorPosition[1] : valueToPercent(values[values.length - 1], min, max),
      inset && context.renderBeforeHydration && isHydrating,
    );
  };

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, undefined);
    const valid = () => state.valid;
    const mergedStyle = () => {
      const userStyle = resolveStyle(componentProps.style as any, state);
      // The user's style is merged over the indicator's, as `mergeProps` does.
      return userStyle == null
        ? style()
        : mergeProps<{ style: any }>({ style: style() }, { style: userStyle }).style;
    };
    const element = (
      <div
        data-base-ui-slider-indicator={context.renderBeforeHydration ? '' : undefined}
        data-disabled={state.disabled ? '' : undefined}
        data-touched={state.touched ? '' : undefined}
        data-dirty={state.dirty ? '' : undefined}
        data-valid={valid() === true ? '' : undefined}
        data-invalid={valid() === false ? '' : undefined}
        data-filled={state.filled ? '' : undefined}
        data-focused={state.focused ? '' : undefined}
        data-dragging={state.dragging ? '' : undefined}
        data-orientation={state.orientation}
        class={resolveClassName(componentProps.class as any, state)}
        style={mergedStyle()}
        ref={ref ?? undefined}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style');

  return useRenderElement('div', componentProps, {
    state,
    props: [
      {
        get 'data-base-ui-slider-indicator'() {
          return context.renderBeforeHydration ? '' : undefined;
        },
        get style() {
          return style();
        },
      },
      elementProps,
    ],
    stateAttributesMapping: sliderStateAttributesMapping,
  });
}

const DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  [
    'data-base-ui-slider-indicator',
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
    'data-dragging',
    'data-orientation',
  ],
);

export interface SliderIndicatorState extends SliderRootState {}

export interface SliderIndicatorProps extends BaseUIComponentProps<'div', SliderIndicatorState> {}

export namespace SliderIndicator {
  export type State = SliderIndicatorState;
  export type Props = SliderIndicatorProps;
}
