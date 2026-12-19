// Port of packages/react/src/slider/value/SliderValue.tsx
// Solid: the children are a reactive expression (merged `children` resolve untracked); `htmlFor`
// is `for`.
import { createMemo, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { formatNumber } from '../../base-utils/formatNumber';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFormatLocale } from '../../utils/useFormatLocale';
import { useSliderRootContext } from '../root/SliderRootContext';
import { sliderStateAttributesMapping } from '../root/stateAttributesMapping';
import type { SliderRootState } from '../root/SliderRoot';

/**
 * Displays the current value of the slider as text.
 * Renders an `<output>` element.
 *
 * Documentation: [Base UI Slider](https://base-ui.com/react/components/slider)
 */
export function SliderValue(componentProps: SliderValue.Props): JSX.Element {
  const elementProps = omit(componentProps, 'aria-live', 'render', 'class', 'children', 'style');

  const context = useSliderRootContext();
  const { state } = context;
  // Resolved here rather than in Root, since this part can hydrate later, e.g. inside Suspense.
  const formatLocale = () => useFormatLocale(context.locale);

  const outputFor = () =>
    Array.from(context.thumbMap.values(), ({ inputId }) => inputId)
      .join(' ')
      .trim() || undefined;

  const formattedValues = createMemo(() =>
    state.values.map((v) => formatNumber(v, formatLocale(), context.format)),
  );

  const defaultDisplayValue = () => formattedValues().join(' – ');

  const renderChildren = () => {
    const children = componentProps.children;
    return typeof children === 'function'
      ? children(formattedValues(), state.values)
      : defaultDisplayValue();
  };

  return useRenderElement('output', componentProps, {
    state,
    props: [
      {
        // off by default because it will keep announcing when the slider is being dragged
        // and also when the value is changing (but not yet committed)
        get 'aria-live'() {
          return componentProps['aria-live'] ?? 'off';
        },
        // Solid: merged `children` resolve untracked, so the content is a reactive expression.
        children: <>{renderChildren()}</>,
        get for() {
          return outputFor();
        },
      },
      elementProps,
    ],
    stateAttributesMapping: sliderStateAttributesMapping,
  });
}

export interface SliderValueState extends SliderRootState {}

export interface SliderValueProps extends Omit<
  BaseUIComponentProps<'output', SliderValueState>,
  'children'
> {
  children?:
    | null
    | ((formattedValues: readonly string[], values: readonly number[]) => JSX.Element)
    | undefined;
}

export namespace SliderValue {
  export type State = SliderValueState;
  export type Props = SliderValueProps;
}
