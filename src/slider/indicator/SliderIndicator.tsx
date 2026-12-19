// Port of packages/react/src/slider/indicator/SliderIndicator.tsx
// Solid: the style is a getter (kebab-case properties, explicit units).
// React-only: useIsHydrating (no SSR hydration, so the indicator is never force-hidden for it).
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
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
  const elementProps = omit(componentProps, 'render', 'class', 'style');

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

export interface SliderIndicatorState extends SliderRootState {}

export interface SliderIndicatorProps extends BaseUIComponentProps<'div', SliderIndicatorState> {}

export namespace SliderIndicator {
  export type State = SliderIndicatorState;
  export type Props = SliderIndicatorProps;
}
